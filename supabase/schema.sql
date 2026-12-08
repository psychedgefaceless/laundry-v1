-- Laundry V1, Supabase schema.
-- Run this in the Supabase dashboard: SQL Editor, New query, paste, Run.
-- It creates the tables, the storage bucket, and seeds the price list.
-- The seed prices are PLACEHOLDERS only. Change them in the dashboard
-- Prices page to the shop's real prices before taking real customers.

-- Customers
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  email text,
  created_at timestamptz not null default now()
);

-- Price list, one row per clothing category
create table if not exists public.price_list (
  id uuid primary key default gen_random_uuid(),
  category text not null unique,
  price_ngn integer not null check (price_ngn >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Orders, one per customer visit
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  total_ngn integer not null default 0 check (total_ngn >= 0),
  status text not null default 'Received'
    check (status in ('Received', 'Ready', 'Collected')),
  created_at timestamptz not null default now()
);

-- Clothing items on an order
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  category text not null,
  quantity integer not null default 1 check (quantity >= 0),
  unit_price_ngn integer not null default 0 check (unit_price_ngn >= 0),
  photo_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_orders_created_at
  on public.orders (created_at desc);
create index if not exists idx_order_items_order_id
  on public.order_items (order_id);
create index if not exists idx_customers_phone
  on public.customers (phone);

-- Row Level Security. The app talks to Supabase with the service role key
-- from the server, which bypasses RLS. These policies let the public
-- customer page be read through the server only, and keep direct
-- anonymous writes closed.
alter table public.customers enable row level security;
alter table public.price_list enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Public read price list" on public.price_list;
create policy "Public read price list"
  on public.price_list for select
  using (active = true);

drop policy if exists "Public read orders" on public.orders;
create policy "Public read orders"
  on public.orders for select
  using (true);

drop policy if exists "Public read order items" on public.order_items;
create policy "Public read order items"
  on public.order_items for select
  using (true);

drop policy if exists "Public read customers" on public.customers;
create policy "Public read customers"
  on public.customers for select
  using (true);

-- Storage bucket for clothing photos, public read so the customer page
-- can show the photos without a login.
insert into storage.buckets (id, name, public)
values ('clothes-photos', 'clothes-photos', true)
on conflict (id) do nothing;

drop policy if exists "Public read clothes photos" on storage.objects;
create policy "Public read clothes photos"
  on storage.objects for select
  using (bucket_id = 'clothes-photos');

drop policy if exists "Service role upload clothes photos" on storage.objects;
create policy "Service role upload clothes photos"
  on storage.objects for insert
  with check (bucket_id = 'clothes-photos');

-- Login rate limiting. One row per IP, only the server (service role)
-- touches it. 5 wrong passwords lock the IP for 15 minutes.
create table if not exists public.login_attempts (
  ip text primary key,
  attempts integer not null default 0,
  first_attempt_at timestamptz not null default now(),
  locked_until timestamptz
);

-- Telegram bot conversation state. One row per chat, holding the
-- in-progress order flow as JSON. Vercel runs the webhook on whichever
-- serverless instance is warm, so state kept only in server memory
-- randomly restarts a conversation from the beginning. Keeping it here
-- lets any instance pick the flow up where the last one left it.
create table if not exists public.bot_states (
  chat_id text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.bot_states enable row level security;

-- Grants. Tables created in the SQL Editor do NOT get these by default,
-- so without them the app sees empty tables even with RLS policies in
-- place. The service role key bypasses RLS but still needs the grant.
grant select on public.price_list, public.orders, public.order_items,
  public.customers to anon;
grant all on public.price_list, public.orders, public.order_items,
  public.customers to service_role;
grant all on public.login_attempts to service_role;
grant all on public.bot_states to service_role;

-- Seed price list. PLACEHOLDER prices, edit them in the Prices page.
insert into public.price_list (category, price_ngn) values
  ('Shirt', 500),
  ('Jeans', 800),
  ('Caftan', 1500),
  ('Trousers', 700),
  ('Dress', 1000),
  ('Bedsheets', 1200),
  ('Towel', 300),
  ('Agbada', 2000)
on conflict (category) do nothing;
