import type { Metadata } from "next";
import { TasksApp } from "@/components/tasks/app";
import { requireApp } from "@/lib/session";
import "./tasks.css";

export const metadata: Metadata = { title: "Tasks · Print Cell and Biz Print" };

export default async function Page() {
  const me = await requireApp("tasks");
  return <TasksApp portalUserId={me.id} />;
}
