import { NextResponse } from "next/server";
import { checkPassword, createSessionToken, isAdminConfigured, SESSION_COOKIE, sessionMaxAge } from "@/lib/auth";
import { errorMessage, fail } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    if (!isAdminConfigured()) return fail(500, "ADMIN_PASSWORD is not set on the server");
    const body = (await req.json().catch(() => ({}))) as { password?: string };
    // Small fixed delay slows down password guessing.
    await new Promise((r) => setTimeout(r, 400));
    if (!body.password || !(await checkPassword(body.password))) return fail(401, "Wrong password");
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, await createSessionToken(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: sessionMaxAge,
    });
    return res;
  } catch (e) {
    return fail(500, errorMessage(e));
  }
}
