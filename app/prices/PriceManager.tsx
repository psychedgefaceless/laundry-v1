"use client";

import { useEffect, useState } from "react";
import { formatNGN } from "@/lib/format";

type Price = {
  id: string;
  category: string;
  price_ngn: number;
  active: boolean;
};

export default function PriceManager() {
  const [prices, setPrices] = useState<Price[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/prices");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not load prices.");
      setPrices(data.prices ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load prices.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function saveNew(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, price_ngn: Number(price) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save price.");
      setCategory("");
      setPrice("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save price.");
    } finally {
      setSaving(false);
    }
  }

  async function updatePrice(id: string, price_ngn: number) {
    setError("");
    const res = await fetch("/api/prices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, price_ngn }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not update price.");
      return;
    }
    await load();
  }

  if (loading) return <p className="mt-4 text-sm">Loading prices...</p>;
  if (error && prices.length === 0) {
    return (
      <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-4 text-sm">
        {error} Connect Supabase first, then reload this page.
      </p>
    );
  }

  return (
    <div>
      {error && (
        <p className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm">{error}</p>
      )}
      <ul className="mt-4 space-y-2">
        {prices.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between gap-3 rounded border border-zinc-200 bg-white p-3"
          >
            <span className="font-medium">{p.category}</span>
            <label className="flex items-center gap-2 text-sm">
              ₦
              <input
                type="number"
                min={0}
                defaultValue={p.price_ngn}
                onBlur={(e) => {
                  const next = Number(e.target.value);
                  if (next !== p.price_ngn && next >= 0) updatePrice(p.id, next);
                }}
                className="w-28 rounded border border-zinc-300 px-2 py-1"
              />
              <span className="text-zinc-500">{formatNGN(p.price_ngn)}</span>
            </label>
          </li>
        ))}
      </ul>
      {prices.length === 0 && (
        <p className="mt-4 text-sm text-zinc-600">No prices yet.</p>
      )}

      <form onSubmit={saveNew} className="mt-6 rounded border border-zinc-200 bg-white p-4">
        <h2 className="font-semibold">Add a category</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Category
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Suit"
              required
              className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Price in naira
            <input
              type="number"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="e.g. 1200"
              required
              className="mt-1 w-full rounded border border-zinc-300 px-3 py-2"
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="mt-3 rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {saving ? "Saving..." : "Add price"}
        </button>
      </form>
      <p className="mt-3 text-xs text-zinc-500">
        Change a price above and click outside the box to save it. The
        Telegram bot and the new customer form use these prices.
      </p>
    </div>
  );
}
