import type { ReactNode } from "react";
import { Public_Sans } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font; no request to Google from the browser.
const sans = Public_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata = { title: "MobiKart stock" };
// Every page reads live stock: never prerender at build time.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}
