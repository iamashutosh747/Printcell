-- DPR payment type per customer code. Rows are maintained directly in the database.
create table if not exists public.dpr_payment_terms (
  cust_code text primary key,
  customer_name text,
  payment_term text not null,
  updated_at timestamptz not null default now()
);
alter table public.dpr_payment_terms enable row level security;
revoke all on public.dpr_payment_terms from anon, authenticated;

-- Add payment_term to what the report and the list export return.
do $mig$
declare f text; d text; n text;
begin
  foreach f in array array['public.dpr_data(text)', 'public.dpr_export_customers(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position('payment_term' in d) > 0 then continue; end if;
    n := replace(d, $a$'credit_days', s.credit_days,$a$,
      $b$'credit_days', s.credit_days,
               'payment_term', (select t.payment_term from public.dpr_payment_terms t where t.cust_code = s.gl_code),$b$);
    if n = d then raise exception 'no change made to %', f; end if;
    execute n;
  end loop;
end $mig$;
