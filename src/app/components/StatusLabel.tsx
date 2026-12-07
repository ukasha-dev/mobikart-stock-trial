export function StatusLabel({ status }: { status: string | null }) {
  return status ? <span>{status.replace(/_/g, " ")}</span> : <span>—</span>;
}
