import { NextResponse } from "next/server";
import { getSupabaseAdmin, listAllPrices } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured. See README.md." },
      { status: 503 }
    );
  }
  const prices = await listAllPrices();
  return NextResponse.json({ prices });
}

export async function POST(req: Request) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }
  const body = await req.json().catch(() => null);
  const category = String(body?.category ?? "").trim();
  const price_ngn = Number(body?.price_ngn);
  if (!category || Number.isNaN(price_ngn) || price_ngn < 0) {
    return NextResponse.json(
      { error: "Category and a valid price in naira are required." },
      { status: 400 }
    );
  }
  const { data, error } = await supabase
    .from("price_list")
    .upsert({ category, price_ngn, active: true }, { onConflict: "category" })
    .select()
    .single();
  if (error) {
    console.error("POST /api/prices error", error.message);
    return NextResponse.json({ error: "Could not save the price." }, { status: 500 });
  }
  return NextResponse.json({ price: data });
}

export async function PATCH(req: Request) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }
  const body = await req.json().catch(() => null);
  const id = String(body?.id ?? "");
  const price_ngn = Number(body?.price_ngn);
  const active = body?.active;
  if (!id || Number.isNaN(price_ngn) || price_ngn < 0) {
    return NextResponse.json({ error: "A valid id and price are required." }, { status: 400 });
  }
  const update: { price_ngn: number; active?: boolean } = { price_ngn };
  if (typeof active === "boolean") update.active = active;
  const { data, error } = await supabase
    .from("price_list")
    .update(update)
    .eq("id", id)
    .select()
    .single();
  if (error) {
    console.error("PATCH /api/prices error", error.message);
    return NextResponse.json({ error: "Could not update the price." }, { status: 500 });
  }
  return NextResponse.json({ price: data });
}
