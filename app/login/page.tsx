import { redirect } from "next/navigation";
import { isLoggedIn, isLoginConfigured } from "@/lib/auth";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await isLoggedIn()) redirect("/");
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-bold">Log in</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Enter the shop password to open the dashboard.
      </p>
      {!isLoginConfigured() && (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          Login is not set up yet. Ask the owner to set the shop password.
        </p>
      )}
      <LoginForm />
    </div>
  );
}
