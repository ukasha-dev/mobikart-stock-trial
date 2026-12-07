/** Shows the ?ok= / ?error= message a server action redirected back with. */
export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (error)
    return (
      <p className="flash flash-error" role="alert">
        {error}
      </p>
    );
  if (ok)
    return (
      <p className="flash flash-ok" role="status">
        {ok}
      </p>
    );
  return null;
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
