// Reads and writes, ported from the CSRC app. Row-level security is the real boundary.
import { csrcDb } from "./session";
import { MAX_CUSTOMERS_PER_DAY, engineerAtLimit, schStatus, todayIso, type DayLoads } from "./rules.ts";
import type { Customer, CsrcMe, Engineer, Machine, ReportFields, Service, VisitType } from "./types";

type Result<T> = { data: T; error: { message: string } | null };
function unwrap<T>(res: Result<T>): NonNullable<T> {
  if (res.error) throw new Error(res.error.message || "Request failed");
  return res.data as NonNullable<T>;
}

async function manageUsers(action: string, payload: Record<string, unknown>) {
  const { data, error } = await csrcDb().functions.invoke("manage-users", { body: { action, ...payload } });
  if (error) {
    const body = await error.context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message ?? "Request failed");
  }
  if (data?.error) throw new Error(data.error);
}

export async function fetchCustomers(): Promise<Customer[]> {
  const sb = csrcDb();
  const [a, b, c] = await Promise.all([
    sb.from("csrc_customer_schedule").select("*").eq("active", true).order("name"),
    sb.from("csrc_machines").select("*"),
    sb.from("csrc_customer_engineers").select("*"),
  ]);
  const customers = unwrap(a), machines = unwrap(b), links = unwrap(c);
  const today = todayIso();
  return customers.map((row) => ({
    ...row,
    machines: machines.filter((m) => m.customer_id === row.id),
    assigned_engineers: links.filter((l) => l.customer_id === row.id).map((l) => l.engineer_id),
    sch_status: schStatus(row.next_due_date, today),
  }));
}

export async function fetchEngineers(withLogins: boolean): Promise<Engineer[]> {
  const sb = csrcDb();
  const engineers: Engineer[] = unwrap(await sb.from("csrc_engineers").select("*").eq("active", true).order("name"));
  if (!withLogins) return engineers;
  const users = unwrap(await sb.from("csrc_app_users").select("id, username, engineer_id").eq("role", "engineer"));
  return engineers.map((e) => {
    const u = users.find((x) => x.engineer_id === e.id);
    return { ...e, username: u?.username ?? null, app_user_id: u?.id ?? null };
  });
}

export async function fetchServices(f: { status?: string; type?: string; customerId?: string; from?: string; to?: string } = {}): Promise<Service[]> {
  let q = csrcDb().from("csrc_services").select(`
    *,
    customers:csrc_customers ( name, contact_person, phone, address ),
    machines:csrc_machines ( brand, model, serial_no ),
    service_engineers:csrc_service_engineers ( engineer_id, engineers:csrc_engineers ( id, name ) )
  `);
  if (f.status) q = q.eq("status", f.status);
  if (f.type) q = q.eq("type", f.type);
  if (f.customerId) q = q.eq("customer_id", f.customerId);
  if (f.from) q = q.gte("actual_date", f.from);
  if (f.to) q = q.lte("actual_date", f.to);
  const rows = unwrap(await q.order("scheduled_date", { ascending: false }).order("id", { ascending: false }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (rows as any[]).map((s) => ({
    ...s,
    customer_name: s.customers?.name ?? null,
    contact_person: s.customers?.contact_person ?? null,
    customer_phone: s.customers?.phone ?? null,
    customer_address: s.customers?.address ?? null,
    machine_brand: s.machines?.brand ?? null,
    machine_model: s.machines?.model ?? null,
    machine_serial: s.machines?.serial_no ?? null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    engineers: (s.service_engineers || []).map((se: any) => se.engineers).filter(Boolean),
  }));
}

export async function fetchDayLoads(from: string, to: string): Promise<DayLoads> {
  const rows = unwrap(await csrcDb().from("csrc_services")
    .select("customer_id, scheduled_date, service_engineers:csrc_service_engineers ( engineer_id )")
    .gte("scheduled_date", from).lte("scheduled_date", to));
  const loads: DayLoads = {};
  for (const r of rows) for (const se of r.service_engineers || []) {
    (loads[`${r.scheduled_date}|${se.engineer_id}`] ??= new Set()).add(Number(r.customer_id));
  }
  return loads;
}

export async function checkEngineerLimit(date: string, dateLabel: string, customerId: number, engineerIds: number[], engineers: Engineer[]) {
  const loads = await fetchDayLoads(date, date);
  const blocked = engineerIds.filter((id) => engineerAtLimit(loads, date, customerId, id));
  if (blocked.length) {
    const names = blocked.map((id) => engineers.find((e) => e.id === id)?.name ?? "An engineer");
    throw new Error(`${names.join(", ")} already ${blocked.length > 1 ? "have" : "has"} ${MAX_CUSTOMERS_PER_DAY} customers on ${dateLabel}.`);
  }
}

export async function createAssignment(a: { customerId: number; machineId: number | null; type: VisitType; date: string; engineerIds: number[] }) {
  unwrap(await csrcDb().rpc("create_service_assignment", {
    p_customer_id: a.customerId, p_machine_id: a.machineId, p_type: a.type,
    p_scheduled_date: a.date, p_engineer_ids: a.engineerIds,
  }));
}

async function setServiceEngineers(serviceId: number, engineerIds: number[]) {
  const sb = csrcDb();
  unwrap(await sb.from("csrc_service_engineers").delete().eq("service_id", serviceId));
  if (engineerIds.length) {
    unwrap(await sb.from("csrc_service_engineers").insert(engineerIds.map((engineer_id) => ({ service_id: serviceId, engineer_id }))));
  }
}
export const updateAssignmentEngineers = setServiceEngineers;

export async function removeScheduled(id: number) {
  unwrap(await csrcDb().from("csrc_services").delete().eq("id", id).eq("status", "scheduled"));
}

function reportColumns(r: ReportFields) {
  return {
    type: r.type,
    machine_id: r.machine_id ? Number(r.machine_id) : null,
    problem_with: r.problem_with.length ? r.problem_with.join(", ") : null,
    troubleshooting: r.troubleshooting.length ? r.troubleshooting.join("\n") : null,
    comment: r.comment || null,
    follow_up: r.follow_up || null,
    spares_changed: r.spares_changed || null,
    spares_names: r.spares_names || null,
  };
}

export async function completeService(id: number, r: ReportFields & { actual_date: string }) {
  unwrap(await csrcDb().from("csrc_services").update({ status: "completed", actual_date: r.actual_date, ...reportColumns(r) }).eq("id", id));
}

export async function saveLogEntry(me: CsrcMe, id: number | null,
  entry: ReportFields & { customerId: number; date: string; engineerIds: number[] }) {
  const sb = csrcDb();
  const row = { customer_id: entry.customerId, scheduled_date: entry.date, actual_date: entry.date, ...reportColumns(entry) };
  if (id) {
    unwrap(await sb.from("csrc_services").update(row).eq("id", id));
    await setServiceEngineers(id, entry.engineerIds);
  } else {
    const made = unwrap(await sb.from("csrc_services").insert({ ...row, status: "completed", created_by: me.id }).select("id").single());
    await setServiceEngineers(made.id, entry.engineerIds);
  }
}

export async function deleteLogEntry(id: number) {
  unwrap(await csrcDb().from("csrc_services").delete().eq("id", id));
}

export type CustomerForm = {
  name: string; address: string; contact_person: string; phone: string; install_date: string | null;
  initial_last_visit: string; sch_interval_days: number; assigned_engineers: number[]; machines: Machine[];
};

export async function saveCustomer(existingId: number | null, f: CustomerForm) {
  const sb = csrcDb();
  const base = {
    name: f.name, address: f.address || null, contact_person: f.contact_person || null, phone: f.phone || null,
    install_date: f.install_date || null, initial_last_visit: f.initial_last_visit || null,
    sch_interval_days: f.sch_interval_days || 21,
  };
  let id = existingId;
  if (id) unwrap(await sb.from("csrc_customers").update(base).eq("id", id));
  else id = unwrap(await sb.from("csrc_customers").insert(base).select("id").single()).id as number;

  // Update machines in place. Deleting and re-inserting them (as the old app did) clears the
  // machine on every past visit, because csrc_services.machine_id is "on delete set null".
  const kept = f.machines.filter((m) => m.model?.trim() || m.serial_no?.trim());
  const keptIds = kept.map((m) => m.id).filter(Boolean);
  const current = unwrap(await sb.from("csrc_machines").select("id").eq("customer_id", id));
  const gone = current.map((m) => m.id).filter((mid) => !keptIds.includes(mid));
  if (gone.length) unwrap(await sb.from("csrc_machines").delete().in("id", gone));
  for (const m of kept) {
    const row = { customer_id: id, serial_no: m.serial_no || null, brand: m.brand || null, model: m.model || "", install_date: m.install_date || null };
    const { error } = m.id
      ? await sb.from("csrc_machines").update(row).eq("id", m.id)
      : await sb.from("csrc_machines").insert(row);
    if (error) throw new Error(error.message.includes("duplicate") ? "That machine serial number is already in use." : error.message);
  }

  unwrap(await sb.from("csrc_customer_engineers").delete().eq("customer_id", id));
  if (f.assigned_engineers.length) {
    unwrap(await sb.from("csrc_customer_engineers").insert(f.assigned_engineers.map((engineer_id) => ({ customer_id: id, engineer_id }))));
  }
}

export async function deactivateCustomer(id: number) {
  unwrap(await csrcDb().from("csrc_customers").update({ active: false }).eq("id", id));
}

export async function saveEngineer(existing: Engineer | null, f: { name: string; phone: string; username: string; password: string }) {
  const sb = csrcDb();
  const row = { name: f.name, phone: f.phone || null };
  let id = existing?.id;
  if (id) unwrap(await sb.from("csrc_engineers").update(row).eq("id", id));
  else id = unwrap(await sb.from("csrc_engineers").insert(row).select("id").single()).id as number;
  if (!f.username) return;
  if (existing?.app_user_id) {
    await manageUsers("update_login", { app_user_id: existing.app_user_id, username: f.username, password: f.password || undefined, full_name: f.name });
  } else if (f.password) {
    await manageUsers("create_engineer_login", { username: f.username, password: f.password, full_name: f.name, engineer_id: id });
  } else {
    throw new Error("Set a password to create this engineer's login.");
  }
}

export async function deactivateEngineer(e: Engineer) {
  unwrap(await csrcDb().from("csrc_engineers").update({ active: false }).eq("id", e.id));
  if (e.app_user_id) {
    try { await manageUsers("delete_login", { app_user_id: e.app_user_id }); } catch { /* the engineer is still deactivated */ }
  }
}
