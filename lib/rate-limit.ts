import { getSupabaseAdmin } from "./supabase";

/**
 * Login rate limiting, stored in Supabase so it holds across Vercel
 * serverless instances (an in-memory map would reset per instance).
 *
 * Table public.login_attempts (ip text primary key, attempts integer,
 * first_attempt_at timestamptz, locked_until timestamptz), created by
 * supabase/schema.sql. Only the service role touches it.
 *
 * Rule: 5 wrong passwords, then the IP is locked out for 15 minutes.
 * A successful login clears the record.
 */

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;

export type LoginAllowed =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export async function checkLoginAllowed(ip: string): Promise<LoginAllowed> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { allowed: true };
  const { data, error } = await supabase
    .from("login_attempts")
    .select("attempts, locked_until")
    .eq("ip", ip)
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("checkLoginAllowed error", error.message);
    return { allowed: true };
  }
  if (data.locked_until) {
    const lockedUntil = new Date(data.locked_until).getTime();
    const remainingMs = lockedUntil - Date.now();
    if (remainingMs > 0) {
      return { allowed: false, retryAfterSeconds: Math.ceil(remainingMs / 1000) };
    }
  }
  return { allowed: true };
}

export async function recordFailedLogin(ip: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { data } = await supabase
    .from("login_attempts")
    .select("attempts, locked_until")
    .eq("ip", ip)
    .maybeSingle();
  const now = new Date();
  if (data) {
    const lockedUntil = data.locked_until ? new Date(data.locked_until) : null;
    if (lockedUntil && lockedUntil.getTime() > now.getTime()) {
      return; // Already locked, leave the lock as it is.
    }
    const expiredLock = lockedUntil !== null;
    const attempts = expiredLock ? 1 : (data.attempts ?? 0) + 1;
    const nextLockedUntil =
      attempts >= MAX_LOGIN_ATTEMPTS
        ? new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
        : null;
    const { error } = await supabase
      .from("login_attempts")
      .update({
        attempts,
        first_attempt_at: expiredLock ? now.toISOString() : undefined,
        locked_until: nextLockedUntil,
      })
      .eq("ip", ip);
    if (error) console.error("recordFailedLogin error", error.message);
    return;
  }
  const { error } = await supabase.from("login_attempts").insert({
    ip,
    attempts: 1,
    first_attempt_at: now.toISOString(),
    locked_until: null,
  });
  if (error) console.error("recordFailedLogin error", error.message);
}

export async function clearLoginAttempts(ip: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("login_attempts").delete().eq("ip", ip);
  if (error) console.error("clearLoginAttempts error", error.message);
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}
