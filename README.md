# Laundry V1

Simple laundry orders for a small shop in Nigeria. Nothing fancy.

- Dashboard: list of orders, newest first, with total, piece count and status.
- Telegram bot: `/newcustomer` asks for name, phone, email, photos of the
  clothes, then categories and quantities. Prices come from the backend,
  the total is calculated automatically, and the bot sends back an invoice,
  a QR code, and a link to the customer page.
- Customer page: public, no login. Shows the customer name, phone, clothes
  with photos, piece count, total in naira, and status. The customer opens
  it by scanning the QR code.
- Prices page: edit the price per piece for each category.
- Login: the dashboard (Orders, New customer, Prices) is behind one shop
  password at /login. Sessions last 7 days. After 5 wrong tries, that
  address is locked out for 15 minutes. The customer page stays public.

No payment yet. The customer page has a "Payment coming soon" note and a
marked hook in `app/order/[id]/page.tsx` where Paystack will go later.

## Stack

- Next.js 16, App Router, TypeScript, Tailwind CSS
- Supabase: Postgres tables plus Storage bucket `clothes-photos`
- Telegram bot: Telegraf, as a webhook route in the Next.js app
- QR codes: `qrcode` library, generated on the server

## Setup

### 1. Supabase (free tier is enough for v1)

1. Create a free project at supabase.com.
2. In the Supabase dashboard, open SQL Editor, New query.
3. Paste the whole of `supabase/schema.sql` and run it. This creates the
   `customers`, `price_list`, `orders` and `order_items` tables, the
   `clothes-photos` storage bucket, and seeds the price list.
4. If the storage bucket insert fails, create the bucket by hand in
   Storage, name `clothes-photos`, public read on.
5. Copy the Project URL, anon key and service role key from Settings, API.

### 2. Telegram bot

1. In Telegram, talk to @BotFather, send `/newbot`, follow the prompts.
2. Copy the bot token BotFather gives you.
3. You do not need to send the token to anyone. Put it in `.env.local`
   on the server only.

### 3. Run locally

```bash
cp .env.example .env.local
# Fill in the values in .env.local
npm install
npm run dev
```

Open http://localhost:3000.

### 4. Environment variables

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase, Settings, API, Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase, Settings, API, anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase, Settings, API, service role key, secret |
| `NEXT_PUBLIC_APP_URL` | Public URL of this app, no trailing slash. Local: http://localhost:3000 |
| `TELEGRAM_BOT_TOKEN` | BotFather token. Empty is fine, the bot just stays off |
| `ADMIN_PASSWORD_HASH` | SHA-256 hex of the shop password. Without it, login is disabled |
| `ADMIN_SESSION_SECRET` | Long random string that signs login sessions. Without it, login is disabled |

Never commit `.env.local`. Never put real keys in git, chat or screenshots.

## Login and rate limiting

The dashboard is behind one shop password. Set `ADMIN_PASSWORD_HASH` to
the SHA-256 hex of the password and `ADMIN_SESSION_SECRET` to a long
random string. A successful login sets a signed, httpOnly session cookie
that lasts 7 days. The customer page from the QR code stays public.

Rate limiting lives in Supabase table `login_attempts`, so it holds across
server instances: 5 wrong passwords lock that address out for 15 minutes,
and a successful login clears the record. The lockout is per address, so
one person guessing cannot lock out the shop owner on another connection.

## Prices

The seed prices in `supabase/schema.sql` are PLACEHOLDERS, not the shop
real prices: Shirt 500, Jeans 800, Caftan 1500, Trousers 700, Dress 1000,
Bedsheets 1200, Towel 300, Agbada 2000 naira. Change them in the dashboard
Prices page before taking real customers. The Telegram bot and the web
form both read prices from Supabase, so one change updates both.

## Using the Telegram bot

Local dev, polling mode (easiest for testing):

```bash
npm run bot:dev
```

Then in Telegram, send `/newcustomer` to the bot and follow the prompts.
Send photos one by one, type `DONE` when finished, then send the items
like `Shirt x2, Jeans x1`. Reply `YES` to confirm. The bot sends the
invoice, a QR code image, and the customer page link.

Other commands: `/start` for help, `/prices` to list current prices,
`/cancel` to stop an order, `/returningcustomer` to add an order for
an existing customer: type their name or customer ID, then photos and
items as usual.

Production, webhook mode:

1. Deploy the app and set `NEXT_PUBLIC_APP_URL` to the live URL.
2. Set the webhook once, replacing `<TOKEN>` and `<APP_URL>`:

```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram"
```

3. Check it with `GET <APP_URL>/api/telegram`, which reports whether
   the bot is configured.

Note: the bot keeps each conversation in Supabase (the bot_states
table), so a flow survives server restarts and instance switches and
picks up where it left off. Phone numbers are checked as they are
typed: an 11-digit number starting with 0, or +234 plus 10 digits.
A wrong number just asks again instead of starting over.

## Returning customers and photo compression

Returning customers: the Telegram bot has /returningcustomer. Type the
customer name or the 8-character customer ID printed on their order page
and the bot finds them, then the new order links to that customer. The
dashboard Customers page shows each customer with their order count,
pieces, total spent and last order, and a detail page with their order
history, so regulars can be spotted for a discount.

Photos: every clothes photo is compressed before it is stored (at most
1280 px on the longest side, JPEG quality 80). A 10 MB phone photo
becomes roughly 150 KB with no visible difference. The QR code image
is never compressed, so it stays sharp for scanning. If compression
fails for any reason, the original photo is stored instead.

## Payment, later

When payment is added, the plan is Paystack. The hook is in
`app/order/[id]/page.tsx`, marked `PAYMENT HOOK (later)`. It will render
a Paystack payment button using the order total and the order id as the
reference, and the bot will send a payment link with the invoice. No
payment code is in v1, and no payment button charges anything.

## Project layout

```
supabase/schema.sql        Tables, bucket, seed prices
lib/supabase.ts            Supabase clients and data queries
lib/orders.ts              Shared order creation and photo upload
lib/telegram.ts            Telegram bot, /newcustomer conversation
lib/qr.ts                  QR code generation
lib/format.ts              Naira formatting and public order URL
app/page.tsx               Dashboard, order list
app/new/                   Manual new customer form (web fallback)
app/prices/                Price list editor
app/order/[id]/            Public customer page with QR code
app/api/orders/            Create an order, upload photos to Storage
app/api/prices/            Read and edit the price list
app/api/telegram/          Telegram webhook, plus a health check
scripts/telegram-polling.ts  Local dev bot, polling mode
```

## What v1 does not do

No payment, no delivery, no SMS or WhatsApp notifications, no
multi-branch. The dashboard is guarded by one shop password with
rate limiting (5 wrong tries, 15 minute lockout). Orders move
Received to Ready to Collected from a button on each order card.
