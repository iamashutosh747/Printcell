-- Staff type per person, set on the People page. Recorded only: no access rule reads it yet.
alter table public.portal_users
  add column if not exists staff_type text check (staff_type in ('management', 'sales', 'engineer'));

update public.portal_users set staff_type = 'management'
 where staff_type is null and username in ('saman', 'rohit', 'roshans', 'sanjana');
update public.portal_users set staff_type = 'engineer'
 where staff_type is null and username in ('ashim', 'deepak', 'keshab', 'roshan');
