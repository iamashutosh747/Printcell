-- DPR - Biz Print trend lines. Keeps one copy of the unpaid bills and due cheques per day, and adds one function
-- that totals them. Adds new things only; the syncs and screens work as before.

create table public.dpr_bizprint_bill_history (
  id          bigint generated always as identity primary key,
  snap_date   date not null,
  v_no        text not null,
  v_date      date not null,
  gl_code     text not null,
  cls_code    int,
  balance_amt numeric not null
);
create index on public.dpr_bizprint_bill_history (snap_date);
create table public.dpr_bizprint_cheque_history (
  id          bigint generated always as identity primary key,
  snap_date   date not null,
  v_number    text not null,
  gl_code     text not null,
  cls_code    int,
  jv_amount   numeric not null,
  cheque_date date not null
);
create index on public.dpr_bizprint_cheque_history (snap_date);
alter table public.dpr_bizprint_bill_history   enable row level security;
alter table public.dpr_bizprint_cheque_history enable row level security;
revoke all on public.dpr_bizprint_bill_history, public.dpr_bizprint_cheque_history from anon, authenticated;

-- Runs at the end of each sync. A second sync on the same day replaces that day's copy.
create function dpr_private.bizprint_keep_bills() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_day date := (new.synced_at at time zone 'Asia/Kathmandu')::date;
begin
  delete from dpr_bizprint_bill_history where snap_date = v_day;
  insert into dpr_bizprint_bill_history (snap_date, v_no, v_date, gl_code, cls_code, balance_amt)
  select v_day, v_no, v_date, gl_code, cls_code, balance_amt from dpr_bizprint_bills;
  return null;
end $$;
create function dpr_private.bizprint_keep_cheques() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_day date := (new.synced_at at time zone 'Asia/Kathmandu')::date;
begin
  delete from dpr_bizprint_cheque_history where snap_date = v_day;
  insert into dpr_bizprint_cheque_history (snap_date, v_number, gl_code, cls_code, jv_amount, cheque_date)
  select v_day, v_number, gl_code, cls_code, jv_amount, cheque_date from dpr_bizprint_cheque_lines;
  return null;
end $$;
create trigger keep_history after insert or update on public.dpr_bizprint_bill_sync
  for each row execute function dpr_private.bizprint_keep_bills();
create trigger keep_history after insert or update on public.dpr_bizprint_sync
  for each row execute function dpr_private.bizprint_keep_cheques();

-- One total per day for each tab, over the last 180 days. Same rules as the screen (web/lib/dpr/biz.ts):
-- credits pay off the oldest bills of the same class; AMC and Machine are never overdue; Click and Others are
-- overdue after 7 days, Paper after the customer's Credit Days. Today's Credit Days and limits are used.
create function public.dpr_bizprint_trends() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(dpr_private.biz_role(), '') <> 'full' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (
    with b as (
      select h.*, case h.cls_code when 8 then 'Click' when 9 then 'AMC' when 10 then 'Machine'
                                  when 12 then 'A4' when 13 then 'Art Board' else 'Others' end as cls
        from dpr_bizprint_bill_history h
       where h.snap_date > (now() at time zone 'Asia/Kathmandu')::date - 180
    ),
    w as (
      select b.*, case when cls in ('A4', 'Art Board') then 'paper' else 'digital' end as book,
             -sum(least(balance_amt, 0)) over (partition by snap_date, gl_code, cls) as credit,
             sum(greatest(balance_amt, 0)) over (partition by snap_date, gl_code, cls
                                                 order by v_date, v_no, id rows unbounded preceding) as running
        from b
    ),
    o as (
      select w.*, case when balance_amt > 0 then least(balance_amt, greatest(running - credit, 0)) else 0 end as unpaid
        from w
    ),
    f as (
      select o.*, unpaid > 0 and cls not in ('AMC', 'Machine')
                  and snap_date - v_date > case when book = 'paper' then coalesce(c.credit_days, 30) else 7 end as late
        from o left join dpr_bizprint_credit_days c on c.gl_code = o.gl_code
    ),
    cust as (
      select snap_date, book, gl_code, sum(balance_amt) as total,
             coalesce(sum(unpaid) filter (where late), 0) as overdue,
             count(distinct v_no) filter (where late and cls = 'Click') as click_bills
        from f group by snap_date, book, gl_code
    ),
    bills as (
      select snap_date, book, sum(total) as total, sum(overdue) as overdue,
             count(*) filter (where case when book = 'paper' then overdue > 0
                                         else click_bills > coalesce(l.max_bills, 2) end) as over_limit
        from cust left join dpr_bizprint_bill_limits l on l.gl_code = cust.gl_code
       group by snap_date, book
    ),
    cheques as (
      select snap_date, case when cls_code in (12, 13) then 'paper' else 'digital' end as book,
             count(distinct v_number) as n
        from dpr_bizprint_cheque_history
       where cheque_date < snap_date and coalesce(cls_code, 0) not in (9, 10)
       group by 1, 2
    ),
    per_book as (
      select bills.book, jsonb_agg(jsonb_build_object('date', snap_date, 'total', total, 'overdue', overdue,
               'cheques', coalesce(cheques.n, 0), 'over_limit', over_limit) order by snap_date) as days
        from bills left join cheques using (snap_date, book)
       group by bills.book
    )
    select jsonb_build_object('digital', '[]'::jsonb, 'paper', '[]'::jsonb)
           || coalesce(jsonb_object_agg(book, days), '{}'::jsonb)
      from per_book);
end $$;
revoke all on function public.dpr_bizprint_trends() from public, anon;
grant execute on function public.dpr_bizprint_trends() to authenticated;

-- Start with today's figures.
update public.dpr_bizprint_bill_sync set synced_at = synced_at;
update public.dpr_bizprint_sync set synced_at = synced_at;
