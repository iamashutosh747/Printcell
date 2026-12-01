-- DPR: send each customer's agent name with dpr_data, so the customer list can be filtered by agent.
-- Additive only: one new key on each customer; who can see which customers is unchanged.
do $$
declare d text;
begin
  select pg_get_functiondef('public.dpr_data(text)'::regprocedure) into d;
  if d like '%''status'', s.status)%' then
    d := replace(d, '''status'', s.status)', '''status'', s.status,' || chr(10) || '               ''agent_name'', nullif(trim(m.agent_name), ''''))');
    execute d;
  end if;
end $$;
