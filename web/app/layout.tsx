import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Mukta } from "next/font/google";
import "./globals.css";

const body = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });
const mukta = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "500", "600"], variable: "--font-mukta" });

export const metadata: Metadata = { title: "Print Cell", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#0f1b2d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${mukta.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: 'try{if(localStorage.getItem("theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}' }} /></head>
      <body>{children}</body>
    </html>
  );
}
