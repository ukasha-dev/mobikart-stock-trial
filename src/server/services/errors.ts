export type DomainErrorCode =
  | "invalid_input"
  | "invalid_imei"
  | "duplicate_imei"
  | "not_found"
  | "out_of_stock"
  | "wrong_phone"
  | "invalid_transition";

/** An expected business error, shown to the user as-is. Anything else is a bug. */
export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

/** Postgres error details, as postgres.js exposes them (possibly wrapped by Drizzle in `cause`). */
export function pgError(e: unknown): { code?: string; constraint_name?: string; detail?: string } | undefined {
  const err = e as { code?: string; cause?: unknown };
  if (err && typeof err.code === "string" && /^[0-9A-Z]{5}$/.test(err.code)) return err as never;
  if (err?.cause) return pgError(err.cause);
  return undefined;
}
