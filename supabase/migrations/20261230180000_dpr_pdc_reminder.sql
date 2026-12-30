-- "Reminder" column of the PDC Customers export: how many report days in a row a
-- customer has been on it (net amount over 1,000). Saturdays are neither counted nor
-- break a run. The last refresh of each day decides who was on the report that day.
create table if not exists dpr_private.pdc_report_days (day date primary key);
create table if not exists dpr_private.pdc_report_customers (
  day date not null references dpr_private.pdc_report_days(day) on delete cascade,
  gl_code text not null,
  primary key (gl_code, day)
);

create or replace function dpr_private.record_pdc_day() returns void
language plpgsql security definer set search_path to 'public' as $f$
declare v_day date := (now() at time zone 'Asia/Kathmandu')::date;
begin
  if extract(isodow from v_day) = 6 then return; end if;
  delete from dpr_private.pdc_report_days where day = v_day;
  insert into dpr_private.pdc_report_days values (v_day);
  insert into dpr_private.pdc_report_customers
    select v_day, s.gl_code from public.dpr_customer_summary s
     where coalesce(s.total_due, 0) - coalesce(s.total_pdc, 0) > 1000;
end $f$;

create or replace function dpr_private.pdc_reminder(p_gl text) returns integer
language sql stable security definer set search_path to 'public' as $f$
  select nullif(count(*), 0)::int from dpr_private.pdc_report_customers c
   where c.gl_code = p_gl
     and c.day > coalesce((select max(d.day) from dpr_private.pdc_report_days d
           where not exists (select 1 from dpr_private.pdc_report_customers x
                              where x.gl_code = p_gl and x.day = d.day)), '-infinity'::date)
$f$;

revoke all on function dpr_private.record_pdc_day(), dpr_private.pdc_reminder(text) from public;

-- Record the day after every summary rebuild (each sync, and the daily cron job),
-- and return the count with the list export.
do $mig$
declare d text; n text;
begin
  d := pg_get_functiondef('public.refresh_accounting_customer_summary()'::regprocedure);
  if position('record_pdc_day' in d) = 0 then
    n := replace(d, 'get diagnostics v_rows = row_count;',
      E'get diagnostics v_rows = row_count;\n  perform dpr_private.record_pdc_day();');
    if n = d then raise exception 'refresh function not changed'; end if;
    execute n;
  end if;
  d := pg_get_functiondef('public.dpr_export_customers(text)'::regprocedure);
  if position('reminder_days' in d) = 0 then
    n := replace(d, $a$'credit_days', s.credit_days,$a$,
      $b$'credit_days', s.credit_days,
      'reminder_days', dpr_private.pdc_reminder(s.gl_code),$b$);
    if n = d then raise exception 'export function not changed'; end if;
    execute n;
  end if;
end $mig$;

select dpr_private.record_pdc_day();
