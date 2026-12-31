-- Sales see only their own customers in DPR. Coverage is for admin and Management only.
-- DPR access codes are not affected.
begin;

-- Sales get DPR only at the "agent" level with a real salesperson. Everyone else: as before.
create function public.portal_can_dpr(u public.portal_users) returns boolean
language sql stable set search_path = public as $$
  select u.dpr_role is not null
     and (u.staff_type is distinct from 'sales'
          or (u.dpr_role = 'agent'
              and lower(trim(coalesce(u.dpr_agent_name, ''))) not in ('', 'digital', 'others')))
$$;

-- Coverage needs the person's Coverage access AND admin or Management.
create function public.portal_can_coverage(u public.portal_users) returns boolean
language sql stable set search_path = public as $$
  select (u.is_admin or coalesce(u.staff_type = 'management', false))
     and (u.coverage_access
          or exists (select 1 from public.cov_users c where c.username = u.coverage_user and c.active))
$$;

revoke all on function public.portal_can_dpr(public.portal_users),
  public.portal_can_coverage(public.portal_users) from public, anon, authenticated;

-- Change one line in each existing function; stop if a line is not found exactly once.
do $patch$
declare r record; def text;
begin
  for r in select * from (values
    ('dpr_private.auth(text)',
     $s$where p_code is null and u.id = auth.uid() and u.active and u.dpr_role is not null$s$,
     $s$where p_code is null and u.id = auth.uid() and u.active and public.portal_can_dpr(u)$s$),
    ('dpr_private.can_export(text)',
     $s$where p_code is null and u.id = auth.uid() and u.active and u.dpr_role is not null), false)$s$,
     $s$where p_code is null and u.id = auth.uid() and u.active and public.portal_can_dpr(u)), false)$s$),
    ('public.dpr_export_customers(text)',
     $s$left join dpr_customers m on m.cust_code = s.gl_code$s$,
     $s$left join dpr_customers m on m.cust_code = s.gl_code where p_code is not null or exists (select 1 from dpr_private.auth(null) a where a.role <> 'agent' or nullif(trim(m.agent_name), '') = a.agent_name)$s$),
    ('public.portal_dpr_customers(text,text)',
     $s$if not found or me.dpr_role not in ('full', 'agent') then$s$,
     $s$if not found or not public.portal_can_dpr(me) or me.dpr_role not in ('full', 'agent') then$s$),
    ('public.portal_dpr_cheques(text)',
     $s$if not found or me.dpr_role not in ('full', 'pdc') then$s$,
     $s$if not found or not public.portal_can_dpr(me) or me.dpr_role not in ('full', 'pdc') then$s$),
    ('public.portal_me()',
     $s$case when u.dpr_role is not null then$s$,
     $s$case when public.portal_can_dpr(u) then$s$),
    ('public.portal_me()',
     $s$case when u.coverage_access or (cv.username is not null and cv.active)$s$,
     $s$case when public.portal_can_coverage(u)$s$),
    ('public.portal_home()',
     $s$if me.dpr_role is not null then$s$,
     $s$if public.portal_can_dpr(me) then$s$),
    ('public.portal_home()',
     $s$if me.coverage_access or (me.coverage_user is not null and exists (select 1 from public.cov_users where username = me.coverage_user and active)) then$s$,
     $s$if public.portal_can_coverage(me) then$s$),
    ('public.portal_coverage_identity()',
     $s$and (u.coverage_access or cv.username is not null)$s$,
     $s$and public.portal_can_coverage(u)$s$)
  ) as t(fn, old, new)
  loop
    def := pg_get_functiondef(r.fn::regprocedure);
    if (length(def) - length(replace(def, r.old, ''))) / length(r.old) <> 1 then
      raise exception 'expected one match in %: %', r.fn, r.old;
    end if;
    execute replace(def, r.old, r.new);
  end loop;
end $patch$;

commit;
