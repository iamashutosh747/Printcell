-- CSRC access: managers see all, engineers see their own visits, everyone else sees nothing.
-- A CSRC account counts only while it is active AND linked to an active person on the People page.
create function public.csrc_my_role() returns text
language sql stable security definer set search_path = public as $$
  select c.role
    from csrc_app_users c
    join portal_users p on p.csrc_user_id = c.id and p.active
   where c.id = auth.uid() and c.active
$$;

create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.csrc_my_role() = 'manager', false)
$$;

create or replace function public.auth_engineer_id() returns bigint
language sql stable security definer set search_path = public as $$
  select engineer_id from csrc_app_users
   where id = auth.uid() and public.csrc_my_role() = 'engineer'
$$;

-- Customers on the signed-in engineer's own visits.
create function public.csrc_my_customer_ids() returns setof bigint
language sql stable security definer set search_path = public as $$
  select s.customer_id::bigint
    from csrc_services s
    join csrc_service_engineers se on se.service_id = s.id
   where se.engineer_id = public.auth_engineer_id()
$$;

revoke all on function public.csrc_my_role(), public.csrc_my_customer_ids() from public, anon;
grant execute on function public.csrc_my_role(), public.csrc_my_customer_ids() to authenticated;

alter policy customers_select on public.csrc_customers
  using (public.is_manager() or id in (select public.csrc_my_customer_ids()));
alter policy machines_select on public.csrc_machines
  using (public.is_manager() or customer_id in (select public.csrc_my_customer_ids()));
alter policy ce_select on public.csrc_customer_engineers
  using (public.is_manager() or engineer_id = public.auth_engineer_id());
alter policy engineers_select on public.csrc_engineers
  using (public.csrc_my_role() is not null);
