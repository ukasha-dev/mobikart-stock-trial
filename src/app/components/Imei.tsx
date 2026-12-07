/**
 * An IMEI split the way it is built: 8-digit model code (TAC), 6-digit serial, check digit.
 * The gaps are CSS margins, so copying still gives the plain 15 digits.
 */
export function Imei({ value }: { value: string | null }) {
  if (!value) return null;
  if (!/^\d{15}$/.test(value)) return <span className="imei">{value}</span>;
  return (
    <span className="imei" title={value}>
      <span>{value.slice(0, 8)}</span>
      <span>{value.slice(8, 14)}</span>
      <span className="check">{value.slice(14)}</span>
    </span>
  );
}
