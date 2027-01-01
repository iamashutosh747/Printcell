-- Print Cell DPR: which customers changed status since last Friday. Read only: adds one function.
-- Last Friday's statuses are worked out again from that day's saved bills and cheques, with the same
-- rules as refresh_accounting_customer_summary() (credit days are today's). Same visibility as dpr_data.
create or replace function public.dpr_status_changes()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_role  text;
  v_agent text;
  v_now   date := (select max(report_date) from dpr_customer_summary);
  v_then  date;
begin
  select r.role, r.agent_name into v_role, v_agent from dpr_private.auth(null) r;
  if v_role is null or v_role = 'pdc' then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  -- The latest saved day on or before the Friday before today's report.
  v_then := (select max(report_date) from dpr_outstanding_bills
             where report_date <= v_now - (((extract(isodow from v_now)::int + 1) % 7) + 1));
  if v_then is null then
    return null;
  end if;

  return (
    with bills as (
      select b.gl_code, max(b.gl_desc) as gl_desc, sum(b.balance_amt) as total_due, min(b.v_date) as first_bill,
             coalesce(sum(b.balance_amt) filter (where v_then - b.v_date > coalesce(c.credit_days, 0)), 0) as l,
             coalesce(sum(b.balance_amt) filter (where v_then - b.v_date > coalesce(c.credit_days, 0) + 30), 0) as l30,
             max(coalesce(c.credit_days, 0)) as credit_days
      from dpr_outstanding_bills b
      left join dpr_customers c on c.cust_code = b.gl_code
      where b.report_date = v_then
      group by b.gl_code
    ),
    pdc as (
      select gl_code, sum(jv_amount) as total_pdc, count(*) filter (where cheque_date < v_then) as overdue
      from dpr_pending_cheques where report_date = v_then
      group by gl_code
    ),
    earlier as (
      select b.gl_code, b.gl_desc,
             case
               when b.total_due <= 2500 then 'Green'
               when coalesce(p.overdue, 0) > 0 and b.l30 - coalesce(p.total_pdc, 0) > 0 then 'Black'
               when coalesce(p.overdue, 0) > 0 then 'Gray'
               when b.l30 - coalesce(p.total_pdc, 0) > 0 then 'Blue'
               when b.l - coalesce(p.total_pdc, 0) > 0 then 'Red'
               when coalesce(p.total_pdc, 0) >= b.l and v_then - b.first_bill > b.credit_days then 'Yellow'
               else 'Green'
             end as status
      from bills b
      left join pdc p on p.gl_code = b.gl_code
    ),
    both_days as (
      select coalesce(s.gl_code, e.gl_code) as gl_code,
             coalesce(m.customer_name, s.customer_name, s.gl_desc, e.gl_desc) as customer_name,
             nullif(trim(m.agent_name), '') as agent_name,
             e.status as was, s.status as now
      from dpr_customer_summary s
      full join earlier e on e.gl_code = s.gl_code
      left join dpr_customers_now m on m.cust_code = coalesce(s.gl_code, e.gl_code)
    )
    select jsonb_build_object(
      'since', v_then, 'as_of', v_now,
      'customers', coalesce(jsonb_agg(to_jsonb(d) order by d.customer_name), '[]'::jsonb))
    from both_days d
    where v_role = 'full' or d.agent_name = v_agent
  );
end;
$$;

revoke all on function public.dpr_status_changes() from public, anon;
grant execute on function public.dpr_status_changes() to authenticated;
