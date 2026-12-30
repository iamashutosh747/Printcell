import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Mukta } from "next/font/google";
import "./globals.css";

const hanken = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-hanken" });
const mukta = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "500", "600"], variable: "--font-mukta" });

export const metadata: Metadata = { title: "Print Cell", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${hanken.variable} ${mukta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
