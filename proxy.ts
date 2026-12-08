import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Guards the dashboard. Runs on the edge runtime, so session verification
 * is done here with WebCrypto instead of importing lib/auth (node:crypto).
 * Same cookie format as lib/auth: "<expiry>.<hmac-hex>", HMAC-SHA256 over
 * "laundry-admin:<expiry>" with ADMIN_SESSION_SECRET.
 *
 * Protected: the dashboard, the new-customer form, the prices page, and
 * the orders/prices APIs. Public on purpose: /login, the customer page
 * (/order/[id], opened from the QR code), and the Telegram webhook.
 */

const SESSION_COOKIE = "laundry_admin";

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    const byte = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) return null;
    bytes[i] = byte;
  }
  return bytes;
}

async function verifySession(value: string | undefined): Promise<boolean> {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || !value) return false;
  const [expiryText, signatureHex] = value.split(".");
  const expiry = Number(expiryText);
  if (!expiryText || !signatureHex || Number.isNaN(expiry)) return false;
  if (expiry < Math.floor(Date.now() / 1000)) return false;
  const signature = hexToBytes(signatureHex);
  if (!signature) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    signature.buffer as ArrayBuffer,
    encoder.encode(`laundry-admin:${expiry}`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // The customer page is public and must not look like the dashboard:
  // flag it so the layout hides the admin header and footer.
  if (pathname.startsWith("/order/")) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-customer-page", "1");
    return NextResponse.next({
      request: { headers: requestHeaders },
    });
  }

  const loggedIn = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!loggedIn) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Log in first." }, { status: 401 });
    }
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/new",
    "/prices",
    "/customers/:path*",
    "/order/:path*",
    "/api/orders/:path*",
    "/api/prices/:path*",
  ],
};
