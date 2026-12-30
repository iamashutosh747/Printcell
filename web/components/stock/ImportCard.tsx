"use client";
import Papa from "papaparse";
import { useRouter } from "next/navigation";
import { useState } from "react";

// Only the columns each import reads are sent, which keeps every request small.
const COLUMNS: Record<string, string[]> = {
  transactions: ["V_No", "V_Date", "V_Miti", "Gl_Code", "S_no", "ProductCode", "Quantity", "StockQty", "Rate", "Netamt", "Amount", "Transaction_type", "source", "RefV_No"],
  products: ["P_Code", "P_Desc", "Unit", "P_Type"],
  gl: ["Gl_Code", "Gl_Desc"],
  classification: ["Product Code", "Group", "Sub Group", "Lead Time (months)", "Safety (months)", "Cover (months)", "MOQ"],
};
const BATCH = 500;

export default function ImportCard({ kind, title, help, askYear }: { kind: string; title: string; help: string; askYear?: boolean }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [year, setYear] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState("");

  async function run() {
    if (!file) return;
    setBusy(true);
    setLog("Reading file…");
    try {
      const text = (await file.text()).replace(/^﻿/, "");
      const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
      const wanted = new Set(COLUMNS[kind].map((c) => c.toLowerCase()));
      const rows = parsed.data.map((r) => {
        const o: Record<string, string> = {};
        for (const [k, v] of Object.entries(r)) if (wanted.has(k.trim().toLowerCase()) && v !== "NULL" && v !== "") o[k.trim()] = v;
        return o;
      });
      const total = Math.max(1, Math.ceil(rows.length / BATCH));
      let batchId: number | undefined;
      let fy = year.trim() || undefined;
      let written = 0;
      const rejected: { row: number; error: string }[] = [];
      let unknown = 0;
      for (let b = 0; b < total; b++) {
        setLog(`Uploading batch ${b + 1} of ${total}…`);
        const res = await fetch(`/stock/api/import/${kind}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ batch: b + 1, total_batches: total, import_batch_id: batchId, fiscal_year: fy, file_name: file.name, row_offset: b * BATCH, rows: rows.slice(b * BATCH, (b + 1) * BATCH) }),
        });
        const json = await res.json();
        if (!json.success) throw new Error(json.error ?? `HTTP ${res.status}`);
        batchId = json.import_batch_id;
        fy = json.fiscal_year ?? fy;
        written += json.written;
        rejected.push(...json.rejected);
        unknown += json.unknown_products ?? 0;
      }
      const lines = [`Done: ${rows.length} rows read, ${written} saved${fy ? ` for FY ${fy}` : ""}.`];
      if (unknown) lines.push(`${unknown} product codes were not in the product master.`);
      if (rejected.length) lines.push(`${rejected.length} rows skipped:`, ...rejected.slice(0, 8).map((r) => `  row ${r.row}: ${r.error}`));
      setLog(lines.join("\n"));
      router.refresh();
    } catch (e) {
      setLog(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <h2>{title}</h2>
      <p className="muted small" style={{ margin: "0 0 14px" }}>{help}</p>
      <div className="form">
        <label>CSV file<input type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        {askYear && <label>Fiscal year<input value={year} onChange={(e) => setYear(e.target.value)} placeholder="Auto, e.g. 2083-84" size={14} /></label>}
        <button onClick={run} disabled={!file || busy}>{busy ? "Importing…" : "Import"}</button>
      </div>
      {log && <div className="progress">{log}</div>}
    </div>
  );
}
