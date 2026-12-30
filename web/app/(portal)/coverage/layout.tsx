import type { Metadata } from "next";
import { Tabs } from "@/components/coverage/tabs";
import { requireApp } from "@/lib/session";
import "./coverage.css";

export const metadata: Metadata = { title: "Coverage · Toner supplied and used" };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireApp("coverage");
  return <div className="cov"><Tabs />{children}</div>;
}
