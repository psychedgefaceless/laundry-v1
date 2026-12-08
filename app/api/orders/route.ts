import { NextResponse } from "next/server";
import { createOrder, uploadPhoto } from "@/lib/orders";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured. See README.md." },
      { status: 503 }
    );
  }
  const form = await req.formData();
  const name = String(form.get("name") ?? "");
  const phone = String(form.get("phone") ?? "");
  const email = String(form.get("email") ?? "") || null;
  let items: { category: string; quantity: number }[] = [];
  try {
    items = JSON.parse(String(form.get("items") ?? "[]"));
  } catch {
    return NextResponse.json({ error: "Clothing items are not valid." }, { status: 400 });
  }

  const photoUrls: string[] = [];
  const photos = form.getAll("photos").filter((f): f is File => f instanceof File);
  for (const photo of photos) {
    if (photo.size === 0) continue;
    const bytes = new Uint8Array(await photo.arrayBuffer());
    const url = await uploadPhoto(photo.name || "photo.jpg", bytes, photo.type || "image/jpeg");
    if (url) photoUrls.push(url);
  }

  const result = await createOrder({ name, phone, email, items, photoUrls });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ orderId: result.orderId, totalNgN: result.totalNgN });
}
