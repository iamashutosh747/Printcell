import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityList, type Row } from "@/components/portal/activity";
import { requireMe } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";
import "../portal.css";

export const metadata: Metadata = { title: "Activity · Print Cell" };

export default async function Page() {
  const me = await requireMe();
  if (!me.is_admin) notFound();
  const sb = await supabaseServer();
  const { data, error } = await sb.from("portal_activity").select("username, event, at, user_agent").order("at", { ascending: false }).limit(500);
  return (
    <main className="portal page">
      <Link className="back-link" href="/settings">Settings</Link>
      {error ? <p className="msg error">Can’t load activity. Check your connection and try again.</p> : <ActivityList rows={data as Row[]} />}
    </main>
  );
}
