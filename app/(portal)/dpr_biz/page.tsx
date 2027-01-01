import type { Metadata } from "next";
import { Suspense } from "react";
import { BizApp } from "@/components/dpr/biz-app";
import { requireApp } from "@/lib/session";
import "../dpr/dpr.css";

export const metadata: Metadata = { title: "DPR - Biz Print" };

export default async function Page() {
  const me = await requireApp("dpr_biz");
  return <Suspense><BizApp role={me.dpr_biz!.role} /></Suspense>;
}
