import Link from "next/link";
import { NotSetUp, Periods, Swatches } from "@/components/coverage/parts";
import { getDashboard, getMachineDays, hasToken } from "@/lib/coverage/data";
import { fmt, modelName, resolveFy, type Day } from "@/lib/coverage/rules";
import { requireApp } from "@/lib/session";

const pct = (v: number | null) => (v == null ? "–" : `${(v * 100).toFixed(1)}%`);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}`;

// Daily clicks as stacked bars (black-and-white under colour); hover a day for its figures.
function ClicksChart({ days }: { days: Day[] }) {
  if (days.length < 2) return null;
  const W = 1000, H = 170, max = Math.max(1, ...days.map((d) => d.bw_d + d.col_d));
  const bw = W / days.length, gap = days.length > 120 ? 0 : 1;
  const months = days.filter((d, i) => i === 0 || d.day.slice(8, 10) === "01");
  return (
    <figure className="sheet chart">
      <figcaption>
        <h2>Clicks per day</h2>
        <span className="legend"><span><i className="dot k" />Black and white</span><span><i className="dot c" />Colour</span><span className="muted">Busiest day {fmt(max)}</span></span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 18}`} preserveAspectRatio="none" role="img" aria-label={`Clicks per day over ${days.length} days, busiest ${fmt(max)}`}>
        {[0.5, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - H * f} y2={H - H * f} className="grid" />)}
        {days.map((d, i) => {
          const hb = (d.bw_d / max) * H, hc = (d.col_d / max) * H, x = i * bw;
          return (
            <g key={d.day} className="bar">
              <title>{`${dayLabel(d.day)} ${d.day.slice(0, 4)}: ${fmt(d.bw_d)} black and white, ${fmt(d.col_d)} colour`}</title>
              <rect x={x} y={0} width={bw} height={H} className="hit" />
              <rect x={x + gap / 2} y={H - hb} width={Math.max(0.6, bw - gap)} height={hb} className="bw" />
              <rect x={x + gap / 2} y={H - hb - hc} width={Math.max(0.6, bw - gap)} height={hc} className="col" />
            </g>
          );
        })}
        {months.map((d) => <text key={d.day} x={days.indexOf(d) * bw + 2} y={H + 14} className="tick">{dayLabel(d.day)}</text>)}
      </svg>
    </figure>
  );
}

export default async function Machine({ params, searchParams }: { params: Promise<{ serial: string }>; searchParams: Promise<{ fy?: string }> }) {
  await requireApp("coverage");
  if (!hasToken()) return <NotSetUp />;
  const serial = decodeURIComponent((await params).serial);
  const sp = await searchParams;
  const boot = await getDashboard([]);
  const { key, codes } = resolveFy(sp.fy, boot.fys);
  const { machine, days } = await getMachineDays(serial, codes);
  if (!machine) return <><p className="crumb"><Link href={`/coverage?fy=${key}`}>Back to all machines</Link></p><p className="empty">This machine isn't in scope.</p></>;
  const t = (k: "toner_k" | "toner_c" | "toner_m" | "toner_y") => days.reduce((s, d) => s + (d[k] ?? 0), 0);
  const shown = [...days].reverse();

  return (
    <>
      <p className="crumb"><Link href={`/coverage?fy=${key}`}>Back to all machines</Link></p>
      <header className="bar">
        <div>
          <h1>{machine.customer ?? serial}</h1>
          <p className="sub">{serial} · {modelName(machine.model)}</p>
        </div>
        <Periods options={["last", "current", "both"]} on={key} href={(p) => `/coverage/machine/${encodeURIComponent(serial)}?fy=${p}`} />
      </header>
      <Swatches items={[
        { value: fmt(days.reduce((s, d) => s + d.bw_d + d.col_d, 0)), label: "Total clicks", ink: "var(--g)" },
        { value: fmt(t("toner_k"), 2), label: "K toners used", ink: "var(--t-k)" },
        { value: fmt(t("toner_c"), 2), label: "C toners used", ink: "var(--t-c)" },
        { value: fmt(t("toner_m"), 2), label: "M toners used", ink: "var(--t-m)" },
        { value: fmt(t("toner_y"), 2), label: "Y toners used", ink: "var(--t-y)" },
      ]} />
      <ClicksChart days={days} />
      <div className="sheet wrap">
        {shown.length === 0 ? <p className="empty">No readings for this period.</p> : (
          <table>
            <thead>
              <tr>
                <th>Day</th><th className="n">B/W clicks</th><th className="n">Colour clicks</th>
                <th className="n"><i className="dot k" />K cover</th><th className="n"><i className="dot c" />C cover</th>
                <th className="n"><i className="dot m" />M cover</th><th className="n"><i className="dot y" />Y cover</th>
                <th className="n">K toner</th><th className="n">C toner</th><th className="n">M toner</th><th className="n">Y toner</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.day}>
                  <td>{d.day}</td>
                  <td className="n">{fmt(d.bw_d)}</td><td className="n">{fmt(d.col_d)}</td>
                  <td className="n">{pct(d.coverage_k)}</td><td className="n">{pct(d.coverage_c)}</td>
                  <td className="n">{pct(d.coverage_m)}</td><td className="n">{pct(d.coverage_y)}</td>
                  <td className="n">{fmt(d.toner_k, 3)}</td><td className="n">{fmt(d.toner_c, 3)}</td>
                  <td className="n">{fmt(d.toner_m, 3)}</td><td className="n">{fmt(d.toner_y, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
