-- A separate database login for the Stock pages of the new portal (csrc-system project).
-- Run once, in Supabase > SQL Editor. The old Stock site keeps its own login.
--
-- 1. Paste this into the SQL Editor.
-- 2. In the editor (not in this file), replace PUT-YOUR-PASSWORD-HERE with a new
--    password of 24 or more letters and numbers, and keep a copy somewhere safe.
-- 3. Run it. It either does everything or nothing.

begin;

do $$
declare
  pw text := 'PUT-YOUR-PASSWORD-HERE';
begin
  if pw like 'PUT-%' or length(pw) < 24 or pw !~ '^[A-Za-z0-9]+$' then
    raise exception 'Set a password of 24 or more letters and numbers first. Nothing was changed.';
  end if;
  execute format('create role printcell_stock login password %L', pw);
end $$;

grant usage on schema public to printcell_stock;

-- Only what the Stock pages do with each table.
grant select, insert, update         on public.stock_product               to printcell_stock;
grant select, insert, update         on public.stock_gl_account            to printcell_stock;
grant select, insert, delete         on public.stock_txn                   to printcell_stock;
grant select, insert, update         on public.stock_import_batch          to printcell_stock;
grant select, insert, update, delete on public.stock_app_setting           to printcell_stock;
grant select, insert, update, delete on public.stock_supplier_invoice      to printcell_stock;
grant select, insert, update         on public.stock_supplier_invoice_line to printcell_stock;
grant select, insert, update         on public.stock_supplier_item_map     to printcell_stock;
grant select, insert, update, delete on public.stock_pipeline_lot          to printcell_stock;

grant select on
  public.stock_v_current_fy,
  public.stock_v_balance,
  public.stock_v_sales_monthly,
  public.stock_v_pipeline_open
to printcell_stock;

grant usage on sequence
  public.stock_import_batch_id_seq,
  public.stock_supplier_invoice_id_seq,
  public.stock_supplier_invoice_line_id_seq,
  public.stock_pipeline_lot_id_seq,
  public.stock_txn_id_seq
to printcell_stock;

-- These tables have row level security on, so this login needs a policy to see rows.
-- Each policy applies to printcell_stock only.
do $$
declare
  t text;
begin
  foreach t in array array[
    'stock_product', 'stock_gl_account', 'stock_txn', 'stock_import_batch', 'stock_app_setting',
    'stock_supplier_invoice', 'stock_supplier_invoice_line', 'stock_supplier_item_map', 'stock_pipeline_lot'
  ] loop
    execute format(
      'create policy printcell_stock_all on public.%I for all to printcell_stock using (true) with check (true)', t);
  end loop;
end $$;

commit;

-- To change the password later:
--   alter role printcell_stock password 'the-new-password';
--
-- To remove the login again:
--   begin;
--   do $$ declare t text; begin
--     for t in select tablename from pg_policies where policyname = 'printcell_stock_all' loop
--       execute format('drop policy printcell_stock_all on public.%I', t);
--     end loop;
--   end $$;
--   drop owned by printcell_stock;
--   drop role printcell_stock;
--   commit;
