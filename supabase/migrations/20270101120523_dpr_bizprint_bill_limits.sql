-- DPR - Biz Print, Digital: overdue Click bills allowed per customer. No row = 2. Adds new things only.
create table public.dpr_bizprint_bill_limits (
  gl_code    text primary key,
  max_bills  int not null check (max_bills between 0 and 365),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.dpr_bizprint_bill_limits enable row level security;
revoke all on public.dpr_bizprint_bill_limits from anon, authenticated;

create function public.dpr_bizprint_set_bill_limit(p_gl_code text, p_max int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(dpr_private.biz_role(), '') <> 'full' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(p_gl_code, '') = '' or p_max is null or p_max not between 0 and 365 then
    raise exception 'Bills allowed must be from 0 to 365.';
  end if;
  insert into dpr_bizprint_bill_limits (gl_code, max_bills, updated_by) values (p_gl_code, p_max, auth.uid())
  on conflict (gl_code) do update set max_bills = excluded.max_bills, updated_at = now(), updated_by = excluded.updated_by;
end $$;
revoke all on function public.dpr_bizprint_set_bill_limit(text, int) from public, anon;
grant execute on function public.dpr_bizprint_set_bill_limit(text, int) to authenticated;

-- The report also returns the limits. Stops if the line is not found once.
do $patch$
declare def text := pg_get_functiondef('public.dpr_bizprint_report()'::regprocedure);
        old text := $s$'credit_days', coalesce($s$;
begin
  if (length(def) - length(replace(def, old, ''))) / length(old) <> 1 then
    raise exception 'dpr_bizprint_report has changed; nothing applied';
  end if;
  execute replace(def, old,
    $s$'bill_limits', coalesce((select jsonb_object_agg(gl_code, max_bills) from dpr_bizprint_bill_limits), '{}'::jsonb),
    $s$ || old);
end $patch$;
