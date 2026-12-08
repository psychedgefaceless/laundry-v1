import { notFound } from "next/navigation";
import { getOrderById, isSupabaseConfigured } from "@/lib/supabase";
import { formatNGN, publicOrderUrl, shortCustomerId } from "@/lib/format";
import { qrDataUrl } from "@/lib/qr";

export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isSupabaseConfigured()) {
    return (
      <div className="rounded border border-amber-300 bg-amber-50 p-4 text-sm">
        <p className="font-semibold">Supabase is not connected yet.</p>
        <p className="mt-1">
          This customer page needs the database. See README.md for setup.
        </p>
      </div>
    );
  }
  const order = await getOrderById(id);
  if (!order) notFound();

  const url = publicOrderUrl(order.id);
  const qr = await qrDataUrl(url);
  const photos = order.items
    .map((i) => i.photo_url)
    .filter((u): u is string => Boolean(u));

  return (
    <div>
      <h1 className="mt-3 text-2xl font-bold">Your laundry order</h1>
      <div className="mt-4 rounded border border-zinc-200 bg-white p-4">
        <p className="font-semibold">{order.customer?.name ?? "Customer"}</p>
        <p className="text-sm text-zinc-600">{order.customer?.phone ?? ""}</p>
        <p className="text-sm text-zinc-600">
          Customer ID:{" "}
          <span className="font-semibold">
            {shortCustomerId(order.customer_id)}
          </span>
        </p>
        {order.customer?.email && (
          <p className="text-sm text-zinc-600">{order.customer.email}</p>
        )}
        <p className="mt-2 text-sm">
          Status: <span className="font-semibold">{order.status}</span>
        </p>
        <p className="text-sm">
          Pieces: <span className="font-semibold">{order.piece_count}</span>
        </p>
        <p className="mt-1 text-xl font-bold">
          Total: {formatNGN(order.total_ngn)}
        </p>
      </div>

      <h2 className="mt-6 text-lg font-semibold">Your clothes</h2>
      {order.items.length === 0 && (
        <p className="mt-2 text-sm text-zinc-600">No clothing items listed.</p>
      )}
      <ul className="mt-2 space-y-3">
        {order.items.map((item) => (
          <li key={item.id} className="rounded border border-zinc-200 bg-white p-3">
            <p className="font-medium">
              {item.category}
              {item.quantity > 0 ? ` x${item.quantity}` : ""}
            </p>
            <p className="text-sm text-zinc-600">
              {item.quantity > 0
                ? `${formatNGN(item.unit_price_ngn)} each, ${formatNGN(item.unit_price_ngn * item.quantity)}`
                : "Photo only"}
            </p>
            {item.photo_url && (
              // Plain img tag, so Supabase Storage URLs work without extra config.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.photo_url}
                alt={item.category}
                className="mt-2 max-h-64 w-full rounded object-cover"
              />
            )}
          </li>
        ))}
      </ul>

      <div className="mt-6 rounded border border-zinc-200 bg-white p-4 text-center">
        <p className="font-semibold">Scan to open this page again</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="QR code for this order" className="mx-auto mt-2 h-48 w-48" />
        <p className="mt-2 break-all text-xs text-zinc-500">{url}</p>
        <a
          href={qr}
          download={`laundry-order-${order.id}.png`}
          className="mt-3 inline-block rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
        >
          Download QR code
        </a>
      </div>

      <div className="mt-4 rounded border border-zinc-200 bg-white p-4">
        <p className="font-semibold">Payment coming soon</p>
        <p className="mt-1 text-sm text-zinc-600">
          Payment is not switched on yet. Pay at the shop for now. A payment
          link will be added here later.
        </p>
        {/* PAYMENT HOOK (later): render the Paystack payment button here,
            using the order total and the order id as the reference. */}
      </div>

      {photos.length === 0 && (
        <p className="mt-4 text-sm text-zinc-500">
          No photos were attached to this order.
        </p>
      )}
    </div>
  );
}
