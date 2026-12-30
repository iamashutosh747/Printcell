// Tasks data. Same tables, rules and person-management function as the old Tasks app.
import type { Rule } from "./rules";
import { tasksDb as db } from "./session";

export type Person = { id: string; username: string; full_name: string; role: "admin" | "maker"; active: boolean; can_export: boolean };
export type Task = {
  id: string; name: string; company: string; maker_ids: string[]; reporting_to: string;
  frequency: string; rule: Rule; start_date: string; notes: string; active: boolean;
};
export type Completion = {
  id: string; task_id: string; due_date: string; status: "submitted" | "approved" | "returned";
  submitted_by: string | null; submitted_at: string | null; maker_note: string | null;
  reviewed_by: string | null; reviewed_at: string | null; admin_note: string | null;
};
export type Occ = { task: Task; due: string; from: string; completion: Completion | null };

export const COMPANIES = ["Both", "Print Cell Pvt. Ltd.", "Biz Print Pvt. Ltd."];
export const CO_SHORT: Record<string, string> = { Both: "Both", "Print Cell Pvt. Ltd.": "Print Cell", "Biz Print Pvt. Ltd.": "Biz Print" };
export const companyMatch = (filter: string, company: string) => filter === "all" || company === filter || company === "Both";

function unwrap<T>(r: { data: unknown; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}
const userId = async () => (await db().auth.getSession()).data.session?.user.id;

export const api = {
  people: async () => unwrap<Person[]>(await db().from("task_list_profiles").select("*").order("full_name")),
  tasks: async () => unwrap<Task[]>(await db().from("task_list_tasks").select("*").order("created_at")),
  completions: async (from: string, to: string) =>
    unwrap<Completion[]>(await db().from("task_list_completions").select("*").gte("due_date", from).lte("due_date", to)),
  submitted: async () => unwrap<Completion[]>(await db().from("task_list_completions").select("*").eq("status", "submitted")),
  submit: async (taskId: string, due: string, note: string) =>
    unwrap<Completion>(await db().from("task_list_completions").upsert(
      { task_id: taskId, due_date: due, status: "submitted", submitted_by: await userId(), submitted_at: new Date().toISOString(), maker_note: note },
      { onConflict: "task_id,due_date" },
    ).select().single()),
  unsubmit: async (id: string) => unwrap(await db().from("task_list_completions").delete().eq("id", id).eq("status", "submitted")),
  review: async (id: string, status: "approved" | "returned", note: string) =>
    unwrap(await db().from("task_list_completions")
      .update({ status, reviewed_by: await userId(), reviewed_at: new Date().toISOString(), admin_note: note }).eq("id", id)),
  reopen: async (id: string) =>
    unwrap(await db().from("task_list_completions").update({ status: "submitted", reviewed_by: null, reviewed_at: null, admin_note: "" }).eq("id", id)),
  saveTask: async (t: Omit<Task, "id"> & { id?: string }) =>
    unwrap<Task>(t.id
      ? await db().from("task_list_tasks").update(t).eq("id", t.id).select().single()
      : await db().from("task_list_tasks").insert(t).select().single()),
  updatePerson: async (id: string, patch: Partial<Person>) => unwrap(await db().from("task_list_profiles").update(patch).eq("id", id)),
  manage: async (body: Record<string, unknown>) => {
    const { data, error } = await db().functions.invoke("task-list-manage-users", { body });
    if (error) {
      const reply = await error.context?.json?.().catch(() => null);
      throw new Error(reply?.error ?? error.message);
    }
    return data;
  },
};
