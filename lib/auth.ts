import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Single shop-password login for the dashboard.
 *
 * The shop password itself is never stored. Vercel and .env.local hold
 * only ADMIN_PASSWORD_HASH, the SHA-256 hex of the password. A successful
 * login sets a signed session cookie: "<expiry>.<hmac>", where the HMAC
 * is over "laundry-admin:<expiry>" with ADMIN_SESSION_SECRET. The cookie
 * is stateless, so it works across Vercel serverless instances, and it
 * expires after 7 days. proxy.ts verifies the same format with WebCrypto
 * because the edge runtime has no node:crypto.
 */

export const SESSION_COOKIE = "laundry_admin";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function getPasswordHash(): string | null {
  return process.env.ADMIN_PASSWORD_HASH ?? null;
}

function getSessionSecret(): string | null {
  return process.env.ADMIN_SESSION_SECRET ?? null;
}

export function isLoginConfigured(): boolean {
  return Boolean(getPasswordHash() && getSessionSecret());
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function verifyPassword(password: string): boolean {
  const expected = getPasswordHash();
  if (!expected) return false;
  const actual = sha256Hex(password);
  const a = Buffer.from(actual, "utf8");
  const b = Buffer.from(expected.toLowerCase(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function signSession(expiry: number): string {
  const secret = getSessionSecret();
  if (!secret) throw new Error("ADMIN_SESSION_SECRET is not set.");
  const message = `laundry-admin:${expiry}`;
  const signature = createHmac("sha256", secret).update(message, "utf8").digest("hex");
  return `${expiry}.${signature}`;
}

export function createSessionValue(): string {
  const expiry = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  return signSession(expiry);
}

export function verifySessionValue(value: string | null | undefined): boolean {
  if (!value) return false;
  const secret = getSessionSecret();
  if (!secret) return false;
  const [expiryText, signature] = value.split(".");
  const expiry = Number(expiryText);
  if (!expiryText || !signature || Number.isNaN(expiry)) return false;
  if (expiry < Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac("sha256", secret)
    .update(`laundry-admin:${expiry}`, "utf8")
    .digest("hex");
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function isLoggedIn(): Promise<boolean> {
  const store = await cookies();
  return verifySessionValue(store.get(SESSION_COOKIE)?.value);
}
