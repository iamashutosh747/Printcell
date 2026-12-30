import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { People } from "@/components/portal/people";
import { requireMe } from "@/lib/session";
import "../portal.css";

export const metadata: Metadata = { title: "People · Print Cell" };

export default async function Page() {
  const me = await requireMe();
  if (!me.is_admin) notFound();
  return <People myId={me.id} />;
}
