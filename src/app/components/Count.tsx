/** A right-aligned number cell; zeros are greyed so real stock stands out. */
export function Count({ n, strong }: { n: number; strong?: boolean }) {
  const cls = ["num", n === 0 ? "zero" : strong ? "strong" : ""].filter(Boolean).join(" ");
  return <td className={cls}>{n}</td>;
}
