import { getSupabaseAdmin, type PriceItem } from "./supabase";

export type NewOrderItemInput = {
  category: string;
  quantity: number;
};

export type CreateOrderInput = {
  name: string;
  phone: string;
  email?: string | null;
  items: NewOrderItemInput[];
  /** Photo URLs, in the order they were uploaded. Attached to items in order. */
  photoUrls?: string[];
  /**
   * Existing customer id for a returning customer. When set, no new
   * customer row is created and the order links to this customer.
   */
  customerId?: string;
};

export type CreateOrderResult =
  | { ok: true; orderId: string; totalNgN: number }
  | { ok: false; error: string };

import sharp from "sharp";

/**
 * Shrink a clothes photo before storage. Phone photos are often around
 * 10 MB, and the free storage tier is only 1 GB, so every photo is
 * resized to at most 1280 px on its longest side and saved as JPEG
 * quality 80, which looks the same for clothes photos at a fraction of
 * the size. EXIF orientation is honored so iPhone photos stay upright.
 * Returns the original bytes when compression fails or would not make
 * the file smaller, so a photo is never lost or enlarged by this step.
 */
const MAX_PHOTO_EDGE_PX = 1280;
const PHOTO_JPEG_QUALITY = 80;

type PreparedPhoto = {
  bytes: Uint8Array;
  contentType: string;
  fileName: string;
};

async function preparePhoto(
  fileName: string,
  bytes: Uint8Array,
  contentType: string,
  compress: boolean
): Promise<PreparedPhoto> {
  if (!compress) return { bytes, contentType, fileName };
  try {
    const compressed = await sharp(Buffer.from(bytes))
      .rotate()
      .resize(MAX_PHOTO_EDGE_PX, MAX_PHOTO_EDGE_PX, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: PHOTO_JPEG_QUALITY, mozjpeg: true })
      .toBuffer();
    if (compressed.length >= bytes.length) {
      return { bytes, contentType, fileName };
    }
    const base = fileName.replace(/\.[^.]*$/, "") || "photo";
    return {
      bytes: compressed,
      contentType: "image/jpeg",
      fileName: `${base}.jpg`,
    };
  } catch (err) {
    // Fail open: an unsupported format (or a corrupt file) still gets
    // stored as-is instead of losing the customer's photo.
    console.error("compressPhoto failed, storing original", err);
    return { bytes, contentType, fileName };
  }
}
/**
 * Shared order creation, used by the web form and the Telegram bot.
 * Prices are always taken from the price_list in Supabase, never from
 * the caller, so the total cannot be tampered with from the client.
 * Photos are attached to items in order: the first photo goes to the
 * first item, and so on. Extra photos attach to the last item.
 */
export async function createOrder(
  input: CreateOrderInput
): Promise<CreateOrderResult> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { ok: false, error: "Supabase is not configured on the server." };
  }
  const name = input.name.trim();
  const phone = input.phone.trim();
  if (!name || !phone) {
    return { ok: false, error: "Name and phone number are required." };
  }
  const cleanItems = input.items.filter(
    (i) => i.category.trim() && i.quantity > 0
  );
  if (cleanItems.length === 0) {
    return { ok: false, error: "Add at least one clothing category." };
  }

  const { data: prices, error: priceError } = await supabase
    .from("price_list")
    .select("*")
    .eq("active", true);
  if (priceError || !prices) {
    return { ok: false, error: "Could not load the price list." };
  }
  const priceByCategory = new Map<string, PriceItem>(
    (prices as PriceItem[]).map((p) => [p.category.toLowerCase(), p])
  );

  let total = 0;
  const pricedItems: {
    category: string;
    quantity: number;
    unit_price_ngn: number;
  }[] = [];
  for (const item of cleanItems) {
    const price = priceByCategory.get(item.category.trim().toLowerCase());
    if (!price) {
      return {
        ok: false,
        error: `No active price for category "${item.category}". Add it in Prices first.`,
      };
    }
    total += price.price_ngn * item.quantity;
    pricedItems.push({
      category: price.category,
      quantity: item.quantity,
      unit_price_ngn: price.price_ngn,
    });
  }

  const { data: customer, error: customerError } = input.customerId
    ? await supabase
        .from("customers")
        .select("id")
        .eq("id", input.customerId)
        .single()
    : await supabase
        .from("customers")
        .insert({
          name,
          phone,
          email: input.email?.trim() || null,
        })
        .select("id")
        .single();
  if (customerError || !customer) {
    console.error("createOrder customer error", customerError?.message);
    return {
      ok: false,
      error: input.customerId
        ? "That customer no longer exists. Add them as a new customer."
        : "Could not save the customer.",
    };
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      customer_id: customer.id,
      total_ngn: total,
      status: "Received",
    })
    .select("id")
    .single();
  if (orderError || !order) {
    console.error("createOrder order error", orderError?.message);
    return { ok: false, error: "Could not save the order." };
  }

  const photos = input.photoUrls ?? [];
  const rows = pricedItems.map((item, index) => ({
    order_id: order.id,
    category: item.category,
    quantity: item.quantity,
    unit_price_ngn: item.unit_price_ngn,
    // One photo per item where possible, extra photos on the last item.
    photo_url:
      photos[index] ?? (index === pricedItems.length - 1 ? photos[photos.length - 1] ?? null : null),
  }));
  // Any remaining photos beyond the item count are stored as extra rows
  // on the last category so no photo is lost.
  const extraPhotos = photos.slice(pricedItems.length);
  for (const url of extraPhotos) {
    rows.push({
      order_id: order.id,
      category: pricedItems[pricedItems.length - 1].category,
      quantity: 0,
      unit_price_ngn: 0,
      photo_url: url,
    });
  }

  const { error: itemsError } = await supabase
    .from("order_items")
    .insert(rows);
  if (itemsError) {
    console.error("createOrder items error", itemsError.message);
    return { ok: false, error: "Order saved, but the clothing items failed to save." };
  }

  return { ok: true, orderId: order.id, totalNgN: total };
}

/**
 * Upload a file to the clothes-photos bucket and return its public URL.
 * Returns null on failure. Clothes photos are compressed first (see
 * preparePhoto); pass { compress: false } for files that must stay
 * byte-for-byte, such as the QR code PNGs.
 */
export async function uploadPhoto(
  fileName: string,
  bytes: Uint8Array,
  contentType: string,
  opts?: { compress?: boolean }
): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const prepared = await preparePhoto(
    fileName,
    bytes,
    contentType,
    opts?.compress ?? true
  );
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${prepared.fileName}`;
  const { error } = await supabase.storage
    .from("clothes-photos")
    .upload(path, prepared.bytes, { contentType: prepared.contentType, upsert: false });
  if (error) {
    console.error("uploadPhoto error", error.message);
    return null;
  }
  const { data } = supabase.storage.from("clothes-photos").getPublicUrl(path);
  return data.publicUrl;
}
