export function formatNGN(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`;
}

/** Short customer ID shown to customers: the first 8 characters of the UUID. */
export function shortCustomerId(id: string): string {
  return id.slice(0, 8);
}

export function publicOrderUrl(orderId: string): string {
  const base =
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/order/${orderId}`;
}
