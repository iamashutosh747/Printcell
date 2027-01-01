-- PART 1: DPR - Biz Print. Adds new things only; no one's access or current screen changes.
begin;

-- Separate Biz Print access. Empty = no access.
alter table public.portal_users
  add column dpr_biz_role text check (dpr_biz_role in ('full', 'pdc'));

-- Who may see Biz Print: admin = full, Sales never, everyone else as set.
create function public.portal_biz_role(u public.portal_users) returns text
language sql stable set search_path = public as $$
  select case when not u.active then null
              when u.is_admin then 'full'
              when u.staff_type = 'sales' then null
              else u.dpr_biz_role end
$$;
create function dpr_private.biz_role() returns text
language sql stable security definer set search_path = public as $$
  select public.portal_biz_role(u) from public.portal_users u where u.id = auth.uid()
$$;

-- Unpaid bills and credits from Biz Print's CVOS. Every sync replaces the whole set.
create table public.dpr_bizprint_bills (
  id          bigint generated always as identity primary key,
  v_no        text not null,
  v_date      date not null,
  gl_code     text not null,
  gl_desc     text,
  cls_code    int,
  source      text,
  balance_amt numeric not null
);
create table public.dpr_bizprint_bill_sync (
  id        boolean primary key default true check (id),
  synced_at timestamptz not null,
  lines     int not null
);
-- Paper Credit Days per customer. No row = 30.
create table public.dpr_bizprint_credit_days (
  gl_code     text primary key,
  credit_days int not null check (credit_days between 0 and 365),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
-- Only the functions below can read or write these.
alter table public.dpr_bizprint_bills       enable row level security;
alter table public.dpr_bizprint_bill_sync   enable row level security;
alter table public.dpr_bizprint_credit_days enable row level security;
revoke all on public.dpr_bizprint_bills, public.dpr_bizprint_bill_sync, public.dpr_bizprint_credit_days
  from anon, authenticated;

-- Called by the sync endpoint only.
create function public.dpr_bizprint_bills_replace(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'rows must be a list'; end if;
  if jsonb_array_length(p_rows) = 0 and (select count(*) from dpr_bizprint_bills) > 10 then
    raise exception 'No bills received. Kept the previous ones; check the database name.';
  end if;
  delete from dpr_bizprint_bills where true;
  insert into dpr_bizprint_bills (v_no, v_date, gl_code, gl_desc, cls_code, source, balance_amt)
  select x.v_no, x.v_date, coalesce(x.gl_code, ''), x.gl_desc, x.cls_code, x.source, x.balance_amt
    from jsonb_to_recordset(p_rows) as x(v_no text, v_date date, gl_code text, gl_desc text, cls_code int, source text, balance_amt numeric);
  get diagnostics v_n = row_count;
  insert into dpr_bizprint_bill_sync (id, synced_at, lines) values (true, now(), v_n)
  on conflict (id) do update set synced_at = excluded.synced_at, lines = excluded.lines;
  return v_n;
end $$;

-- Data for the Digital and Paper tabs. Full access only.
create function public.dpr_bizprint_report() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(dpr_private.biz_role(), '') <> 'full' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'bills_synced_at', (select synced_at from dpr_bizprint_bill_sync),
    'cheques_synced_at', (select synced_at from dpr_bizprint_sync),
    'bills', coalesce((select jsonb_agg(jsonb_build_object('v_no', v_no, 'v_date', v_date, 'gl_code', gl_code,
                'customer_name', gl_desc, 'cls_code', cls_code, 'amount', balance_amt)) from dpr_bizprint_bills), '[]'::jsonb),
    'pdcs', coalesce((select jsonb_agg(jsonb_build_object('v_number', v_number, 'gl_code', gl_code, 'customer_name', gl_desc,
                'cls_code', cls_code, 'amount', jv_amount, 'cheque_no', cheque_no, 'cheque_date', cheque_date))
              from dpr_bizprint_cheque_lines), '[]'::jsonb),
    'credit_days', coalesce((select jsonb_object_agg(gl_code, credit_days) from dpr_bizprint_credit_days), '{}'::jsonb));
end $$;

create function public.dpr_bizprint_set_credit_days(p_gl_code text, p_days int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(dpr_private.biz_role(), '') <> 'full' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if coalesce(p_gl_code, '') = '' or p_days is null or p_days not between 0 and 365 then
    raise exception 'Credit Days must be from 0 to 365.';
  end if;
  insert into dpr_bizprint_credit_days (gl_code, credit_days, updated_by) values (p_gl_code, p_days, auth.uid())
  on conflict (gl_code) do update set credit_days = excluded.credit_days, updated_at = now(), updated_by = excluded.updated_by;
end $$;

revoke all on function public.portal_biz_role(public.portal_users), dpr_private.biz_role(),
  public.dpr_bizprint_bills_replace(jsonb), public.dpr_bizprint_report(),
  public.dpr_bizprint_set_credit_days(text, int) from public, anon, authenticated;
grant execute on function public.dpr_bizprint_bills_replace(jsonb) to service_role;
grant execute on function public.dpr_bizprint_report(), public.dpr_bizprint_set_credit_days(text, int) to authenticated;

-- Tell the app about the new access. Adds one item to portal_me; stops if the line is not found once.
do $patch$
declare def text := pg_get_functiondef('public.portal_me()'::regprocedure);
        old text := $s$'tbo', case when ta.role$s$;
begin
  if (length(def) - length(replace(def, old, ''))) / length(old) <> 1 then
    raise exception 'portal_me has changed; nothing applied';
  end if;
  execute replace(def, old,
    $s$'dpr_biz', case when public.portal_biz_role(u) is not null
                    then jsonb_build_object('role', public.portal_biz_role(u)) end,
    $s$ || old);
end $patch$;

commit;
