import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE, isLoggedIn } from "@/lib/auth";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Laundry V1",
  description: "Simple laundry orders: customers, clothes, photos and totals.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const loggedIn = await isLoggedIn();
  // The customer page (opened from the QR code) must not show the admin
  // navigation or the internal footer note. The proxy flags it with a
  // request header; every other page keeps the normal header.
  const headerList = await headers();
  const isCustomerPage = headerList.get("x-customer-page") === "1";

  async function logout() {
    "use server";
    const store = await cookies();
    store.delete(SESSION_COOKIE);
    redirect("/login");
  }

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900">
        {!isCustomerPage && (
          <header className="bg-white border-b border-zinc-200">
            <div className="mx-auto max-w-4xl px-4 py-3 flex items-center justify-between gap-3">
              <Link href="/" className="text-lg font-bold">
                Laundry V1
              </Link>
              <nav className="flex items-center gap-1 text-sm">
                <Link href="/" className="px-3 py-2 rounded hover:bg-zinc-100">
                  Orders
                </Link>
                <Link
                  href="/customers"
                  className="px-3 py-2 rounded hover:bg-zinc-100"
                >
                  Customers
                </Link>
                <Link href="/new" className="px-3 py-2 rounded hover:bg-zinc-100">
                  New customer
                </Link>
                <Link href="/prices" className="px-3 py-2 rounded hover:bg-zinc-100">
                  Prices
                </Link>
                {loggedIn && (
                  <form action={logout}>
                    <button
                      type="submit"
                      className="px-3 py-2 rounded text-zinc-500 hover:bg-zinc-100"
                    >
                      Log out
                    </button>
                  </form>
                )}
              </nav>
            </div>
          </header>
        )}
        <main className="flex-1 mx-auto w-full max-w-4xl px-4 py-6">
          {children}
        </main>
        {!isCustomerPage && (
          <footer className="mx-auto w-full max-w-4xl px-4 py-4 text-xs text-zinc-500">
            Simple v1. Prices shown are placeholders until the owner sets real prices.
          </footer>
        )}
      </body>
    </html>
  );
}
