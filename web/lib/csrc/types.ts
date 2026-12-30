export type CsrcMe = { id: string; username: string; role: "manager" | "engineer"; full_name: string; engineer_id: number | null };

export type Machine = { id?: number; customer_id?: number; brand: string | null; model: string; serial_no: string | null; install_date: string | null };

export type SchStatus = "new" | "overdue" | "due_soon" | "ok";

export type Customer = {
  id: number; name: string; address: string | null; contact_person: string | null; phone: string | null;
  install_date: string | null; initial_last_visit: string | null; sch_interval_days: number | null;
  last_sch_date: string | null; next_due_date: string | null;
  machines: Machine[]; assigned_engineers: number[]; sch_status: SchStatus;
};

export type Engineer = { id: number; name: string; phone: string | null; username?: string | null; app_user_id?: string | null };

export type VisitType = "SCH" | "OC";

export type Service = {
  id: number; customer_id: number; machine_id: number | null; type: VisitType; status: "scheduled" | "completed";
  scheduled_date: string; actual_date: string | null; problem_with: string | null; troubleshooting: string | null;
  comment: string | null; follow_up: string | null; spares_changed: string | null; spares_names: string | null;
  customer_feedback: number | null;
  customer_name: string | null; contact_person: string | null; customer_phone: string | null; customer_address: string | null;
  machine_brand: string | null; machine_model: string | null; machine_serial: string | null;
  engineers: { id: number; name: string }[];
};

/** What the visit report and the manual log entry both collect. */
export type ReportFields = {
  type: VisitType; machine_id: string; problem_with: string[]; troubleshooting: string[];
  comment: string; follow_up: string; spares_changed: string; spares_names: string;
};
