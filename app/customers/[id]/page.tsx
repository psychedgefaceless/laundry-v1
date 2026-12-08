import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getCustomerById,
  getCustomerStats,
  isSupabaseConfigured,
  listOrders,
} from "@/lib/supabase";
import { formatNGN, shortCustomerId } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function CustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isSupabaseConfigured()) {
    return (
      <div className="rounded border border-amber-300 bg-amber-50 p-4 text-sm">
        <p className="font-semibold">Supabase is not connected yet.</p>
      </div>
    );
  }
  const customer = await getCustomerById(id);
  if (!customer) notFound();
  const stat = await getCustomerStats(id);
  const orders = (await listOrders()).filter((o) => o.customer_id === id);

  return (
    <div>
      <Link href="/customers" className="text-sm text-zinc-600 underline">
        Back to customers
      </Link>
      <h1 className="mt-3 text-2xl font-bold">{customer.name}</h1>
      <div className="mt-4 rounded border border-zinc-200 bg-white p-4">
        <p className="text-sm text-zinc-600">{customer.phone}</p>
        {customer.email && (
          <p className="text-sm text-zinc-600">{customer.email}</p>
        )}
        <p className="mt-1 text-sm">
          Customer ID:{" "}
          <span className="font-semibold">{shortCustomerId(customer.id)}</span>
        </p>
        <p className="mt-2 text-sm">
          {stat.orders} order{stat.orders === 1 ? "" : "s"},{" "}
          {stat.pieces} piece{stat.pieces === 1 ? "" : "s"}
        </p>
        <p className="mt-1 text-xl font-bold">
          Total spent: {formatNGN(stat.totalSpentNgN)}
        </p>
        <p className="text-xs text-zinc-500">
          {stat.lastOrderAt
            ? `Last order: ${new Date(stat.lastOrderAt).toLocaleString()}`
            : "No orders yet"}
        </p>
      </div>

      <h2 className="mt-6 text-lg font-semibold">Order history</h2>
      {orders.length === 0 && (
        <p className="mt-2 text-sm text-zinc-600">
          No orders for this customer yet.
        </p>
      )}
      <ul className="mt-2 space-y-3">
        {orders.map((order) => (
          <li
            key={order.id}
            className="rounded border border-zinc-200 bg-white p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm">
                  {order.piece_count} piece{order.piece_count === 1 ? "" : "s"},{" "}
                  {formatNGN(order.total_ngn)}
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
