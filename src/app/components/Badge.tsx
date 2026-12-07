/** A phone or order status. Colour classes live in globals.css (.badge-<status>). */
export function Badge({ status }: { status: string }) {
  const text = status === "in_stock" ? "in stock" : status === "returned_to_supplier" ? "to supplier" : status.replace(/_/g, " ");
  return <span className={`badge badge-${status}`}>{text}</span>;
}
