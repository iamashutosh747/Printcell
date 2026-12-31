export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const rs = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const money = (n: unknown) => { const v = Number(n || 0); return v < 0 ? `(${rs.format(-v)})` : rs.format(v); };
/** Compact rupees: 1.25 Cr, 4.3 L, 2,500 */
export function short(n: unknown) {
  const v = Math.abs(Number(n || 0));
  const s = v >= 1e7 ? `${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `${(v / 1e5).toFixed(1)} L` : rs.format(v);
  return Number(n) < 0 ? `(${s})` : s;
}
export const hhmm = (t: string | null | undefined) => (t ? String(t).slice(0, 5) : "");
export const num1 = (n: unknown) => { const v = Number(n || 0); return Number.isInteger(v) ? String(v) : v.toFixed(1); };
export const qty = (n: unknown, unit?: string | null) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(Number(n || 0)) + (unit ? ` ${unit}` : "");
export const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu",
  day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
export function device(ua: string | null) {
  if (!ua) return "";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [br, os].filter(Boolean).join(" on ");
}
