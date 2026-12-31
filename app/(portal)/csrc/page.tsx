import type { Metadata } from "next";
import { CsrcApp } from "@/components/csrc/app";
import { requireApp } from "@/lib/session";
import "./csrc.css";

export const metadata: Metadata = { title: "CSRC · Customer service", manifest: "/csrc.webmanifest" };

export default async function Page() {
  const me = await requireApp("csrc");
  return <CsrcApp portalUserId={me.id} />;
}
