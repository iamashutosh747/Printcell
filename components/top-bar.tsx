"use client";

import { usePathname } from "next/navigation";
import { APPS } from "@/lib/apps";
import { fmtBS, todayNepal } from "@/lib/tasks/rules";
import { ThemeToggle } from "./theme-toggle";

const OTHER: Record<string, string> = { people: "People", activity: "Activity", settings: "Settings" };

export function TopBar() {
  const part = usePathname().split("/")[1] ?? "";
  const title = !part ? "Overview" : (APPS.find((a) => a.key === part)?.name ?? OTHER[part] ?? "PrintCell");
  return (
    <header className="topbar">
      <strong>{title}</strong>
      <span className="np" suppressHydrationWarning>{fmtBS(todayNepal())}</span>
      <ThemeToggle />
    </header>
  );
}
