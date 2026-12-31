-- DPR: let the admin give a salesperson to customers who have none.
-- Assignments live in their own table, so re-uploading the customer sheet can't erase them.
-- An assignment applies while the sheet shows blank, Digital or Others; once the sheet names someone, the sheet wins.

create table public.dpr_assignments (
  cust_code     text primary key,
  customer_name text,
  agent_name    text not null,
  assigned_by   uuid,
  assigned_at   timestamptz not null default now()
);
alter table public.dpr_assignments enable row level security;
revoke all on public.dpr_assignments from anon, authenticated;

create view public.dpr_customers_now with (security_invoker = true) as
  select coalesce(c.cust_code, a.cust_code) as cust_code,
         coalesce(c.customer_name, a.customer_name) as customer_name,
         case when lower(trim(coalesce(c.agent_name, ''))) in ('', 'digital', 'others')
              then coalesce(a.agent_name, c.agent_name) else c.agent_name end as agent_name,
         c.credit_days, c.credit_limit
    from public.dpr_customers c
    full join public.dpr_assignments a on a.cust_code = c.cust_code;
revoke all on public.dpr_customers_now from anon, authenticated;

-- The app and the access codes read the salesperson through the view. dpr_report is left as it is.
do $$
declare f record; d text; n int := 0;
begin
  for f in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
             and p.proname in ('dpr_data', 'dpr_export_customers', 'portal_dpr_customers', 'portal_home', 'dpr_pdc_set_sent')
  loop
    d := pg_get_functiondef(f.oid);
    if d !~ 'dpr_customers m\y' then raise exception 'nothing to change in %', f.proname; end if;
    execute regexp_replace(d, 'dpr_customers m\y', 'dpr_customers_now m', 'g');
    n := n + 1;
  end loop;
  if n <> 5 then raise exception 'expected 5 functions, changed %', n; end if;
end $$;

create function public.portal_dpr_assignments() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from portal_users where id = auth.uid() and active and is_admin) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'salespeople', coalesce((select jsonb_agg(x.n order by x.n) from (
        select distinct trim(agent_name) as n from dpr_customers
         where lower(trim(coalesce(agent_name, ''))) not in ('', 'digital', 'others')) x), '[]'::jsonb),
    'unassigned', coalesce((select jsonb_agg(jsonb_build_object('code', x.code, 'name', x.name, 'due', x.due)
                              order by x.due desc nulls last, x.name)
        from (select k.code, coalesce(nullif(s.customer_name, ''), m.customer_name, s.gl_desc, k.code) as name, s.total_due as due
                from (select gl_code as code from dpr_customer_summary union select cust_code from dpr_customers) k
                left join dpr_customer_summary s on s.gl_code = k.code
                left join dpr_customers_now m on m.cust_code = k.code
               where lower(trim(coalesce(m.agent_name, ''))) in ('', 'digital', 'others')) x), '[]'::jsonb),
    'assigned', coalesce((select jsonb_agg(jsonb_build_object('code', a.cust_code,
                              'name', coalesce(nullif(a.customer_name, ''), a.cust_code), 'agent', a.agent_name,
                              'sheet_agent', case when lower(trim(coalesce(c.agent_name, ''))) not in ('', 'digital', 'others')
                                                  then trim(c.agent_name) end)
                            order by a.assigned_at desc)
        from dpr_assignments a left join dpr_customers c on c.cust_code = a.cust_code), '[]'::jsonb));
end $$;

-- p_agent null removes the assignment.
create function public.portal_dpr_assign(p_cust_code text, p_agent text) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text; v_agent text := nullif(trim(coalesce(p_agent, '')), '');
begin
  if not exists (select 1 from portal_users where id = auth.uid() and active and is_admin) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_agent is null then
    delete from dpr_assignments where cust_code = p_cust_code;
    return;
  end if;
  if lower(v_agent) in ('digital', 'others')
     or not exists (select 1 from dpr_customers where trim(agent_name) = v_agent) then
    raise exception 'unknown salesperson';
  end if;
  if exists (select 1 from dpr_customers where cust_code = p_cust_code
              and lower(trim(coalesce(agent_name, ''))) not in ('', 'digital', 'others')) then
    raise exception 'the customer sheet already names a salesperson';
  end if;
  select coalesce((select coalesce(nullif(customer_name, ''), gl_desc) from dpr_customer_summary where gl_code = p_cust_code),
                  (select customer_name from dpr_customers where cust_code = p_cust_code)) into v_name;
  if v_name is null and not exists (select 1 from dpr_customers where cust_code = p_cust_code) then
    raise exception 'unknown customer';
  end if;
  insert into dpr_assignments (cust_code, customer_name, agent_name, assigned_by)
  values (p_cust_code, v_name, v_agent, auth.uid())
  on conflict (cust_code) do update set agent_name = excluded.agent_name, customer_name = excluded.customer_name,
                                        assigned_by = excluded.assigned_by, assigned_at = now();
end $$;

revoke all on function public.portal_dpr_assignments(), public.portal_dpr_assign(text, text) from public, anon;
grant execute on function public.portal_dpr_assignments(), public.portal_dpr_assign(text, text) to authenticated;
