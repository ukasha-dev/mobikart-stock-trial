import Link from "next/link";

export function ShopHeader() {
  return (
    <header className="shop-header">
      <div className="topbar-inner">
        <Link href="/" className="brand">
          MobiKart<span>.pk</span>
        </Link>
        <Link href="/admin" className="staff-link">
          Staff area
        </Link>
      </div>
    </header>
  );
}
