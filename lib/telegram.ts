import { Telegraf, type Context } from "telegraf";
import { message } from "telegraf/filters";
import { createOrder, uploadPhoto } from "./orders";
import { formatNGN, publicOrderUrl, shortCustomerId } from "./format";
import {
  findCustomerByShortId,
  findCustomersByName,
  getOrderById,
  getSupabaseAdmin,
  listCustomers,
  listPrices,
  type Customer,
  type PriceItem,
} from "./supabase";
import { qrPngBuffer } from "./qr";

/**
 * Telegram bot for the laundry admin, built with Telegraf.
 *
 * Flow: /newcustomer asks name, phone, email (or "skip"), photos,
 * then categories and quantities, then confirms and creates the order.
 * /returningcustomer asks for the customer name or customer ID first,
 * finds the existing customer, then collects photos and items the same
 * way and links the new order to that customer, so their history and
 * totals build up over time.
 * On completion it sends the invoice text, a QR code image, and the
 * public customer page link.
 *
 * Conversation state lives in memory (one Map per server instance).
 * That is fine for v1 with one admin, and it is noted in the README.
 * The bot does nothing when TELEGRAM_BOT_TOKEN is missing: getBot()
 * returns null and the webhook route just logs a warning.
 */

type Step =
  | "lookup"
  | "pick"
  | "name"
  | "phone"
  | "email"
  | "photos"
  | "items"
  | "confirm";

type BotState = {
  step: Step;
  mode: "new" | "returning";
  customerId: string | null;
  name: string;
  phone: string;
  email: string | null;
  photoUrls: string[];
  items: { category: string; quantity: number }[];
  matches: Customer[];
};

const states = new Map<string, BotState>();

/**
 * Conversation state survives Vercel instance switches: the in-memory
 * Map is only a cache, Supabase is the source of truth. Vercel runs
 * the webhook on whichever serverless instance is warm, so a flow
 * that lives only in memory randomly restarts from the beginning
 * (that is what happened to the Adegoke order on 2026-12-08: the
 * phone reply landed on a fresh instance with no state). A middleware
 * loads the state from the bot_states table before each update and
 * saves it back after, so a conversation continues no matter which
 * instance answers.
 */
async function loadStateFromDb(ctx: Context): Promise<void> {
  const key = chatKey(ctx);
  if (states.has(key)) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { data } = await supabase
    .from("bot_states")
    .select("state")
    .eq("chat_id", key)
    .single();
  if (data?.state) states.set(key, data.state as BotState);
}

async function persistState(ctx: Context): Promise<void> {
  const key = chatKey(ctx);
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const state = states.get(key);
  if (!state) {
    await supabase.from("bot_states").delete().eq("chat_id", key);
    return;
  }
  await supabase.from("bot_states").upsert({
    chat_id: key,
    state,
    updated_at: new Date().toISOString(),
  });
}

function chatKey(ctx: Context): string {
  return String(ctx.chat?.id ?? ctx.from?.id ?? "unknown");
}

function resetState(ctx: Context, mode: "new" | "returning"): BotState {
  const state: BotState = {
    step: mode === "returning" ? "lookup" : "name",
    mode,
    customerId: null,
    name: "",
    phone: "",
    email: null,
    photoUrls: [],
    items: [],
    matches: [],
  };
  states.set(chatKey(ctx), state);
  return state;
}

async function foundCustomerReply(
  ctx: Context,
  state: BotState,
  customer: Customer
): Promise<void> {
  state.customerId = customer.id;
  state.name = customer.name;
  state.phone = customer.phone;
  state.matches = [];
  state.step = "photos";
  await ctx.reply(
    `Found: ${customer.name} (${customer.phone}). Now send photos of the clothes, one by one. When finished, type DONE.`
  );
}

const HELP_TEXT = [
  "Laundry V1 bot.",
  "",
  "/newcustomer - add a new customer and order",
  "/returningcustomer - add an order for a returning customer",
  "/prices - see the current price list",
  "/cancel - stop the current order",
  "",
  "How /newcustomer works: I ask for the name, phone and email,",
  "then photos of the clothes, then the categories and quantities,",
  "then I send the invoice and a QR code for the customer.",
  "How /returningcustomer works: I ask for the customer name or",
  "customer ID first, then the same photos and clothes, and the",
  "new order links to that customer so their history builds up.",
].join("\n");

function parseItems(
  text: string,
  prices: PriceItem[]
): { category: string; quantity: number }[] | null {
  const byName = new Map(prices.map((p) => [p.category.toLowerCase(), p.category]));
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const items: { category: string; quantity: number }[] = [];
  for (const part of parts) {
    // Accept "Shirt x2", "Shirt 2", "Shirt" (means 1).
    const match = part.match(/^(.+?)(?:\s*x\s*|\s+)(\d+)$/i) ?? part.match(/^(.+?)\s*x\s*(\d+)$/i);
    let category = part;
    let quantity = 1;
    if (match) {
      category = match[1].trim();
      quantity = parseInt(match[2], 10);
    }
    const canonical = byName.get(category.toLowerCase());
    if (!canonical || Number.isNaN(quantity) || quantity <= 0) return null;
    const existing = items.find((i) => i.category === canonical);
    if (existing) existing.quantity += quantity;
    else items.push({ category: canonical, quantity });
  }
  return items;
}

async function priceListText(): Promise<string> {
  const prices = await listPrices();
  if (prices.length === 0) {
    return "No prices are set yet. Add them in the dashboard Prices page first.";
  }
  return prices
    .map((p) => `${p.category}: ${formatNGN(p.price_ngn)}`)
    .join("\n");
}

async function sendInvoice(ctx: Context, orderId: string): Promise<void> {
  const order = await getOrderById(orderId);
  const url = publicOrderUrl(orderId);
  if (!order || !order.customer) {
    await ctx.reply(`Order saved, but I could not load the invoice. Open it here: ${url}`);
    return;
  }
  const lines = order.items
    .filter((i) => i.quantity > 0)
    .map(
      (i) =>
        `${i.category} x${i.quantity} at ${formatNGN(i.unit_price_ngn)} = ${formatNGN(i.unit_price_ngn * i.quantity)}`
    )
    .join("\n");
  const invoice = [
    "Invoice",
    `Customer: ${order.customer.name}`,
    `Phone: ${order.customer.phone}`,
    "",
    lines,
    "",
    `Total: ${formatNGN(order.total_ngn)}`,
    `Pieces: ${order.piece_count}`,
    `Status: ${order.status}`,
  ].join("\n");
  await ctx.reply(invoice);
  // Send the page link before the photo, so the customer can always reach
  // the QR code even if the photo send fails.
  await ctx.reply(`Customer page: ${url}`);
  const qr = await qrPngBuffer(url);
  // Uploading photo bytes from Vercel to Telegram hangs: the multipart
  // upload stalls and Telegram drops the connection. The photo must
  // therefore reach Telegram as a plain URL string, which Telegram's
  // servers fetch themselves. NOTE: do not pass { url: qrUrl } here.
  // Telegraf treats an object with a url as an attachment: it downloads
  // the image itself and re-uploads it as multipart, which is the exact
  // upload that hangs from Vercel. A plain string is sent as a JSON
  // field, like the text messages that always get through.
  const qrUrl = await uploadPhoto(`qr-${orderId}.png`, qr, "image/png", {
    compress: false,
  });
  if (!qrUrl) {
    await ctx.reply(
      "The QR photo did not send, open the customer page link above to see it."
    );
    return;
  }
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await withTimeout(
        ctx.replyWithPhoto(qrUrl, {
          caption: `Scan this QR code to see the clothes and the total.\n${url}`,
        }),
        20_000,
        "QR photo send"
      );
      return;
    } catch (err) {
      console.error(`Telegram QR photo attempt ${attempt} failed`, err);
      if (attempt === 2) {
        await ctx.reply(
          "The QR photo did not send, open the customer page link above to see it."
        );
      }
    }
  }
}

/**
 * Race a promise against a timeout so a hung network call cannot stall
 * the whole webhook update. The timed-out call keeps running in the
 * background, but the bot moves on to the fallback instead of waiting
 * for Telegram's 60s webhook timeout.
 */
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export function createBot(): Telegraf | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.warn("TELEGRAM_BOT_TOKEN is not set, Telegram bot is disabled.");
    return null;
  }

  const bot = new Telegraf(token);

  // Load the conversation from Supabase before each update and save it
  // back after, so a flow survives Vercel instance switches and
  // restarts. If saving fails the conversation still works on this
  // instance; the error is logged, not shown to the admin.
  bot.use(async (ctx, next) => {
    try {
      await loadStateFromDb(ctx);
    } catch (err) {
      console.error("bot state load error", err);
    }
    try {
      await next();
    } finally {
      try {
        await persistState(ctx);
      } catch (err) {
        console.error("bot state save error", err);
      }
    }
  });

  bot.start(async (ctx) => {
    await ctx.reply(HELP_TEXT);
  });

  bot.command("cancel", async (ctx) => {
    states.delete(chatKey(ctx));
    await ctx.reply("Cancelled. Send /newcustomer to start a new order.");
  });

  bot.command("prices", async (ctx) => {
    await ctx.reply(`Current prices:\n${await priceListText()}`);
  });

  bot.command("newcustomer", async (ctx) => {
    resetState(ctx, "new");
    await ctx.reply("New customer. What is the customer name?");
  });

  bot.command("returningcustomer", async (ctx) => {
    resetState(ctx, "returning");
    await ctx.reply(
      "Returning customer. Type the customer name or their customer ID (the 8-character code on their order page)."
    );
  });

  bot.on(message("photo"), async (ctx) => {
    const state = states.get(chatKey(ctx));
    if (!state || state.step !== "photos") {
      await ctx.reply("To add photos, start with /newcustomer first.");
      return;
    }
    const photos = ctx.message.photo;
    const largest = photos[photos.length - 1];
    try {
      const link = await ctx.telegram.getFileLink(largest.file_id);
      const res = await fetch(link.toString());
      const bytes = new Uint8Array(await res.arrayBuffer());
      const url = await uploadPhoto(
        `telegram-${largest.file_id}.jpg`,
        bytes,
        "image/jpeg"
      );
      if (!url) {
        await ctx.reply("That photo did not upload. Try sending it again.");
        return;
      }
      state.photoUrls.push(url);
      await ctx.reply(
        `Photo ${state.photoUrls.length} saved. Send more photos, or type DONE when finished.`
      );
    } catch (err) {
      console.error("Telegram photo upload error", err);
      await ctx.reply("That photo did not upload. Try sending it again.");
    }
  });

  bot.on(message("text"), async (ctx) => {
    const text = ctx.message.text.trim();
    const key = chatKey(ctx);
    const state = states.get(key);

    if (!state) {
      if (text.startsWith("/")) return;
      await ctx.reply("Send /newcustomer to add a new customer, or /start for help.");
      return;
    }

    if (text.toLowerCase() === "/cancel") {
      states.delete(key);
      await ctx.reply("Cancelled. Send /newcustomer to start a new order.");
      return;
    }

    switch (state.step) {
      case "lookup": {
        const customers = await listCustomers();
        const byId = findCustomerByShortId(customers, text);
        if (byId) {
          await foundCustomerReply(ctx, state, byId);
          return;
        }
        const matches = await findCustomersByName(text);
        if (matches.length === 0) {
          await ctx.reply(
            "No customer found with that name or ID. Try again, or send /newcustomer to add them as a new customer."
          );
          return;
        }
        if (matches.length === 1) {
          await foundCustomerReply(ctx, state, matches[0]);
          return;
        }
        state.matches = matches;
        state.step = "pick";
        await ctx.reply(
          [
            "I found a few customers with that name. Reply with the number:",
            ...matches.map(
              (m, i) =>
                `${i + 1}. ${m.name} (${m.phone}) ID ${shortCustomerId(m.id)}`
            ),
          ].join("\n")
        );
        return;
      }
      case "pick": {
        const choice = parseInt(text, 10);
        const picked =
          !Number.isNaN(choice) &&
          choice >= 1 &&
          choice <= state.matches.length
            ? state.matches[choice - 1]
            : null;
        if (!picked) {
          await ctx.reply(
            "Reply with the number from the list, or /cancel to stop."
          );
          return;
        }
        await foundCustomerReply(ctx, state, picked);
        return;
      }
      case "name": {
        if (!text) {
          await ctx.reply("Please send the customer name.");
          return;
        }
        state.name = text;
        state.step = "phone";
        await ctx.reply("What is the customer phone number?");
        return;
      }
      case "phone": {
        if (!text) {
          await ctx.reply("Please send the customer phone number.");
          return;
        }
        // Nigerian numbers: 11 digits starting with 0, or +234 plus 10
        // digits. A wrong number used to silently drop the conversation;
        // now it asks again and stays on this step.
        const digits = text.replace(/[\s()\-]/g, "");
        const valid =
          /^0\d{10}$/.test(digits) || /^\+234\d{10}$/.test(digits);
        if (!valid) {
          await ctx.reply(
            "That phone number doesn't look right. Please send an 11-digit number, for example 08031234567."
          );
          return;
        }
        state.phone = digits;
        state.step = "email";
        await ctx.reply("What is the customer email? Reply skip if there is none.");
        return;
      }
      case "email": {
        state.email = text.toLowerCase() === "skip" ? null : text;
        state.step = "photos";
        await ctx.reply(
          "Now send photos of the clothes, one by one. When finished, type DONE."
        );
        return;
      }
      case "photos": {
        if (text.toLowerCase() === "done") {
          if (state.photoUrls.length === 0) {
            await ctx.reply(
              "No photos yet. Send at least one photo, or type DONE after sending photos."
            );
            return;
          }
          state.step = "items";
          await ctx.reply(
            [
              "What clothes are these? Send the categories and quantities, for example:",
              "Shirt x2, Jeans x1",
              "",
              "Current prices:",
              await priceListText(),
            ].join("\n")
          );
          return;
        }
        await ctx.reply("Please send photos, or type DONE when finished.");
        return;
      }
      case "items": {
        const prices = await listPrices();
        const items = parseItems(text, prices);
        if (!items) {
          await ctx.reply(
            [
              "I could not read that. Use the format: Shirt x2, Jeans x1",
              "",
              "Current prices:",
              await priceListText(),
            ].join("\n")
          );
          return;
        }
        state.items = items;
        state.step = "confirm";
        const priceByName = new Map(
          prices.map((p) => [p.category, p.price_ngn])
        );
        let total = 0;
        const lines = items.map((i) => {
          const unit = priceByName.get(i.category) ?? 0;
          total += unit * i.quantity;
          return `${i.category} x${i.quantity} at ${formatNGN(unit)} = ${formatNGN(unit * i.quantity)}`;
        });
        await ctx.reply(
          [
            "Please confirm:",
            `Customer: ${state.name}`,
            `Phone: ${state.phone}`,
            "",
            ...lines,
            "",
            `Total: ${formatNGN(total)}`,
            `Photos: ${state.photoUrls.length}`,
            "",
            "Reply YES to save, or NO to cancel.",
          ].join("\n")
        );
        return;
      }
      case "confirm": {
        if (text.toLowerCase() === "yes") {
          const result = await createOrder({
            name: state.name,
            phone: state.phone,
            email: state.email,
            items: state.items,
            photoUrls: state.photoUrls,
            customerId: state.customerId ?? undefined,
          });
          states.delete(key);
          if (!result.ok) {
            await ctx.reply(`Sorry, the order did not save: ${result.error}`);
            return;
          }
          await ctx.reply("Order saved.");
          try {
            await sendInvoice(ctx, result.orderId);
          } catch (err) {
            console.error("sendInvoice error", err);
            await ctx.reply(
              `The invoice did not send, but the order is saved. Open it here: ${publicOrderUrl(result.orderId)}`
            );
          }
          return;
        }
        if (text.toLowerCase() === "no") {
          states.delete(key);
          await ctx.reply("Cancelled. Send /newcustomer to start again.");
          return;
        }
        await ctx.reply("Reply YES to save, or NO to cancel.");
        return;
      }
    }
  });

  return bot;
}

// Cache the bot on globalThis so Next.js dev hot reloads do not create
// a new Telegraf instance on every webhook call.
const globalForBot = globalThis as unknown as { __laundryBot?: Telegraf | null };

export function getBot(): Telegraf | null {
  if (globalForBot.__laundryBot === undefined) {
    globalForBot.__laundryBot = createBot();
  }
  return globalForBot.__laundryBot;
}
