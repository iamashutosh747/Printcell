-- DPR: show the class of each Biz Print cheque. Changes only Biz Print objects added earlier; permissions stay as they are.
create or replace view dpr_private.bizprint_cheques as
  select v_number, gl_code, max(gl_desc) as customer_name,
         case when cls_code in (12, 13) then 'Roshan Ghimire' else 'Saman Jha' end as agent_name,
         cheque_no, cheque_date, sum(jv_amount) as amount,
         -- One row can cover more than one class of the same agent, so the names are listed together.
         string_agg(distinct case cls_code when 8 then 'Click' when 9 then 'AMC' when 10 then 'Machine'
                      when 12 then 'A4' when 13 then 'Art Board' else 'Others' end, ', ') as class_name
    from public.dpr_bizprint_cheque_lines
   group by v_number, gl_code, 4, cheque_no, cheque_date;

-- Kept with each sent mark, because a cleared cheque leaves the pending list.
alter table public.dpr_bizprint_cheques_sent add column class_name text;
update public.dpr_bizprint_cheques_sent s set class_name = c.class_name
  from dpr_private.bizprint_cheques c
 where c.v_number = s.v_number and c.gl_code = s.gl_code and c.agent_name = s.agent_name;

create or replace function public.dpr_bizprint_data() returns jsonb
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
                'age', v_today - p.cheque_date, 'amount', p.amount, 'customer_name', p.customer_name, 'agent_name', p.agent_name, 'class_name', p.class_name,
                'sent', exists (select 1 from dpr_bizprint_cheques_sent x where x.v_number = p.v_number and x.gl_code = p.gl_code
                                   and x.agent_name = p.agent_name and x.sent_date = v_today))
              order by p.customer_name, p.cheque_date, p.cheque_no)
            from dpr_private.bizprint_cheques p), '[]'::jsonb));
end $$;

create or replace function public.dpr_bizprint_set_sent(p_v_number text, p_gl_code text, p_agent text, p_sent boolean) returns void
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
  insert into dpr_bizprint_cheques_sent (v_number, gl_code, agent_name, sent_date, customer_name, cheque_no, cheque_date, amount, class_name)
  select v_number, gl_code, agent_name, v_today, customer_name, cheque_no, cheque_date, amount, class_name
    from dpr_private.bizprint_cheques where v_number = p_v_number and gl_code = p_gl_code and agent_name = p_agent
   limit 1
  on conflict do nothing;
end $$;

create or replace function public.dpr_bizprint_sent_list(p_from date, p_to date) returns jsonb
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
             'cheque_no', s.cheque_no, 'cheque_date', s.cheque_date, 'amount', s.amount, 'agent_name', s.agent_name, 'class_name', s.class_name)
           order by s.sent_date desc, s.customer_name, s.cheque_no)
    from dpr_bizprint_cheques_sent s where s.sent_date between v_from and v_to), '[]'::jsonb);
end $$;
