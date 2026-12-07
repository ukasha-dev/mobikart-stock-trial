import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "MobiKart stock" };
// Every page reads live stock: never prerender at build time.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
