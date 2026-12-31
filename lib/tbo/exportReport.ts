// Downloads that explain themselves: a PDF for the "order today" window, an Excel workbook for any report. Every workbook starts with an About sheet.
import { FM, label } from './bs'
import { STATUS, statusOf, reasonOf } from './forecast'
import type { ItemResult, Result } from './forecast'
import { orderToday, seasonLine } from './orderToday'
import type { OrderToday } from './orderToday'

export function saveBlob(data: BlobPart, name: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const stamp = (d = new Date()) => d.toISOString().slice(0, 10)
const when = (d = new Date()) => d.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// ---------- PDF: the explanation of the order today ----------
export async function orderTodayPdf(o: OrderToday) {
  const [{ jsPDF }, auto] = await Promise.all([import('jspdf'), import('jspdf-autotable')]); const autoTable = auto.default
  const doc = new jsPDF({ unit: 'pt', format: 'a4' }), W = doc.internal.pageSize.getWidth(), L = 40, T = W - 2 * L
  const INK: [number, number, number] = [16, 24, 40], MUTED: [number, number, number] = [102, 112, 133], BLUE: [number, number, number] = [70, 95, 255]
  let y = 48
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...INK); doc.text('If we order today', L, y); y += 18
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(...MUTED); doc.text(`Digital TBO, ${o.scope}. Worked out ${when(new Date(o.generated))}.`, L, y); y += 22
  doc.setFillColor(236, 243, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); const head = doc.splitTextToSize(o.headline, T - 24); const hh = head.length * 15 + 18; doc.roundedRect(L, y - 4, T, hh, 6, 6, 'F')
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...INK); doc.text(head, L + 12, y + 14); y += hh + 14
  const table = (headRow: string[], body: (string | number)[][], opts: object = {}) => { autoTable(doc, { startY: y, head: [headRow], body, theme: 'grid', margin: { left: L, right: L, bottom: 50 }, styles: { fontSize: 9.5, cellPadding: 5, textColor: INK, lineColor: [228, 231, 236], lineWidth: 0.5 }, headStyles: { fillColor: [29, 41, 57], textColor: 255, fontStyle: 'bold' }, ...opts }); y = (doc as any).lastAutoTable.finalY + 18 }
  table(['', ''], o.figures, { head: [], columnStyles: { 0: { cellWidth: 230, fontStyle: 'bold' } } })
  if (o.byType.length) { doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text('By type', L, y); y += 8
    table(['Type', 'Items', 'To order', 'By air', 'By sea', 'Pieces'], o.byType.map(t => [t.type, t.items, t.ordered, t.air.toLocaleString('en-IN'), t.sea.toLocaleString('en-IN'), t.total.toLocaleString('en-IN')]), { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } } }) }
  const para = (title: string, text: string) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); const lines = doc.splitTextToSize(text, T); if (y + 20 + lines.length * 13 > 790) { doc.addPage(); y = 48 }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...BLUE); doc.text(title, L, y); y += 15
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text(lines, L, y); y += lines.length * 13 + 12 }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...INK); if (y > 700) { doc.addPage(); y = 48 } doc.text('How this is worked out', L, y); y += 20
  o.explain.forEach(e => para(e.title, e.text))
  if (y > 640) { doc.addPage(); y = 48 }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text('Settings used', L, y); y += 8
  table(['Setting', 'Value'], o.settings, { columnStyles: { 0: { cellWidth: 230 } } })
  para('Things to keep in mind', o.caveats.map(c => '• ' + c).join('\n'))
  const pages = (doc as any).internal.getNumberOfPages(); for (let p = 1; p <= pages; p++) { doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(`Page ${p} of ${pages}`, W - L, 820, { align: 'right' }); doc.text('Digital TBO', L, 820) }
  doc.save(`order_today_${stamp()}.pdf`)
}

// ---------- Excel with an About sheet ----------
async function book() { const E = (await import('exceljs')).default; const wb = new E.Workbook(); wb.creator = 'Digital TBO'; wb.created = new Date(); return wb }
const HEAD = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF1D2939' } }
function styleHead(ws: any, row = 1) { const r = ws.getRow(row); r.font = { bold: true, color: { argb: 'FFFFFFFF' } }; r.height = 22; r.eachCell((c: any) => { c.fill = HEAD; c.alignment = { vertical: 'middle', wrapText: true } }) }
/** The About sheet: a title, then blocks of a heading with its text. Lines starting with "- " are listed as they are. */
function about(wb: any, title: string, blocks: [string, string | string[]][]) {
  const ws = wb.addWorksheet('About this report'); ws.getColumn(1).width = 34; ws.getColumn(2).width = 110
  ws.getCell('A1').value = title; ws.getCell('A1').font = { bold: true, size: 16 }; ws.getRow(1).height = 26
  let r = 3
  for (const [h, t] of blocks) { const lines = Array.isArray(t) ? t : [t]; lines.forEach((ln, i) => { if (i === 0) { ws.getCell(r, 1).value = h; ws.getCell(r, 1).font = { bold: true, color: { argb: 'FF3641F5' } }; ws.getCell(r, 1).alignment = { vertical: 'top' } } ws.getCell(r, 2).value = ln; ws.getCell(r, 2).alignment = { wrapText: true, vertical: 'top' }; r++ }); r++ }
  return ws
}
function grid(wb: any, name: string, head: string[], rows: any[][], opts: { widths?: number[]; fmt?: string; from?: number; note?: string } = {}) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', xSplit: opts.from ?? 1, ySplit: 1 }] }); ws.addRow(head); rows.forEach(r => ws.addRow(r)); styleHead(ws)
  ws.columns.forEach((c: any, i: number) => { c.width = opts.widths?.[i] ?? (i === 0 ? 30 : 14) })
  if (opts.fmt) ws.eachRow((row: any, n: number) => { if (n > 1) row.eachCell((c: any, i: number) => { if (i > (opts.from ?? 1) && typeof c.value === 'number') c.numFmt = opts.fmt }) })
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: head.length } }
  return ws
}

/** Any table on the dashboard, with a sheet that says what it is */
export async function tableWorkbook(head: string[], body: any[][], name: string, title: string, lines: string[], colHelp: [string, string][] = []) {
  const wb = await book()
  about(wb, title, [['What this is', lines.length ? lines : ['The table as shown on the dashboard.']], ['Created', when()], ['Rows', `${body.length} (the rows on screen when you exported, after any search or filter)`], ...(colHelp.length ? [['Columns', colHelp.map(([k, v]) => `${k}: ${v}`)] as [string, string[]]] : [])])
  grid(wb, 'Data', head, body, { widths: head.map((h, i) => (i === 0 ? 34 : Math.max(12, Math.min(40, h.length + 4)))), from: 0 })
  saveBlob(await wb.xlsx.writeBuffer(), `${name}_${stamp()}.xlsx`, XLSX_TYPE)
}

// ---------- the forecast report: how it is calculated, then item by item ----------
export async function forecastWorkbook(r: Result, items: ItemResult[], type: string, method: string) {
  const wb = await book(), c = r.cfg, s = r.season.clicks, m = r.months, o = orderToday(r, items, type === 'All' ? 'all items' : `${type.toLowerCase()}s`)
  const methodName = method === 'A' ? 'History only' : method === 'B' ? 'Clicks only' : 'Blend (toners by clicks, developers and drums by history, as set under Settings)'
  about(wb, `Forecast report: ${type === 'All' ? 'all items' : type + 's'}`, [
    ['What this is', ['The expected use, the stock coming in and the stock left, month by month, for every item, with what to order today.', `Created ${when()}. History of issues is complete to ${label(r.origin)}; clicks are complete to ${label(r.originC)}. The forecast covers ${label(m[0])} to ${label(m[m.length - 1])}.`, `Method: ${methodName}.`]],
    ['The sheets', ['Summary: one row per item, with its status, what to order today by air and by sea, and how long that lasts.', 'Expected use: pieces used per month, item by item.', 'Coming (inflows): pieces arriving per month from the orders on the Pipeline page.', 'Remaining stock: stock at the end of each month with no new orders, and again with the order today placed.', 'Order plan: month by month, how many pieces to order by sea and by air so each item keeps lasting.', 'Seasonality: the monthly pattern used.']],
    ['Expected use: toners', [`Clicks method. Clicks per machine, averaged over the last 12 months with each month's seasonal pattern taken out, times the machines in service that month, times the seasonal factor of the month ahead, divided by the clicks one piece gives.`, `One piece gives: rated yield in pages × ${c.ratedCov}% ÷ actual coverage of the colour. Machines planned for the future (planned additions on the Clicks and machines page, and planned machines of customers) are added from their start month.`, `Seasonal factor: clicks per machine in each month of the year compared with the average month, softened to ${s.ready ? Math.round(s.shrink * 100) + '%' : '0%'} of the full pattern (a year of history is short, and a month seen once is partly chance). ${seasonLine(r)}`]],
    ['Expected use: developers and drums', ['History method. Average monthly issues over the last 12 months with the seasonal pattern of the item\'s family taken out, times the seasonal factor of the month ahead (softened to the strength set under Settings).']],
    ['Remaining stock', 'Closing stock = opening stock + pieces arriving − expected use, month after month. Opening stock of the first month is the stock held now. “No new orders” means only the orders already on the Pipeline page arrive.'],
    ['Safety stock', `${c.z} × the usual month-to-month swing in issues × the square root of the lead time in months, rounded up. It is the least stock to hold.`],
    ['What to order today', [`Sea takes ${c.Lsea} months and air ${c.Lair} months. Pieces to order = expected use until the sea order arrives plus ${c.cov} months after it + safety stock − stock held − orders already coming in that time.`, `An item is flagged when its stock and coming orders would not last the sea lead time plus ${c.covMin} months. The order is then sized to last ${c.cov} months after arrival.`, 'If an item would fall below safety stock before a sea order could land, a small air order covers that gap and the sea order covers the rest.', '“Lasts until” is the month stock reaches the safety level again with both orders placed.']],
    ['Status words', STATUS.map(x => `${x.name}: ${x.hint}.`)],
    ['Settings used', [`Sea lead time ${c.Lsea} months`, `Air lead time ${c.Lair} months`, `Order to last ${c.cov} months after arrival; minimum ${c.covMin} months`, `Safety factor z ${c.z}`, `Rated coverage ${c.ratedCov}%`, 'The rest are under Settings in the dashboard.'].map(x => '- ' + x)],
    ['Keep in mind', o.caveats],
  ])
  // summary
  grid(wb, 'Summary', ['Item', 'Type', 'Colour', 'Status', 'Why', 'In stock now', 'Coming (total)', `Expected use, ${m.length} months`, 'Order today by air', 'Order today by sea', 'Order today, total', 'Lasts until', 'Cover after sea arrival (months)', 'Safety stock (sea)'],
    items.map(i => { const rc = i.rec; return [i.label, i.type, i.colour, STATUS.find(x => x.key === statusOf(i, c.Lair))!.name, reasonOf(i, r), Math.round(i.stock), Math.round(i.pipeline), Math.round(i.F.reduce((a, b) => a + b, 0)), rc.air, rc.sea, rc.total, rc.lastsUntil == null ? (rc.total ? 'beyond the months worked out' : '') : label(rc.lastsUntil), rc.lastsAfter == null ? '' : Math.round(Math.max(0, rc.lastsAfter) * 10) / 10, i.sea.safety] }),
    { widths: [30, 10, 8, 12, 60, 12, 14, 16, 14, 14, 14, 18, 18, 12], fmt: '#,##0' })
  const mHead = (first: string) => [first, ...m.map(label)]
  grid(wb, 'Expected use', [...mHead('Item'), 'Total'], items.map(i => [i.label, ...i.F.map(v => Math.round(v * 10) / 10), Math.round(i.F.reduce((a, b) => a + b, 0))]), { fmt: '#,##0.0', widths: [30, ...m.map(() => 14)] })
  grid(wb, 'Coming (inflows)', [...mHead('Item'), 'Total'], items.map(i => [i.label, ...i.arrAt, i.arrAt.reduce((a, b) => a + b, 0)]), { fmt: '#,##0' })
  const rs = wb.addWorksheet('Remaining stock', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] }); rs.addRow(['Item', 'Case', ...m.map(label)]); styleHead(rs); rs.getColumn(1).width = 30; rs.getColumn(2).width = 26
  for (const i of items) { rs.addRow([i.label, 'No new orders', ...i.proj.map(v => Math.round(v))]); rs.addRow([i.label, 'With the order today', ...i.rec.closing.slice(0, m.length).map(v => Math.round(v))]) }
  rs.eachRow((row: any, n: number) => { if (n > 1) { row.eachCell((c: any, k: number) => { if (k > 2) { c.numFmt = '#,##0'; const it = items[Math.floor((n - 2) / 2)]; if (typeof c.value === 'number' && c.value < it.sea.safety) c.font = { color: { argb: 'FFD92D20' }, bold: true } } }) } })
  rs.getRow(rs.rowCount + 2).getCell(1).value = 'Red is below the safety stock of the item (sea lead time).'
  for (const md of ['sea', 'air'] as const) grid(wb, `Order plan, ${md}`, [...mHead('Item'), 'Total'], items.map(i => [i.label, ...i.plan[md].qty.slice(0, m.length), i.plan[md].total]), { fmt: '#,##0' })
  // seasonality
  const fam = Object.keys(r.season.consumption).sort()
  grid(wb, 'Seasonality', ['Month', 'Clicks per machine: full pattern (1 = average month)', 'Clicks per machine: used', ...fam.map(f => `${f}: issues`)], FM.map((mn, k) => [mn, Math.round(s.raw[k] * 100) / 100, Math.round(s.idx[k] * 100) / 100, ...fam.map(f => Math.round(r.season.consumption[f][k] * 100) / 100)]), { widths: [14, 24, 20], fmt: '0.00' })
  saveBlob(await wb.xlsx.writeBuffer(), `forecast_report_${type.toLowerCase()}_${stamp()}.xlsx`, XLSX_TYPE)
}
