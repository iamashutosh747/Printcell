import type { Report } from "./rules";

export type View = "customers" | "pdc" | "sent";
/** The DPR pages each role can open; the menu and the screen both read this. */
export const ROLE_VIEWS: Record<Report["role"], View[]> = { full: ["customers", "pdc", "sent"], pdc: ["pdc", "sent"], agent: ["customers"] };
export const VIEW_LABELS: Record<View, string> = { customers: "Customers", pdc: "Cheques to send", sent: "Sent cheques" };
