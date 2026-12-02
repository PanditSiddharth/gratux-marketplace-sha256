import { NextResponse } from "next/server";
import { HttpError } from "./errors.ts";

export { HttpError } from "./errors.ts";

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(data, { status, headers });
}

export function fail(status: number, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function handleError(e: unknown) {
  if (e instanceof HttpError) return fail(e.status, e.message, e.details ?? {});
  return fail(500, errorMessage(e));
}
