import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type PriceItem = {
  id: string;
  category: string;
  price_ngn: number;
  active: boolean;
};

export type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  created_at: string;
};

export type OrderItem = {
  id: string;
  order_id: string;
  category: string;
  quantity: number;
  unit_price_ngn: number;
  photo_url: string | null;
};

export type OrderRow = {
  id: string;
  customer_id: string;
  total_ngn: number;
  status: string;
  created_at: string;
};

export type OrderWithCustomer = OrderRow & {
  customer: Customer | null;
  items: OrderItem[];
  piece_count: number;
};

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

/**
 * Server-side client. Uses the service role key so the dashboard and the
 * Telegram bot can insert orders. Never expose this key to the browser.
 * Returns null when env vars are missing, so pages render a setup notice
 * instead of crashing in dev.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Public client, only used for reading public data if ever needed. */
export function getSupabaseAnon(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

export async function listPrices(): Promise<PriceItem[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("price_list")
    .select("*")
    .eq("active", true)
    .order("category", { ascending: true });
  if (error) {
    console.error("listPrices error", error.message);
    return [];
  }
  return (data ?? []) as PriceItem[];
}

export async function listAllPrices(): Promise<PriceItem[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("price_list")
    .select("*")
    .order("category", { ascending: true });
  if (error) {
    console.error("listAllPrices error", error.message);
    return [];
  }
  return (data ?? []) as PriceItem[];
}

export async function listOrders(): Promise<OrderWithCustomer[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data: orders, error } = await supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error || !orders) {
    if (error) console.error("listOrders error", error.message);
    return [];
  }
  const customerIds = [...new Set(orders.map((o) => o.customer_id))];
  const orderIds = orders.map((o) => o.id);
  const [{ data: customers }, { data: items }] = await Promise.all([
    supabase.from("customers").select("*").in("id", customerIds),
    supabase.from("order_items").select("*").in("order_id", orderIds),
  ]);
  const customerById = new Map(
    ((customers ?? []) as Customer[]).map((c) => [c.id, c])
  );
  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const item of (items ?? []) as OrderItem[]) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.order_id, list);
  }
  return (orders as OrderRow[]).map((o) => {
    const orderItems = itemsByOrder.get(o.id) ?? [];
    return {
      ...o,
      customer: customerById.get(o.customer_id) ?? null,
      items: orderItems,
      piece_count: orderItems.reduce((sum, i) => sum + i.quantity, 0),
    };
  });
}

export async function getOrderById(
  id: string
): Promise<OrderWithCustomer | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data: order, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !order) {
    if (error) console.error("getOrderById error", error.message);
    return null;
  }
  const [{ data: customer }, { data: items }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", order.customer_id).single(),
    supabase
      .from("order_items")
      .select("*")
      .eq("order_id", id)
      .order("created_at", { ascending: true }),
  ]);
  const orderItems = (items ?? []) as OrderItem[];
  return {
    ...(order as OrderRow),
    customer: (customer ?? null) as Customer | null,
    items: orderItems,
    piece_count: orderItems.reduce((sum, i) => sum + i.quantity, 0),
  };
}
