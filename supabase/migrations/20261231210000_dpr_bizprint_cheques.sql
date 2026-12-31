-- DPR: Biz Print Pvt. Ltd. post-dated cheques. Adds new tables and functions only.
-- Nothing belonging to Print Cell, and none of the old access codes' functions, is changed.

-- The lines exactly as Biz Print's server sends them. Every sync replaces the whole set.
create table public.dpr_bizprint_cheque_lines (
  id          bigint generated always as identity primary key,
  v_number    text not null,
  gl_code     text not null default '',
  gl_desc     text,
  cls_code    int,
  jv_amount   numeric not null,
  cheque_no   text,
  cheque_date date not null
);

create table public.dpr_bizprint_sync (
  id        boolean primary key default true check (id),
  synced_at timestamptz not null,
  lines     int not null
);

create table public.dpr_bizprint_cheques_sent (
  v_number      text not null,
  gl_code       text not null,
  agent_name    text not null,
  sent_date     date not null,
  marked_at     timestamptz not null default now(),
  customer_name text,
  cheque_no     text,
  cheque_date   date,
  amount        numeric,
  primary key (v_number, gl_code, agent_name, sent_date)
);

-- Only the functions below can read or write these.
alter table public.dpr_bizprint_cheque_lines enable row level security;
alter table public.dpr_bizprint_sync         enable row level security;
alter table public.dpr_bizprint_cheques_sent enable row level security;
revoke all on public.dpr_bizprint_cheque_lines, public.dpr_bizprint_sync, public.dpr_bizprint_cheques_sent from anon, authenticated;

-- One row per voucher, customer and agent. A4 (12) and Art Board (13) belong to Roshan Ghimire, everything else to Saman Jha,
-- so a voucher with both kinds shows as two rows.
create view dpr_private.bizprint_cheques as
  select v_number, gl_code, max(gl_desc) as customer_name,
         case when cls_code in (12, 13) then 'Roshan Ghimire' else 'Saman Jha' end as agent_name,
         cheque_no, cheque_date, sum(jv_amount) as amount
    from public.dpr_bizprint_cheque_lines
   group by v_number, gl_code, 4, cheque_no, cheque_date;

-- Called by the sync endpoint only.
create function public.dpr_bizprint_replace(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'rows must be a list'; end if;
  -- An empty list after many cheques usually means the wrong database (for example a new financial year).
  if jsonb_array_length(p_rows) = 0 and (select count(*) from dpr_bizprint_cheque_lines) > 10 then
    raise exception 'No cheques received. Kept the previous ones; check the database name.';
  end if;
  delete from dpr_bizprint_cheque_lines where true;
  insert into dpr_bizprint_cheque_lines (v_number, gl_code, gl_desc, cls_code, jv_amount, cheque_no, cheque_date)
  select x.v_number, coalesce(x.gl_code, ''), x.gl_desc, x.cls_code, x.jv_amount, x.cheque_no, x.cheque_date
    from jsonb_to_recordset(p_rows) as x(v_number text, gl_code text, gl_desc text, cls_code int, jv_amount numeric, cheque_no text, cheque_date date);
  get diagnostics v_n = row_count;
  insert into dpr_bizprint_sync (id, synced_at, lines) values (true, now(), v_n)
  on conflict (id) do update set synced_at = excluded.synced_at, lines = excluded.lines;
  return v_n;
end $$;

-- The next three are for signed-in people who can open the cheque pages today (DPR 'full' or 'pdc').
create function public.dpr_bizprint_data() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Kathmandu')::date;
begin
  if not exists (select 1 from dpr_private.auth(null) r where r.role in ('full', 'pdc')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'synced_at', (select synced_at from dpr_bizprint_sync),
    'pdcs', coalesce((select jsonb_agg(jsonb_build_object(
                'gl_code', p.gl_code, 'v_number', p.v_number, 'cheque_no', p.cheque_no, 'cheque_date', p.cheque_date,
                'age', v_today - p.cheque_date, 'amount', p.amount, 'customer_name', p.customer_name, 'agent_name', p.agent_name,
                'sent', exists (select 1 from dpr_bizprint_cheques_sent x where x.v_number = p.v_number and x.gl_code = p.gl_code
                                   and x.agent_name = p.agent_name and x.sent_date = v_today))
              order by p.customer_name, p.cheque_date, p.cheque_no)
            from dpr_private.bizprint_cheques p), '[]'::jsonb));
end $$;

create function public.dpr_bizprint_set_sent(p_v_number text, p_gl_code text, p_agent text, p_sent boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Kathmandu')::date;
begin
  if not exists (select 1 from dpr_private.auth(null) r where r.role in ('full', 'pdc')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not p_sent then
    delete from dpr_bizprint_cheques_sent
     where v_number = p_v_number and gl_code = p_gl_code and agent_name = p_agent and sent_date = v_today;
    return;
  end if;
  if not exists (select 1 from dpr_private.bizprint_cheques where v_number = p_v_number and gl_code = p_gl_code and agent_name = p_agent) then
    raise exception 'unknown cheque';
  end if;
  insert into dpr_bizprint_cheques_sent (v_number, gl_code, agent_name, sent_date, customer_name, cheque_no, cheque_date, amount)
  select v_number, gl_code, agent_name, v_today, customer_name, cheque_no, cheque_date, amount
    from dpr_private.bizprint_cheques where v_number = p_v_number and gl_code = p_gl_code and agent_name = p_agent
   limit 1
  on conflict do nothing;
end $$;

create function public.dpr_bizprint_sent_list(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_to   date := coalesce(p_to, (now() at time zone 'Asia/Kathmandu')::date);
  v_from date := coalesce(p_from, v_to);
begin
  if not exists (select 1 from dpr_private.auth(null) r where r.role in ('full', 'pdc')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_from > v_to then raise exception 'from date is after to date'; end if;
  if v_to - v_from > 400 then raise exception 'date range too long'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
             'v_number', s.v_number, 'gl_code', s.gl_code, 'sent_date', s.sent_date, 'customer_name', s.customer_name,
             'cheque_no', s.cheque_no, 'cheque_date', s.cheque_date, 'amount', s.amount, 'agent_name', s.agent_name)
           order by s.sent_date desc, s.customer_name, s.cheque_no)
    from dpr_bizprint_cheques_sent s where s.sent_date between v_from and v_to), '[]'::jsonb);
end $$;

revoke all on function public.dpr_bizprint_replace(jsonb), public.dpr_bizprint_data(),
  public.dpr_bizprint_set_sent(text, text, text, boolean), public.dpr_bizprint_sent_list(date, date) from public, anon, authenticated;
grant execute on function public.dpr_bizprint_replace(jsonb) to service_role;
grant execute on function public.dpr_bizprint_data(), public.dpr_bizprint_set_sent(text, text, text, boolean),
  public.dpr_bizprint_sent_list(date, date) to authenticated;

-- To undo (removes Biz Print cheques and sent marks only):
--   drop function public.dpr_bizprint_replace(jsonb), public.dpr_bizprint_data(),
--     public.dpr_bizprint_set_sent(text, text, text, boolean), public.dpr_bizprint_sent_list(date, date);
--   drop view dpr_private.bizprint_cheques;
--   drop table public.dpr_bizprint_cheque_lines, public.dpr_bizprint_sync, public.dpr_bizprint_cheques_sent;
