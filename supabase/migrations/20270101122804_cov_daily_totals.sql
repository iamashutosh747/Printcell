-- Coverage trend lines: clicks and toner for all machines, one row per day. Read only: adds one function.
-- Same token check and same machines as cov_dashboard.
create function public.cov_daily_totals(p_token text, p_fy text[]) returns json
language plpgsql security definer set search_path = public as $$
begin
  if p_token is distinct from (select value from cov_settings where key = 'dashboard_token') then
    raise exception 'forbidden';
  end if;
  return coalesce((select json_agg(d order by d.day) from (
    select u.day, sum(u.bw_d + u.col_d)::bigint as clicks,
           coalesce(sum(u.toner_k), 0) + coalesce(sum(u.toner_c), 0) + coalesce(sum(u.toner_m), 0) + coalesce(sum(u.toner_y), 0) as toners
    from cov_daily_usage u join cov_scope_machines s using (serial)
    where u.fy = any(p_fy)
    group by u.day) d), '[]'::json);
end $$;
revoke all on function public.cov_daily_totals(text, text[]) from public;
grant execute on function public.cov_daily_totals(text, text[]) to anon, authenticated;
