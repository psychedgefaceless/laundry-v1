import PriceManager from "./PriceManager";

export const dynamic = "force-dynamic";

export default function PricesPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold">Prices</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Set the price per piece for each clothing category. The total is
        calculated from these prices. The starting prices are placeholders,
        change them to the shop real prices.
      </p>
      <PriceManager />
    </div>
  );
}
