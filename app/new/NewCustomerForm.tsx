"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatNGN } from "@/lib/format";

type Price = {
  id: string;
  category: string;
  price_ngn: number;
  active: boolean;
};

export default function NewCustomerForm() {
  const router = useRouter();
  const [prices, setPrices] = useState<Price[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [files, setFiles] = useState<FileList | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/prices")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not load prices.");
        setPrices(data.prices ?? []);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Could not load prices.")
      )
      .finally(() => setLoading(false));
  }, []);

  const total = prices.reduce(
    (sum, p) => sum + p.price_ngn * (quantities[p.category] ?? 0),
    0
  );
  const pieceCount = Object.values(quantities).reduce((a, b) => a + b, 0);

  function setQty(category: string, value: string) {
    const n = Math.max(0, Number(value) || 0);
    setQuantities((prev) => ({ ...prev, [category]: n }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const items = prices
      .filter((p) => (quantities[p.category] ?? 0) > 0)
      .map((p) => ({ category: p.category, quantity: quantities[p.category] }));
    if (items.length === 0) {
      setError("Add at least one clothing category.");
      return;
    }
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("name", name);
      form.append("phone", phone);
      form.append("email", email);
      form.append("items", JSON.stringify(items));
      if (files) {
        for (const file of Array.from(files)) form.append("photos", file);
      }
      const res = await fetch("/api/orders", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save the order.");
      router.push(`/order/${data.orderId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the order.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <p className="mt-4 text-sm">Loading prices...</p>;

  return (
    <form onSubmit={submit} className="mt-4 space-y-5">
      {error && (
        <p className="rounded border border-red-300 bg-red-50 p-3 text-sm">{error}</p>
      )}
      <div className="rounded border border-zinc-200 bg-white p-4 space-y-3">
        <h2 className="font-semibold">Customer</h2>
        <label className="block text-sm">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Phone number
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Email (optional)
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
          />
        </label>
      </div>

      <div className="rounded border border-zinc-200 bg-white p-4">
        <h2 className="font-semibold">Clothes</h2>
        <p className="mt-1 text-sm text-zinc-600">
          Enter how many pieces of each category. Prices come from the Prices page.
        </p>
        <div className="mt-3 space-y-2">
          {prices.map((p) => (
            <label key={p.id} className="flex items-center justify-between gap-3 text-sm">
              <span>
                {p.category} <span className="text-zinc-500">{formatNGN(p.price_ngn)} each</span>
              </span>
              <input
                type="number"
                min={0}
                value={quantities[p.category] ?? 0}
                onChange={(e) => setQty(p.category, e.target.value)}
                className="w-20 rounded border border-zinc-300 px-2 py-1 text-right"
              />
            </label>
          ))}
          {prices.length === 0 && (
            <p className="text-sm text-zinc-600">
              No prices yet. Add them in the Prices page first.
            </p>
          )}
        </div>
        <label className="mt-4 block text-sm">
          Photos of the clothes
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => setFiles(e.target.files)}
            className="mt-1 w-full text-sm"
          />
        </label>
        {files && files.length > 0 && (
          <p className="mt-1 text-sm text-zinc-600">{files.length} photo(s) selected.</p>
        )}
      </div>

      <div className="rounded border border-zinc-200 bg-white p-4">
        <p className="text-sm">Pieces: <span className="font-semibold">{pieceCount}</span></p>
        <p className="text-xl font-bold">Total: {formatNGN(total)}</p>
        <button
          type="submit"
          disabled={submitting}
          className="mt-3 w-full rounded bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {submitting ? "Saving..." : "Save order and show QR code"}
        </button>
      </div>
    </form>
  );
}
