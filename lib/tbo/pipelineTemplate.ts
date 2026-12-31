// The pipeline import sheet: every item in the report in a drop-down, a month drop-down, quantity, PO, order date, status, notes.
export const PIPE_STATUS: [string, string][] = [['Ordered', 'ordered'], ['In transit', 'in_transit']]
export async function buildPipelineTemplate(productNames: string[], months: string[]): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Pipeline', { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = [{ header: 'Product', width: 34 }, { header: 'Quantity', width: 11 }, { header: 'PO or reference', width: 20 }, { header: 'Ordered on', width: 14 }, { header: 'Expected month', width: 18 }, { header: 'Status', width: 13 }, { header: 'Notes', width: 36 }]
  const head = ws.getRow(1); head.font = { bold: true }; head.height = 22; head.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F6F3' } }; c.border = { bottom: { style: 'thin', color: { argb: 'FFCDD0CA' } } }; c.alignment = { vertical: 'middle' } })
  const lists = wb.addWorksheet('Lists')
  lists.getCell('A1').value = 'Products'; lists.getCell('B1').value = 'Months'; lists.getCell('C1').value = 'Status'
  productNames.forEach((n, i) => (lists.getCell(`A${i + 2}`).value = n)); months.forEach((m, i) => (lists.getCell(`B${i + 2}`).value = m)); PIPE_STATUS.forEach(([l], i) => (lists.getCell(`C${i + 2}`).value = l))
  lists.getColumn(1).width = 36; lists.getColumn(2).width = 16; lists.getColumn(3).width = 14; lists.getRow(1).font = { bold: true }
  // every item is already listed on its own row, so only quantity and the details need filling in; spare rows follow for a second shipment of the same item
  const EXTRA = 30, last = productNames.length + 1 + EXTRA
  productNames.forEach((n, i) => { const c = ws.getCell(`A${i + 2}`); c.value = n; c.font = { bold: true } })
  // a quiet hairline under every row so the list reads as a form
  for (let r = 2; r <= last; r++) ws.getRow(r).eachCell({ includeEmpty: true }, c => { c.border = { bottom: { style: 'hair', color: { argb: 'FFCDD0CA' } } } })
  ws.autoFilter = { from: 'A1', to: 'G1' }
  // one rule per column range (exceljs writes overlapping ranges when rules are set cell by cell, which Excel can flag as damaged)
  const dv = (ws as any).dataValidations
  const rule = (extra: object, title: string, msg: string) => ({ allowBlank: true, showErrorMessage: true, errorStyle: 'stop', errorTitle: title, error: msg, ...extra })
  dv.add(`A2:A${last}`, rule({ type: 'list', formulae: [`Lists!$A$2:$A$${productNames.length + 1}`] }, 'Product', 'Choose a product from the list.'))
  dv.add(`B2:B${last}`, rule({ type: 'whole', operator: 'greaterThan', formulae: [0] }, 'Quantity', 'Enter a whole number above 0.'))
  dv.add(`D2:D${last}`, rule({ type: 'date', operator: 'greaterThan', formulae: [new Date(2020, 0, 1)] }, 'Ordered on', 'Enter a date, e.g. 2026-11-30.'))
  dv.add(`E2:E${last}`, rule({ type: 'list', formulae: [`Lists!$B$2:$B$${months.length + 1}`] }, 'Expected month', 'Choose a month from the list.'))
  dv.add(`F2:F${last}`, rule({ type: 'list', formulae: [`Lists!$C$2:$C$${PIPE_STATUS.length + 1}`] }, 'Status', 'Choose Ordered or In transit.'))
  ws.getColumn(4).numFmt = 'yyyy-mm-dd'
  const help = wb.addWorksheet('How to use')
  help.getColumn(1).width = 100
  ;['Every item in the report is already listed on the Pipeline sheet. Fill in Quantity and the other details on the items you have ordered, then import the file on the dashboard: Pipeline, Import from Excel.',
    'Rows with no Quantity are ignored, so you can leave the other items as they are. For a second shipment of the same item, use a blank row at the bottom and pick the item from the list.',
    'Quantity: whole pieces.',
    'Expected month: the Nepali month the stock should arrive. It counts towards projected stock in that month.',
    'Ordered on: the date you placed the order (optional). Status: Ordered or In transit (empty means Ordered).',
    'PO or reference and Notes are optional. Do not rename the headings or the sheets.',
    'Lines already in the pipeline with the same product, quantity, reference and month are skipped, so importing a file twice is safe.'].forEach((t, i) => (help.getCell(`A${i + 1}`).value = t))
  help.getRow(1).font = { bold: true }
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}
