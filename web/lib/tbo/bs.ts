// Bikram Sambat helpers. Fiscal year runs Shrawan (1) to Ashadh (12). t = months since Shrawan 2082.
export const FM = ['Shrawan','Bhadra','Ashwin','Kartik','Mangsir','Poush','Magh','Falgun','Chaitra','Baisakh','Jestha','Ashadh']
export const FYS = ['2082-83','2083-84','2084-85']
export const tOf = (fy: string, fm: number) => (parseInt(fy.slice(0, 4)) - 2082) * 12 + fm - 1
export const fyOf = (t: number) => { const y = 2082 + Math.floor(t / 12); return `${y}-${String((y + 1) % 100).padStart(2, '0')}` }
export const fmOf = (t: number) => (((t % 12) + 12) % 12) + 1
// BS calendar year/month number (1 = Baisakh) for a fiscal month
export const bsYear = (t: number) => { const y = 2082 + Math.floor(t / 12); return fmOf(t) <= 9 ? y : y + 1 }
export const bsMonth = (t: number) => ((fmOf(t) + 2) % 12) + 1
export const tFromBs = (y: number, m: number) => { const fm = ((m - 4 + 12) % 12) + 1; const fy = m >= 4 ? y : y - 1; return (fy - 2082) * 12 + fm - 1 }
export const label = (t: number) => `${FM[fmOf(t) - 1]} ${bsYear(t)}`
export const short = (t: number) => `${FM[fmOf(t) - 1].slice(0, 3)} ${String(bsYear(t) % 100).padStart(2, '0')}`
export const parseCut = (s: string | undefined, dflt: number) => { if (!s) return dflt; const [fy, m] = s.split(':'); return tOf(fy, parseInt(m)) }
