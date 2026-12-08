export function formatNGN(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`;
}

export function publicOrderUrl(orderId: string): string {
  const base =
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/order/${orderId}`;
}
