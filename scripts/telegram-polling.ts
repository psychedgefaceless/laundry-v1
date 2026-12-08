/**
 * Local dev Telegram bot, polling mode.
 * Run: npm run bot:dev
 * Uses the same bot code as the webhook route (lib/telegram.ts).
 * For production, use the webhook at /api/telegram instead.
 */
import { createBot } from "../lib/telegram";

const bot = createBot();
if (!bot) {
  console.error("TELEGRAM_BOT_TOKEN is not set. Add it to .env.local first.");
  process.exit(1);
}

bot.launch();
console.log("Telegram bot is running in polling mode. Press Ctrl+C to stop.");

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
