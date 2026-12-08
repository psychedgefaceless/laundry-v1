import { NextResponse } from "next/server";
import { getBot } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/** Health check: GET /api/telegram returns whether the bot is configured. */
export async function GET() {
  const bot = getBot();
  return NextResponse.json({
    ok: true,
    botConfigured: Boolean(bot),
    hint: bot
      ? "Bot is configured. Set the webhook to this URL in Telegram."
      : "TELEGRAM_BOT_TOKEN is not set. The dashboard still works without it.",
  });
}

/** Telegram webhook. Telegram POSTs updates here. */
export async function POST(req: Request) {
  const bot = getBot();
  if (!bot) {
    console.warn("Telegram webhook called but TELEGRAM_BOT_TOKEN is not set.");
    return NextResponse.json({ ok: true, botConfigured: false });
  }
  try {
    const update = await req.json();
    await bot.handleUpdate(update);
  } catch (err) {
    console.error("Telegram webhook error", err);
  }
  // Always return 200 so Telegram does not retry a failed update forever.
  return NextResponse.json({ ok: true });
}
