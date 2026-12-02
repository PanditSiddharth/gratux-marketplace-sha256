/**
 * Transport-neutral errors. Kept out of `http.ts` so CLI scripts can reuse the
 * publish pipeline without importing `next/server`.
 */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}
