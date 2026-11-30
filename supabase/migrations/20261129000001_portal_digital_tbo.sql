-- Portal: Digital TBO tile (digitaltbo.ashutosh-sharma.com, repo digital-tbo).
-- Access lives in digital_tbo_access (managed on the app's own Access page), not on portal_users.
alter table public.portal_activity drop constraint if exists portal_activity_event_check;
alter table public.portal_activity add constraint portal_activity_event_check
  check (event in ('sign_in','open_csrc','open_tasks','open_dpr','open_coverage','open_stock','open_tbo'));
-- portal_me() additionally returns 'tbo': { role } from digital_tbo_access (see live function).
