/**
 * Admin authentication: one shared password (ADMIN_PASSWORD) and an HMAC-signed
 * session cookie. Uses only Web Crypto so it runs in both proxy (Node.js) and
 * route handlers.
 */

export const SESSION_COOKIE = "gx_admin";
export const sessionMaxAge = 60 * 60 * 12; // 12 hours

const enc = new TextEncoder();

function secret(): string {
  return process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "";
}

async function hmac(message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const isAdminConfigured = () => Boolean(process.env.ADMIN_PASSWORD);

/** Compares digests so the comparison time does not depend on the password length. */
export async function checkPassword(candidate: string): Promise<boolean> {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return safeEqual(await sha256Hex(candidate), await sha256Hex(expected));
}

export async function createSessionToken(): Promise<string> {
  const expires = Math.floor(Date.now() / 1000) + sessionMaxAge;
  return `${expires}.${await hmac(`admin.${expires}`)}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token || !secret()) return false;
  const [expires, signature] = token.split(".");
  if (!expires || !signature || !/^\d+$/.test(expires)) return false;
  if (Number(expires) < Math.floor(Date.now() / 1000)) return false;
  return safeEqual(signature, await hmac(`admin.${expires}`));
}
