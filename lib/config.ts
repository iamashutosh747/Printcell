// The publishable key is public by design (it is already in every current Print Cell page).
// Row-level security in the database is what protects the data.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://fbtddbcypmevfokpiyzo.supabase.co";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_KEY ?? "sb_publishable_kPJUJh8ap5h1boN8uXwY1g_3cJfvfq-";
export const EMAIL_DOMAIN = "printcell.internal";
export const PORTAL_ORIGIN = "https://printcell.ashutosh-sharma.com";
