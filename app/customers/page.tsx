import Link from "next/link";
import {
  getCustomerStats,
  isSupabaseConfigured,
  listCustomers,
} from "@/lib/supabase";
import { formatNGN, shortCustomerId } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const configured = isSupabaseConfigured();
  const customers = configured ? await listCustomers() : [];
  const stats = await Promise.all(
    customers.map((c) => getCustomerStats(c.id))
  );

  return (
    <div>
      <h1 className="text-2xl font-bold">Customers</h1>
      <p className="mt-1 text-sm text-zinc-600">
        How much each customer has brought in, so regulars can be spotted
        for a discount. New orders for a returning customer come from the
        Telegram bot with /returningcustomer.
      </p>

      {!configured && (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-4 text-sm">
          Supabase is not connected yet.
        </p>
      )}

      {configured && customers.length === 0 && (
        <p className="mt-6 rounded border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
          No customers yet. Add the first one from the New customer page, or
          from Telegram with /newcustomer.
        </p>
      )}

      <ul className="mt-4 space-y-3">
        {customers.map((customer, i) => {
          const stat = stats[i];
          return (
            <li
              key={customer.id}
              className="rounded border border-zinc-200 bg-white p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{customer.name}</p>
                  <p className="text-sm text-zinc-600">{customer.phone}</p>
                  <p className="text-xs text-zinc-500">
                    Customer ID: {shortCustomerId(customer.id)}
                  </p>
                  <p className="mt-1 text-sm">
                    {stat.orders} order{stat.orders === 1 ? "" : "s"},{" "}
                    {stat.pieces} piece{stat.pieces === 1 ? "" : "s"},{" "}
                    {formatNGN(stat.totalSpentNgN)} spent
                  </p>
                  <p className="text-xs text-zinc-500">
                    {stat.lastOrderAt
                      ? `Last order: ${new Date(stat.lastOrderAt).toLocaleString()}`
                      : "No orders yet"}
                  </p>
                </div>
                <Link
                  href={`/customers/${customer.id}`}
                  className="shrink-0 rounded border border-zinc-300 px-3 py-1.5 text-sm"
                >
                  View
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
