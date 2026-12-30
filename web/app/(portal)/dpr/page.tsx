import type { Metadata } from "next";
import { DprApp } from "@/components/dpr/app";
import { requireApp } from "@/lib/session";
import "./dpr.css";

export const metadata: Metadata = { title: "DPR · Customer dues" };

export default async function Page() {
  await requireApp("dpr");
  return <DprApp />;
}
