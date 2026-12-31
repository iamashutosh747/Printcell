-- One total per report date, for the dashboard trend lines. Read only: adds one function, changes no data.
-- Same visibility as dpr_data: 'full' sees all, a salesperson only their own customers,
-- 'pdc' sees cheque figures only.
create or replace function public.dpr_trends()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_role  text;
  v_agent text;
begin
  select r.role, r.agent_name into v_role, v_agent from dpr_private.auth(null) r;
  if v_role is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return coalesce((
    with days as (
      select distinct report_date from dpr_outstanding_bills
    ),
    bills as (
      select o.report_date,
             sum(o.balance_amt) as total,
             coalesce(sum(o.balance_amt) filter (where o.report_date - o.v_date > 90), 0) as over90
      from dpr_outstanding_bills o
      left join dpr_customers_now m on m.cust_code = o.gl_code
      where v_role = 'full' or (v_role <> 'pdc' and nullif(trim(m.agent_name), '') = v_agent)
      group by o.report_date
    ),
    cheques as (
      select p.report_date,
             count(*) as overdue,
             sum(p.jv_amount) as overdue_amount
      from dpr_pending_cheques p
      left join dpr_customers_now m on m.cust_code = p.gl_code
      where p.cheque_date < p.report_date
        and (v_role in ('full', 'pdc') or nullif(trim(m.agent_name), '') = v_agent)
      group by p.report_date
    )
    select jsonb_agg(jsonb_build_object(
             'date', d.report_date,
             'total',  case when v_role <> 'pdc' then coalesce(b.total, 0) end,
             'over90', case when v_role <> 'pdc' then coalesce(b.over90, 0) end,
             'overdue', coalesce(c.overdue, 0),
             'overdue_amount', coalesce(c.overdue_amount, 0))
           order by d.report_date)
    from days d
    left join bills b using (report_date)
    left join cheques c using (report_date)
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.dpr_trends() from public, anon;
grant execute on function public.dpr_trends() to authenticated;
