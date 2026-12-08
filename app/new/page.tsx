import NewCustomerForm from "./NewCustomerForm";

export const dynamic = "force-dynamic";

export default function NewPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold">New customer</h1>
      <p className="mt-1 text-sm text-zinc-600">
        This is the web fallback for Telegram. The Telegram bot asks the same
        questions with /newcustomer.
      </p>
      <NewCustomerForm />
    </div>
  );
}
