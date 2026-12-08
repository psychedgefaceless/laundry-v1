import { NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  createSessionValue,
  isLoginConfigured,
  verifyPassword,
} from "@/lib/auth";
import {
  checkLoginAllowed,
  clearLoginAttempts,
  getClientIp,
  recordFailedLogin,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isLoginConfigured()) {
    return NextResponse.json(
      { error: "Login is not set up yet. Ask the owner to set the shop password." },
      { status: 503 }
    );
  }
  const ip = getClientIp(req);
  const allowed = await checkLoginAllowed(ip);
  if (!allowed.allowed) {
    const minutes = Math.ceil(allowed.retryAfterSeconds / 60);
    return NextResponse.json(
      {
        error: `Too many wrong tries. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
        retryAfterSeconds: allowed.retryAfterSeconds,
      },
      { status: 429 }
    );
  }
  const body = await req.json().catch(() => null);
  const password = String(body?.password ?? "");
  if (!password || !verifyPassword(password)) {
    await recordFailedLogin(ip);
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }
  await clearLoginAttempts(ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createSessionValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return res;
}
