import Link from "next/link";
import { isSupabaseConfigured, listOrders } from "@/lib/supabase";
import { formatNGN } from "@/lib/format";

export const dynamic = "force-dynamic";

function SetupNotice() {
  return (
    <div className="rounded border border-amber-300 bg-amber-50 p-4 text-sm">
      <p className="font-semibold">Supabase is not connected yet.</p>
      <p className="mt-1">
        Copy .env.example to .env.local, add the Supabase URL and keys, run
        supabase/schema.sql in the Supabase SQL Editor, then restart the
        server. See README.md for the steps.
      </p>
    </div>
  );
}

export default async function Home() {
  const configured = isSupabaseConfigured();
  const orders = configured ? await listOrders() : [];

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Orders</h1>
        <Link
          href="/new"
          className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
        >
          New customer
        </Link>
      </div>

      {!configured && (
        <div className="mt-4">
          <SetupNotice />
        </div>
      )}

      {configured && orders.length === 0 && (
        <p className="mt-6 rounded border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
          No orders yet. Add the first customer from the New customer page,
          or from Telegram with /newcustomer.
        </p>
      )}

      <ul className="mt-4 space-y-3">
        {orders.map((order) => (
          <li key={order.id} className="rounded border border-zinc-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{order.customer?.name ?? "Unknown customer"}</p>
                <p className="text-sm text-zinc-600">{order.customer?.phone ?? ""}</p>
                <p className="mt-1 text-sm">
                  {order.piece_count} pieces, {formatNGN(order.total_ngn)}
                </p>
                <p className="text-xs text-zinc-500">
                  {new Date(order.created_at).toLocaleString()} , {order.status}
                </p>
              </div>
              <Link
                href={`/order/${order.id}`}
                className="shrink-0 rounded border border-zinc-300 px-3 py-1.5 text-sm"
              >
                View
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
