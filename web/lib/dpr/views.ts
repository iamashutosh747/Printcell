import type { Report } from "./rules";

export type View = "customers" | "pdc" | "sent";
/** The DPR pages each role can open; the menu and the screen both read this. */
export const ROLE_VIEWS: Record<Report["role"], View[]> = { full: ["customers", "pdc", "sent"], pdc: ["pdc", "sent"], agent: ["customers"] };
export type BizView = "digital" | "paper" | "pdc" | "sent";
export const BIZ_VIEWS: Record<"full" | "pdc", BizView[]> = { full: ["digital", "paper", "pdc", "sent"], pdc: ["pdc", "sent"] };
export const BIZ_VIEW_LABELS: Record<BizView, string> = { digital: "Digital", paper: "Paper", pdc: "Cheques to send", sent: "Sent cheques" };
export const VIEW_LABELS: Record<View, string> = { customers: "Customers", pdc: "Cheques to send", sent: "Sent cheques" };
