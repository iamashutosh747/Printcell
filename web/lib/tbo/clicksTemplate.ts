// The monthly meter sheet, blank: the same columns the upload on Clicks and machines reads (Month, FY, Product, Start Count, End Count, Month Click).
import { FM } from '@/lib/tbo/bs'
export async function buildClicksTemplate(machines: string[], fys: string[]): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Monthly_Data', { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = [{ header: 'Month', width: 14 }, { header: 'FY', width: 11 }, { header: 'Product', width: 30 }, { header: 'Start Count', width: 14 }, { header: 'End Count', width: 14 }, { header: 'Month Click', width: 14 }]
  const head = ws.getRow(1); head.font = { bold: true }; head.height = 22
  head.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F6F3' } }; c.border = { bottom: { style: 'thin', color: { argb: 'FFCDD0CA' } } }; c.alignment = { vertical: 'middle' } })
  const lists = wb.addWorksheet('Lists')
  lists.getCell('A1').value = 'Months'; lists.getCell('B1').value = 'FY'; lists.getCell('C1').value = 'Machines'
  FM.forEach((m, i) => (lists.getCell(`A${i + 2}`).value = m)); fys.forEach((f, i) => (lists.getCell(`B${i + 2}`).value = f)); machines.forEach((m, i) => (lists.getCell(`C${i + 2}`).value = m))
  lists.getColumn(1).width = 14; lists.getColumn(2).width = 12; lists.getColumn(3).width = 34; lists.getRow(1).font = { bold: true }
  // one row per machine read in the month; Month Click works itself out from the two counters
  const LAST = 400
  for (let r = 2; r <= LAST; r++) {
    ws.getCell(`F${r}`).value = { formula: `IF(AND(ISNUMBER(D${r}),ISNUMBER(E${r})),E${r}-D${r},"")` } as any
    ws.getRow(r).eachCell({ includeEmpty: true }, c => { c.border = { bottom: { style: 'hair', color: { argb: 'FFCDD0CA' } } } })
  }
  ws.autoFilter = { from: 'A1', to: 'F1' }
  const dv = (ws as any).dataValidations
  const rule = (extra: object, title: string, msg: string) => ({ allowBlank: true, showErrorMessage: true, errorStyle: 'stop', errorTitle: title, error: msg, ...extra })
  dv.add(`A2:A${LAST}`, rule({ type: 'list', formulae: [`Lists!$A$2:$A$${FM.length + 1}`] }, 'Month', 'Choose a Nepali month from the list.'))
  dv.add(`B2:B${LAST}`, rule({ type: 'list', formulae: [`Lists!$B$2:$B$${fys.length + 1}`] }, 'FY', 'Choose the financial year from the list, e.g. 2082-83 (it starts in Shrawan).'))
  dv.add(`C2:C${LAST}`, { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [`Lists!$C$2:$C$${Math.max(machines.length, 1) + 1}`] })
  dv.add(`D2:E${LAST}`, rule({ type: 'whole', operator: 'greaterThanOrEqual', formulae: [0] }, 'Counter', 'Enter the meter counter as a whole number, 0 or more.'))
  ws.getColumn(4).numFmt = '#,##0'; ws.getColumn(5).numFmt = '#,##0'; ws.getColumn(6).numFmt = '#,##0'
  const help = wb.addWorksheet('How to use'); help.getColumn(1).width = 100
  ;['Fill one row for every machine you read in the month, then upload the file on the dashboard: Clicks and machines, Upload the monthly meter sheet.',
    'Month: the Nepali month the counters were read for (Shrawan to Ashadh). FY: the financial year that month belongs to, written 2082-83. A year starts in Shrawan.',
    'Product: the machine model, picked from the list. A model the dashboard does not know yet can be typed in; it is flagged on upload until it has a toner family under Settings.',
    'Start Count and End Count: the meter counter at the start and at the end of the month. Month Click works itself out as End minus Start.',
    'A machine whose Start Count is 0 is treated as new: its first month is left out of the per-machine average.',
    'Customer names are not needed and are never saved. Uploading again replaces the same machine-months, so a corrected file is safe.',
    'Do not rename the headings or move the Monthly_Data sheet from the first position.'].forEach((t, i) => (help.getCell(`A${i + 1}`).value = t))
  help.getRow(1).font = { bold: true }
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}
