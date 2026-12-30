import type { Metadata } from "next";
import { TboFrame } from "@/components/tbo/frame";
import { requireApp } from "@/lib/session";
import "./tbo.css";

export const metadata: Metadata = { title: "Digital TBO · Stock and order advice" };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await requireApp("tbo");
  return <TboFrame role={me.tbo!.role} me={me.full_name || me.username}>{children}</TboFrame>;
}
