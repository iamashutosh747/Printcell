// One icon set, drawn here: 20px grid, 1.6 stroke, round caps. Names are what they mean in the app.
const P: Record<string, React.ReactNode> = {
  overview: <><rect x="3" y="3" width="5.5" height="5.5" rx="1.5" /><rect x="11.5" y="3" width="5.5" height="5.5" rx="1.5" /><rect x="3" y="11.5" width="5.5" height="5.5" rx="1.5" /><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.5" /></>,
  stock: <><path d="M10 2.5 16.5 6v8L10 17.5 3.5 14V6z" /><path d="M3.5 6 10 9.5 16.5 6M10 9.5v8" /></>,
  consumption: <path d="M4.5 16V9.5M10 16V4M15.5 16v-4.5" />,
  forecast: <><path d="m3 14 4.5-4.5 3 3L17 5.5" /><path d="M13 5.5h4v4" /></>,
  pipeline: <><path d="M2.5 5.5h9v8h-9zM11.5 8.5H15l2.5 3v2h-6z" /><circle cx="6" cy="14.5" r="1.7" /><circle cx="14.5" cy="14.5" r="1.7" /></>,
  clicks: <><path d="M5.5 7V3.5h9V7M5.5 14h-2v-6.5h13V14h-2" /><path d="M5.5 11.5h9v5h-9z" /></>,
  customers: <><circle cx="7.5" cy="7" r="2.6" /><path d="M2.5 16c0-2.8 2.2-4.5 5-4.5s5 1.7 5 4.5" /><circle cx="14" cy="7.5" r="2" /><path d="M14.5 11.8c2 .3 3.2 1.7 3.2 4" /></>,
  products: <><path d="M3 3h7l7 7-7 7-7-7z" /><circle cx="6.5" cy="6.5" r="1" /></>,
  settings: <><path d="M3 6h14M3 14h14" /><circle cx="7" cy="6" r="2" fill="var(--card)" /><circle cx="13" cy="14" r="2" fill="var(--card)" /></>,
  access: <path d="M10 2.5 16 5v4.5c0 4-2.6 6.5-6 8-3.4-1.5-6-4-6-8V5z" />,
  sync: <><path d="M16.5 10a6.5 6.5 0 1 1-2-4.7" /><path d="M16.5 3.5v3h-3" /></>,
  sun: <><circle cx="10" cy="10" r="3.5" /><path d="M10 2v1.8M10 16.2V18M2 10h1.8M16.2 10H18M4.3 4.3l1.3 1.3M14.4 14.4l1.3 1.3M15.7 4.3l-1.3 1.3M5.6 14.4l-1.3 1.3" /></>,
  moon: <path d="M16.5 11.5A6.8 6.8 0 0 1 8.5 3.5a6.8 6.8 0 1 0 8 8z" />,
  bell: <><path d="M5 8a5 5 0 0 1 10 0c0 4 1.5 5 1.5 5h-13S5 12 5 8z" /><path d="M8.3 16a2 2 0 0 0 3.4 0" /></>,
  search: <><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></>,
  menu: <path d="M3.5 6h13M3.5 10h8.5M3.5 14h13" />,
  close: <path d="m5 5 10 10M15 5 5 15" />,
  chevdown: <path d="m5 7.5 5 5 5-5" />,
  chevright: <path d="m7.5 5 5 5-5 5" />,
  chevleft: <path d="m12.5 5-5 5 5 5" />,
  arrowup: <path d="M10 16V4.5M5 9.5l5-5 5 5" />,
  arrowdown: <path d="M10 4v11.5M5 10.5l5 5 5-5" />,
  logout: <><path d="M8 3.5H4.5v13H8" /><path d="M12 6.5 15.5 10 12 13.5M15.5 10H8" /></>,
  apps: <><circle cx="5" cy="5" r="1.5" /><circle cx="10" cy="5" r="1.5" /><circle cx="15" cy="5" r="1.5" /><circle cx="5" cy="10" r="1.5" /><circle cx="10" cy="10" r="1.5" /><circle cx="15" cy="10" r="1.5" /><circle cx="5" cy="15" r="1.5" /><circle cx="10" cy="15" r="1.5" /><circle cx="15" cy="15" r="1.5" /></>,
  alert: <><path d="M10 3 18 16.5H2z" /><path d="M10 8v3.5M10 14v.01" /></>,
  more: <><circle cx="4.5" cy="10" r="1" /><circle cx="10" cy="10" r="1" /><circle cx="15.5" cy="10" r="1" /></>,
  chat: <><path d="M3.5 5.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-3.5 3v-3a2 2 0 0 1-2-2z" /><path d="M7 7.5h6M7 10h3.5" /></>,
  logo: <path d="M5 16V8.5M10 16V4M15 16v-5.5" strokeWidth="2.2" />,
}
export function Icon({ name, size = 20 }: { name: keyof typeof P | string; size?: number }) {
  return <svg className="ic" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">{P[name]}</svg>
}
