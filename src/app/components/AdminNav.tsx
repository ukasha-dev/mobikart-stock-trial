"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/admin/orders", "Orders"],
  ["/admin/receive", "Receive"],
  ["/admin/stock", "Stock"],
  ["/admin/inventory", "Inventory"],
  ["/admin/history", "History"],
] as const;

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Staff">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
