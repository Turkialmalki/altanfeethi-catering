-- Test stand-ins for the Supabase platform (auth, vault, pg_net, pg_cron) and the POC base schema
-- (migrations 01-09 are not in this repo; shapes are inferred from the SQL of migrations 10-18).
-- Only what 19_foodics_facade.sql and the order / waiter cores touch.
create role anon; create role authenticated; create role service_role;

create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;

create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(p_secret text, p_name text) returns uuid language sql as $$
  insert into vault.secrets(name, secret) values (p_name, p_secret) returning id $$;
create function vault.update_secret(p_id uuid, p_secret text) returns void language sql as $$
  update vault.secrets set secret = p_secret where id = p_id $$;

create schema net;
create table net.sent (id bigserial primary key, url text, body jsonb, params jsonb, headers jsonb, at timestamptz default now());
create table net._http_response (id bigint primary key, status_code int, error_msg text, timed_out boolean default false);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.sent(url, body, params, headers) values (url, body, params, headers) returning id $$;

create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
  insert into cron.job values (p_name, p_schedule, p_command) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning 1::bigint $$;

-- ---------- base schema (shapes inferred from the migrations' own SQL) ----------
create type public.order_status as enum ('pending','confirmed','preparing','ready','served','completed','cancelled');
create type public.order_channel as enum ('customer','waiter','admin');
create type public.order_type as enum ('dine_in','takeaway','delivery','event');
create type public.wr_status as enum ('requested','accepted','completed','cancelled');

create table public.settings (id int primary key, vat_rate numeric not null default 0.15);
insert into public.settings values (1, 0.15);
create table public.profiles (id uuid primary key default gen_random_uuid(), role text, active boolean default true);
create table public.clients (id uuid primary key default gen_random_uuid(), name text, profile_id uuid);
create table public.notifications (id bigserial primary key, profile_id uuid, title text, body text, title_en text, body_en text, link text, kind text);
create table public.audit_log (id bigserial primary key, actor uuid, action text, entity text, entity_id uuid, details jsonb);
create table public.inventory_items (id uuid primary key default gen_random_uuid(), name_ar text, qty_on_hand numeric);
create table public.recipe_lines (menu_item_id uuid, inventory_item_id uuid, qty_per_portion numeric);

create table public.terminals (id uuid primary key default gen_random_uuid(), code text unique, name_ar text, name_en text, active boolean default true);
create table public.lounges (id uuid primary key default gen_random_uuid(), terminal_id uuid references public.terminals(id), code text unique,
  name_ar text, name_en text, crm_lounge_id text, provider text not null default 'new', active boolean not null default true);
create table public.zones (id uuid primary key default gen_random_uuid(), lounge_id uuid references public.lounges(id), name_ar text, name_en text, sort int default 0);
create table public.dining_tables (id uuid primary key default gen_random_uuid(), zone_id uuid references public.zones(id), label text not null, seats int default 4,
  code text unique default lower(substr(md5(gen_random_uuid()::text), 1, 8)), foodics_id text unique, active boolean default true, name_ar text);

create table public.menu_categories (id uuid primary key default gen_random_uuid(), name_ar text, name_en text, icon text, sort int default 0, active boolean not null default true);
create table public.menu_items (id uuid primary key default gen_random_uuid(), category_id uuid references public.menu_categories(id), name_ar text, name_en text,
  desc_ar text, desc_en text, price numeric not null default 0, image_url text, allergens text[], tags text[], station text, prep_minutes int, calories int,
  featured boolean default false, available boolean default true);
create table public.modifiers (id uuid primary key default gen_random_uuid(), menu_item_id uuid references public.menu_items(id), name_ar text, name_en text,
  price_delta numeric default 0, active boolean not null default true);
create table public.lounge_menu (lounge_id uuid references public.lounges(id), menu_item_id uuid references public.menu_items(id), active boolean not null default true,
  stock_qty int, updated_at timestamptz default now(), primary key (lounge_id, menu_item_id));

create sequence public.order_no start 5001;
create table public.orders (id uuid primary key default gen_random_uuid(), number text not null default ('ORD-' || nextval('public.order_no')),
  channel public.order_channel, order_type public.order_type, status public.order_status not null default 'pending',
  client_id uuid, event_id uuid, table_label text, guests int, waiter_id uuid, customer_id uuid, delivery_address text, notes text, client_ref text unique,
  lounge_id uuid, zone_id uuid, table_id uuid, source text, guest_verified_by text, assigned_to uuid, accepted_at timestamptz,
  subtotal numeric, vat numeric, total numeric, decline_reason text, foodics_id text, rating int, created_at timestamptz default now(), served_at timestamptz);
create table public.order_items (id uuid primary key default gen_random_uuid(), order_id uuid references public.orders(id), menu_item_id uuid, name_ar text, name_en text,
  qty int, unit_price numeric, modifiers jsonb, notes text, station text, status text default 'new', started_at timestamptz, ready_at timestamptz);

create sequence public.wr_no start 3001;
create table public.waiter_requests (id uuid primary key default gen_random_uuid(), number text not null, lounge_id uuid, zone_id uuid, table_id uuid,
  client_id uuid, customer_id uuid, source text not null default 'app', status public.wr_status not null default 'requested',
  routed_to text not null default 'zone', created_at timestamptz not null default now());

create table public.id_mappings (
  entity text not null check (entity in ('lounge','table','product','order','waiter_request')),
  foodics_id text not null, new_id uuid not null, created_at timestamptz not null default now(), primary key (entity, foodics_id));

create function public.is_manager() returns boolean language sql stable as $$ select false $$;
create function public.is_checked_in(p_client uuid, p_lounge uuid) returns boolean language sql stable as $$ select false $$;
create function public.route_request(p_kind text, p_ref uuid, p_zone uuid, p_reason text, a text, b text, c text, d text) returns text language sql as $$ select 'zone' $$;
create function public.terminal_admin_ids(p_terminal uuid) returns setof uuid language sql stable as $$ select null::uuid where false $$;
create function public.notify2(p_profile uuid, a text, b text, c text, d text, p_link text default null, p_kind text default null) returns void language sql as $$ select $$;
create function public.deduct_stock_for_order(p_order uuid) returns void language sql as $$ select $$;
create function public.next_doc_number(p_doc text) returns text language sql as $$ select 'WR-' || nextval('public.wr_no') $$;
create table public.test_availability (menu_item_id uuid primary key, portions_left numeric);
create function public.menu_availability() returns table(menu_item_id uuid, portions_left numeric) language sql stable as $$ select menu_item_id, portions_left from public.test_availability $$;
