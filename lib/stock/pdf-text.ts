// Text from a PDF, laid out in rows and columns, for reading PFIs without an outside service.

export class PdfOpenError extends Error {}

/** The PDF's text, row by row, with a tab wherever there is a visible gap between words (a column break). */
export async function pdfText(pdf: Buffer): Promise<string> {
  const { getDocumentProxy } = await import("unpdf");
  let doc;
  try {
    doc = await getDocumentProxy(new Uint8Array(pdf));
  } catch {
    throw new PdfOpenError("This PDF could not be opened. It may be damaged or password protected.");
  }
  const pages: string[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 20); p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    type Item = { str: string; x: number; y: number; w: number; h: number };
    const items: Item[] = [];
    for (const it of content.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
      if (!it.str || !it.transform) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: Math.abs(it.height ?? it.transform[3] ?? 10) });
    }
    // Rows: items whose baselines are within a third of a line height, top to bottom.
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: Item[][] = [];
    for (const it of items) {
      const row = rows.at(-1);
      if (row && Math.abs(row[0].y - it.y) <= Math.max(2, row[0].h / 3)) row.push(it);
      else rows.push([it]);
    }
    pages.push(rows.map((row) => {
      row.sort((a, b) => a.x - b.x);
      let out = "", end = -Infinity;
      for (const it of row) {
        const gap = it.x - end;
        const charW = it.w && it.str.length ? it.w / it.str.length : it.h * 0.5;
        if (out) out += gap > charW * 1.8 ? "\t" : gap > charW * 0.15 ? " " : "";
        out += it.str;
        end = it.x + it.w;
      }
      return out.replace(/ {2,}/g, " ").replace(/\t\s*\t+/g, "\t");
    }).join("\n"));
  }
  return pages.join("\n\n");
}
