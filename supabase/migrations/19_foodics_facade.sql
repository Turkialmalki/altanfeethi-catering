-- 19. Foodics-compatible facade for the ALTANFEETHI API (start on DEV).
--
-- The ALTANFEETHI API never calls Foodics directly. It calls the Foodics wrapper API (integration repo,
-- Foodics/Aeo.Foodics.API) through two base URLs:
--   * member GraphQL API (Aeo.Web.Api): appsettings FoodicsSettings:url (menu, stock, tables, food orders)
--   * REST API (Aeo.Web.RestApi):       CRM app configuration FoodicsBaseUrl (call waiter = one-product order)
-- Point both at https://<vercel host>/foodics/<FOODICS_FACADE_KEY>/ and api/foodics.ts hands every call to
-- public.fx_handle, which answers with the same JSON the wrapper returns ({status, data}).
-- Order status goes back the way Foodics sent it: an "application.order.updated" webhook to the existing
-- Aeo.Foodics.Webhook, which updates CRM ntw_externalbooking (and CRM sends the guest notification).
--
-- Ids: the API stores Foodics ids (branch = CRM ntw_airportlocation.ntw_foodicsairportid, table = printed QR/NFC,
-- product ids in favourites and order lines). id_mappings translates them; anything unmapped uses our own id.
--
-- One transaction: if any statement fails, nothing is applied. Safe to run again.

begin;

-- ---------- settings, logs, outbox ----------
create table if not exists public.fx_settings (
  id int primary key default 1 check (id = 1),
  waiter_product_id text,                            -- CRM app configuration Waiter_Request_Product_Id: that product is a waiter call
  webhook_enabled boolean not null default false,    -- false = status updates are queued and visible, not sent (dry run)
  updated_at timestamptz not null default now()
);
insert into public.fx_settings(id) values (1) on conflict do nothing;

-- every call the ALTANFEETHI API makes (responses kept for writes and errors only)
create table if not exists public.fx_request_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  method text not null,
  path text not null,
  query jsonb,
  body jsonb,
  http_status int not null,
  ok boolean not null,
  error text,
  response jsonb,
  ms int
);
create index if not exists fx_request_log_at on public.fx_request_log(at desc);

-- status updates for the ALTANFEETHI API, sent as Foodics webhooks (one row per order status)
create table if not exists public.fx_webhook_outbox (
  id bigserial primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  order_status text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  attempts int not null default 0,
  request_id bigint,                -- pg_net request of the last attempt
  last_attempt_at timestamptz,
  sent_at timestamptz,
  superseded boolean not null default false,   -- a newer status of the same order replaced it before it was sent
  last_status int,
  last_error text,
  unique (order_id, order_status)
);

alter table public.fx_settings enable row level security;
alter table public.fx_request_log enable row level security;
alter table public.fx_webhook_outbox enable row level security;
drop policy if exists fx_settings_read on public.fx_settings;
drop policy if exists fx_request_log_read on public.fx_request_log;
drop policy if exists fx_webhook_outbox_read on public.fx_webhook_outbox;
create policy fx_settings_read on public.fx_settings for select using ((select public.is_manager()));
create policy fx_request_log_read on public.fx_request_log for select using ((select public.is_manager()));
create policy fx_webhook_outbox_read on public.fx_webhook_outbox for select using ((select public.is_manager()));

alter table public.id_mappings drop constraint if exists id_mappings_entity_check;
alter table public.id_mappings add constraint id_mappings_entity_check
  check (entity in ('lounge','table','product','order','waiter_request','category','modifier'));

-- ---------- ids ----------
create or replace function public.fx_uuid(p text) returns uuid language sql immutable as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end
$$;

-- our id -> the id the ALTANFEETHI API knows (the Foodics id when mapped)
create or replace function public.fx_ext(p_entity text, p_id uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select m.foodics_id from public.id_mappings m where m.entity = p_entity and m.new_id = p_id
                   order by m.created_at, m.foodics_id limit 1), p_id::text)
$$;

-- the id the ALTANFEETHI API sends -> our id
create or replace function public.fx_int(p_entity text, p_ext text) returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce((select m.new_id from public.id_mappings m where m.entity = p_entity and m.foodics_id = trim(p_ext)),
                  public.fx_uuid(trim(p_ext)))
$$;

create or replace function public.fx_list(v jsonb) returns text[] language sql immutable as $$
  select case jsonb_typeof(v)
    when 'array' then array(select x from jsonb_array_elements_text(v) x where x <> '')
    when 'string' then case when v #>> '{}' = '' then '{}'::text[] else array[v #>> '{}'] end
    else '{}'::text[] end
$$;

-- order / waiter request numbers (ORD-1234, WR-3001) as the integer Foodics references are
create or replace function public.fx_ref(p_number text) returns int language sql immutable as $$
  select case when length(d) between 1 and 9 then d::int end from (select regexp_replace(coalesce(p_number, ''), '\D', '', 'g') d) x
$$;

-- every lounge under each id the API may send for it (all mapped Foodics branch ids, and our own id)
create or replace function public.fx_branch_refs() returns table(lounge_id uuid, ext_id text) language sql stable security definer set search_path = '' as $$
  select m.new_id, m.foodics_id from public.id_mappings m join public.lounges l on l.id = m.new_id where m.entity = 'lounge'
  union
  select l.id, l.id::text from public.lounges l
$$;

create or replace function public.fx_find_lounge(p text) returns public.lounges language plpgsql stable security definer set search_path = '' as $$
declare l public.lounges; v text := trim(coalesce(p, ''));
begin
  if v = '' then return null; end if;
  select x.* into l from public.id_mappings m join public.lounges x on x.id = m.new_id where m.entity = 'lounge' and m.foodics_id = v limit 1;
  if not found then select * into l from public.lounges where id = public.fx_uuid(v); end if;
  if not found then select * into l from public.lounges where code = v; end if;
  if not found then return null; end if;
  return l;
end $$;

-- printed table codes: Foodics table id, mapped id, our id or our short code
create or replace function public.fx_find_table(p text) returns public.dining_tables language plpgsql stable security definer set search_path = '' as $$
declare t public.dining_tables; v text := trim(coalesce(p, ''));
begin
  if v = '' then return null; end if;
  select * into t from public.dining_tables where foodics_id = v and active;
  if not found then
    select dt.* into t from public.id_mappings m join public.dining_tables dt on dt.id = m.new_id
    where m.entity = 'table' and m.foodics_id = v and dt.active limit 1;
  end if;
  if not found then select * into t from public.dining_tables where id = public.fx_uuid(v) and active; end if;
  if not found then select * into t from public.dining_tables where code = lower(v) and active; end if;
  if not found then return null; end if;
  return t;
end $$;

-- ---------- wrapper response envelope ----------
create or replace function public.fx_ok(p_data jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('http', 200, 'body', jsonb_build_object('status', true, 'data', p_data))
$$;
create or replace function public.fx_fail(p_http int, p_message text) returns jsonb language sql immutable as $$
  select jsonb_build_object('http', p_http, 'body', jsonb_build_object('status', false, 'data', p_message))
$$;

-- ---------- menu in Foodics shapes ----------
-- Fields the ALTANFEETHI API reads are always present: an omitted boolean reads as false there, and
-- product.is_active = false or branches[].pivot.is_in_stock = false hides the dish.

-- modifier option (ProductOption; with the group it is a ModifierOptionsData)
create or replace function public.fx_option_json(p_modifier uuid, p_with_group boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'id', public.fx_ext('modifier', md.id), 'name', md.name_en, 'name_localized', md.name_ar, 'sku', null,
      'is_active', coalesce(md.active, true), 'costing_method', 1, 'price', coalesce(md.price_delta, 0), 'cost', null,
      'calories', null, 'created_at', null, 'updated_at', null, 'deleted_at', null, 'index', 0,
      'branches', '[]'::jsonb, 'ingredients', '[]'::jsonb)
    || case when p_with_group then jsonb_build_object('tax_group', null, 'price_tags', '[]'::jsonb,
         'modifier', jsonb_build_object('id', 'extras-' || public.fx_ext('product', md.menu_item_id), 'name', 'Extras',
           'name_localized', 'إضافات', 'is_ready', true, 'reference', null, 'deleted_at', null))
       else '{}'::jsonb end
  from public.modifiers md where md.id = p_modifier
$$;

-- product (ProductData). p_left = portions left from the recipes (menu_availability), null = not counted
create or replace function public.fx_product_json(p_item uuid, p_left numeric) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', public.fx_ext('product', m.id), 'sku', m.id::text, 'barcode', null,
    'name', m.name_en, 'name_localized', m.name_ar, 'description', m.desc_en, 'description_localized', m.desc_ar,
    'image', m.image_url,
    'is_active', coalesce(m.available, false) and coalesce(c.active, false),
    'is_stock_product', false, 'is_non_revenue', false, 'is_ready', true,
    'pricing_method', 1, 'selling_method', 1, 'costing_method', 1,
    'preparation_time', m.prep_minutes::int, 'price', m.price, 'cost', null, 'calories', m.calories::int,
    'created_at', null, 'updated_at', null, 'deleted_at', null, 'meta', null,
    'category', case when c.id is null then null else jsonb_build_object('id', public.fx_ext('category', c.id), 'name', c.name_en,
        'name_localized', c.name_ar, 'reference', null, 'image', null, 'deleted_at', null) end,
    'tax_group', null,
    'tags', (select coalesce(jsonb_agg(jsonb_build_object('id', tg, 'type', 1, 'name', tg, 'name_localized', tg, 'deleted_at', null)), '[]'::jsonb)
             from jsonb_array_elements_text(case when jsonb_typeof(to_jsonb(m.tags)) = 'array' then to_jsonb(m.tags) else '[]'::jsonb end) tg),
    'groups', '[]'::jsonb, 'ingredients', '[]'::jsonb, 'price_tags', '[]'::jsonb, 'discounts', '[]'::jsonb, 'timed_events', '[]'::jsonb,
    'branches', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', b.ext_id, 'name', l.name_en, 'name_localized', l.name_ar, 'reference', l.code, 'type', 1,
          'receives_online_orders', true, 'accepts_reservations', false, 'deleted_at', null,
          'pivot', jsonb_build_object('price', null,
            'is_active', l.provider = 'new' and coalesce(lm.active, true),
            'is_in_stock', coalesce(lm.stock_qty, 1) > 0 and coalesce(p_left, 1) > 0))
          order by l.code, b.ext_id), '[]'::jsonb)
        from public.fx_branch_refs() b
        join public.lounges l on l.id = b.lounge_id and l.active
        left join public.lounge_menu lm on lm.lounge_id = l.id and lm.menu_item_id = m.id),
    'modifiers', case when exists (select 1 from public.modifiers md where md.menu_item_id = m.id and md.active) then
        jsonb_build_array(jsonb_build_object(
          'id', 'extras-' || public.fx_ext('product', m.id), 'name', 'Extras', 'name_localized', 'إضافات', 'is_ready', true,
          'reference', null, 'created_at', null, 'updated_at', null, 'deleted_at', null,
          'pivot', jsonb_build_object('is_splittable_in_half', false, 'unique_options', false, 'minimum_options', 0,
            'maximum_options', (select count(*) from public.modifiers md where md.menu_item_id = m.id and md.active), 'free_options', 0,
            'default_options_ids', '[]'::jsonb, 'excluded_options_ids', '[]'::jsonb, 'index', 0),
          'options', (select jsonb_agg(public.fx_option_json(md.id, false) order by md.name_en)
                      from public.modifiers md where md.menu_item_id = m.id and md.active)))
      else '[]'::jsonb end)
  from public.menu_items m
  left join public.menu_categories c on c.id = m.category_id
  where m.id = p_item
$$;

-- api/Category/listCategories?page= : 50 a page (the API asks for the next page while a page is full)
create or replace function public.fx_categories_page(p_page int) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.rn), '[]'::jsonb) from (
    select row_number() over (order by c.sort, c.name_en) rn,
           jsonb_build_object('id', public.fx_ext('category', c.id), 'name', c.name_en, 'name_localized', c.name_ar,
             'reference', null, 'image', null, 'created_at', null, 'updated_at', null, 'deleted_at', null) j
    from public.menu_categories c where c.active) x
  where x.rn > (greatest(coalesce(p_page, 1), 1) - 1) * 50 and x.rn <= greatest(coalesce(p_page, 1), 1) * 50
$$;

-- api/Category/categoryById?categoryId= (CategoryData; the API reads products[].id)
create or replace function public.fx_category(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.menu_categories;
begin
  select * into c from public.menu_categories where id = public.fx_int('category', p_id);
  if not found then raise exception 'CATEGORY_NOT_FOUND'; end if;
  return jsonb_build_object('id', public.fx_ext('category', c.id), 'name', c.name_en, 'name_localized', c.name_ar,
    'reference', null, 'image', null, 'created_at', null, 'updated_at', null, 'deleted_at', null,
    'combos', '[]'::jsonb, 'gift_card_products', '[]'::jsonb, 'discounts', '[]'::jsonb, 'timed_events', '[]'::jsonb,
    'products', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', public.fx_ext('product', m.id), 'sku', m.id::text, 'barcode', null, 'name', m.name_en, 'name_localized', m.name_ar,
        'description', m.desc_en, 'description_localized', m.desc_ar, 'image', m.image_url,
        'is_active', coalesce(m.available, false) and c.active, 'is_stock_product', false, 'is_ready', true,
        'pricing_method', 1, 'selling_method', 1, 'costing_method', 1,
        'preparation_time', m.prep_minutes::int, 'price', m.price, 'cost', null, 'calories', m.calories::int,
        'created_at', null, 'updated_at', null, 'deleted_at', null, 'meta', null)
      order by m.featured desc, m.name_en), '[]'::jsonb)
      from public.menu_items m where m.category_id = c.id));
end $$;

-- api/Product/listProducts?ids= : no ids = the whole catalogue (the API caches it and filters by id itself)
create or replace function public.fx_products(p_ids text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.fx_product_json(m.id, a.portions_left) order by m.featured desc, m.name_en), '[]'::jsonb)
  from public.menu_items m
  left join public.menu_availability() a on a.menu_item_id = m.id
  where coalesce(cardinality(p_ids), 0) = 0 or public.fx_ext('product', m.id) = any(p_ids) or m.id::text = any(p_ids)
$$;

-- api/Product/productById?productId=
create or replace function public.fx_product(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  select public.fx_product_json(m.id, a.portions_left) into r
  from public.menu_items m left join public.menu_availability() a on a.menu_item_id = m.id
  where m.id = public.fx_int('product', p_id);
  if r is null then raise exception 'PRODUCT_NOT_FOUND'; end if;
  return r;
end $$;

-- api/ModifierOptions/modifierOptions?ids= (names of the chosen options when an order is placed)
create or replace function public.fx_modifier_options(p_ids text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.fx_option_json(md.id, true) order by md.name_en), '[]'::jsonb)
  from public.modifiers md
  where coalesce(cardinality(p_ids), 0) = 0 or public.fx_ext('modifier', md.id) = any(p_ids) or md.id::text = any(p_ids)
$$;

-- api/ModifierOptions/modifierOptionsById?modifierOptionsId=
create or replace function public.fx_modifier_option(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  r := public.fx_option_json(public.fx_int('modifier', p_id), true);
  if r is null then raise exception 'MODIFIER_OPTION_NOT_FOUND'; end if;
  return r;
end $$;

-- table (TableData; the API shows name as the table name and stores it on the CRM booking)
create or replace function public.fx_table_json(t public.dining_tables, p_ext text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', coalesce(nullif(trim(p_ext), ''), t.foodics_id, public.fx_ext('table', t.id)),
    'name', t.label, 'status', 1, 'seats', coalesce(t.seats, 0), 'accepts_reservations', false,
    'created_at', null, 'updated_at', null, 'deleted_at', null,
    'section', jsonb_build_object('id', z.id::text, 'name', z.name_en, 'name_localized', z.name_ar,
      'created_at', null, 'updated_at', null, 'deleted_at', null))
  from public.zones z where z.id = t.zone_id
$$;

-- api/Table/tableById?tableId=
create or replace function public.fx_table(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.dining_tables;
begin
  t := public.fx_find_table(p_id);
  if t.id is null then raise exception 'TABLE_NOT_FOUND'; end if;
  return public.fx_table_json(t, p_id);
end $$;

-- api/Table/listTables (not called by the API today)
create or replace function public.fx_tables() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.fx_table_json(t, null) order by t.label), '[]'::jsonb) from public.dining_tables t where t.active
$$;

-- api/Branch/listBranches, api/Branch/branchById?branchId= (not called by the API today)
create or replace function public.fx_branch_json(l public.lounges, p_ext text) returns jsonb language sql stable as $$
  select jsonb_build_object('id', coalesce(nullif(trim(p_ext), ''), public.fx_ext('lounge', l.id)), 'name', l.name_en,
    'name_localized', l.name_ar, 'reference', l.code, 'type', 1, 'receives_online_orders', l.provider = 'new',
    'accepts_reservations', false, 'created_at', null, 'updated_at', null, 'deleted_at', null)
$$;
create or replace function public.fx_branches() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.fx_branch_json(l, null) order by l.code), '[]'::jsonb) from public.lounges l where l.active
$$;
create or replace function public.fx_branch(p_id text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare l public.lounges;
begin
  l := public.fx_find_lounge(p_id);
  if l.id is null then raise exception 'BRANCH_NOT_FOUND'; end if;
  return public.fx_branch_json(l, p_id);
end $$;

-- ---------- orders and waiter calls relayed by the ALTANFEETHI API ----------
-- The API checked the guest (member token, OTP or skip) and keeps the guest on the CRM booking it creates
-- after this returns, so these orders carry no contact and need no check-in here.
-- create_order_core as in 11_lounge_logic_core.sql, plus the altanfeethi_api exception
create or replace function public.create_order_core(p jsonb, p_channel public.order_channel, p_status public.order_status,
  p_client uuid, p_waiter uuid, p_customer uuid, p_source text, p_verified text, p_table uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders; v_rate numeric; it jsonb; mi public.menu_items; mods jsonb; mod_total numeric; v_sub numeric := 0; short record;
  t public.dining_tables; z public.zones; l public.lounges; v_items int; v_guest text; v_routed text;
begin
  if jsonb_array_length(coalesce(p->'items','[]'::jsonb)) = 0 then raise exception 'empty_order'; end if;
  if p->>'client_ref' is not null then
    select * into v_order from public.orders where client_ref = p->>'client_ref';
    if found then return to_jsonb(v_order); end if;
  end if;

  if p_table is not null then
    select * into t from public.dining_tables where id = p_table and active;
    if not found then raise exception 'table_not_found'; end if;
    select * into z from public.zones where id = t.zone_id;
    select * into l from public.lounges where id = z.lounge_id;
    if not l.active or not (select active from public.terminals where id = l.terminal_id) then raise exception 'lounge_not_found'; end if;
    if l.provider <> 'new' then raise exception 'lounge_on_foodics'; end if;
    if p_source is distinct from 'altanfeethi_api' then   -- relayed by the ALTANFEETHI API: guest checked there
      if p_client is null then raise exception 'guest_not_verified'; end if;
      if not public.is_checked_in(p_client, l.id) then raise exception 'not_checked_in'; end if;
    end if;
  end if;

  -- every line checked before ordering (ITEM_UNAVAILABLE)
  for it in select * from jsonb_array_elements(p->'items') loop
    if not exists (select 1 from public.menu_items where id = (it->>'menu_item_id')::uuid and available) then
      raise exception 'item_unavailable:%', it->>'menu_item_id';
    end if;
  end loop;
  select i.name_ar into short
  from jsonb_array_elements(p->'items') x
  join public.recipe_lines rl on rl.menu_item_id = (x->>'menu_item_id')::uuid
  join public.inventory_items i on i.id = rl.inventory_item_id
  group by i.id, i.name_ar, i.qty_on_hand
  having sum(rl.qty_per_portion * greatest(coalesce((x->>'qty')::int,1),1)) > i.qty_on_hand
  limit 1;
  if found then raise exception 'out_of_stock:%', short.name_ar; end if;

  select vat_rate into v_rate from public.settings where id = 1;
  insert into public.orders(channel, order_type, status, client_id, event_id, table_label, guests, waiter_id, customer_id,
    delivery_address, notes, client_ref, lounge_id, zone_id, table_id, source, guest_verified_by, assigned_to, accepted_at)
  values (p_channel, coalesce(nullif(p->>'order_type','')::public.order_type, 'dine_in'), p_status, p_client,
          nullif(p->>'event_id','')::uuid, coalesce(t.label, p->>'table_label'), coalesce((p->>'guests')::int,1),
          p_waiter, p_customer, p->>'delivery_address', p->>'notes', p->>'client_ref',
          l.id, z.id, t.id, p_source, p_verified,
          case when p_channel = 'waiter' and t.id is not null then p_waiter end,
          case when p_channel = 'waiter' and t.id is not null then now() end)
  returning * into v_order;

  for it in select * from jsonb_array_elements(p->'items') loop
    select * into mi from public.menu_items where id = (it->>'menu_item_id')::uuid;
    select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name_ar',m.name_ar,'name_en',m.name_en,'price',m.price_delta)),'[]'), coalesce(sum(m.price_delta),0)
      into mods, mod_total
      from public.modifiers m
      where m.menu_item_id = mi.id and m.id in (select (jsonb_array_elements_text(coalesce(it->'modifier_ids','[]'::jsonb)))::uuid);
    insert into public.order_items(order_id, menu_item_id, name_ar, name_en, qty, unit_price, modifiers, notes, station)
    values (v_order.id, mi.id, mi.name_ar, mi.name_en, greatest(coalesce((it->>'qty')::int,1),1), mi.price + mod_total, mods, it->>'notes', mi.station);
    v_sub := v_sub + (mi.price + mod_total) * greatest(coalesce((it->>'qty')::int,1),1);
  end loop;

  update public.orders set subtotal = round(v_sub,2), vat = round(v_sub * v_rate,2), total = round(v_sub * (1+v_rate),2)
    where id = v_order.id returning * into v_order;
  if v_order.status = 'confirmed' then perform public.deduct_stock_for_order(v_order.id); end if;

  select coalesce(sum(qty),0) into v_items from public.order_items where order_id = v_order.id;
  select name into v_guest from public.clients where id = p_client;

  if p_status = 'pending' then
    insert into public.notifications(profile_id, title, body, title_en, body_en, link, kind)
    select id, '🔔 طلب جديد ' || coalesce('— ' || t.label, ''), v_order.number || coalesce(' · ' || v_guest, '') || ' · ' || v_items || ' أصناف',
           '🔔 New order ' || coalesce('— ' || t.label, ''), v_order.number || ' · ' || v_items || ' items', '/kds', 'kitchen'
    from public.profiles where role in ('chef','admin','manager') and active
      and (role <> 'manager' or l.id is null or id in (select public.terminal_admin_ids(l.terminal_id)));
  end if;

  if t.id is not null and p_channel <> 'waiter' then
    v_routed := public.route_request('order', v_order.id, z.id, 'new',
      'طلب جديد — طاولة ' || t.label, z.name_ar || ' · ' || coalesce(v_guest,'') || ' · ' || v_items || ' أصناف',
      'New order — table ' || t.label, z.name_en || ' · ' || coalesce(v_guest,'') || ' · ' || v_items || ' items');
  end if;

  -- The guest is told by guest_notify when CRM applies the 'created' event (migration 16); no direct message here, or members get it twice.
  insert into public.audit_log(actor, action, entity, entity_id, details)
  values (auth.uid(), 'create', 'order', v_order.id, jsonb_build_object('number', v_order.number, 'total', v_order.total, 'source', p_source, 'routed', v_routed));
  select * into v_order from public.orders where id = v_order.id;
  return to_jsonb(v_order);
end $$;

-- create_waiter_request_core as in 12_lounge_logic_ops.sql, plus the altanfeethi_api exception
create or replace function public.create_waiter_request_core(p_table uuid, p_client uuid, p_customer uuid, p_source text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.dining_tables; z public.zones; l public.lounges; w public.waiter_requests; v_guest text;
begin
  select * into t from public.dining_tables where id = p_table and active;
  if not found then raise exception 'table_not_found'; end if;
  select * into z from public.zones where id = t.zone_id;
  select * into l from public.lounges where id = z.lounge_id;
  if not l.active then raise exception 'lounge_not_found'; end if;
  if l.provider <> 'new' then raise exception 'lounge_on_foodics'; end if;
  if p_source is distinct from 'altanfeethi_api' then   -- relayed by the ALTANFEETHI API: guest checked there
    if p_client is null then raise exception 'guest_not_verified'; end if;
    if not public.is_checked_in(p_client, l.id) then raise exception 'not_checked_in'; end if;
  end if;
  if exists (select 1 from public.waiter_requests where client_id = p_client and status in ('requested','accepted')) then
    raise exception 'waiter_request_active';
  end if;
  insert into public.waiter_requests(number, lounge_id, zone_id, table_id, client_id, customer_id, source)
  values (public.next_doc_number('waiter_request'), l.id, z.id, t.id, p_client, p_customer, p_source) returning * into w;
  select name into v_guest from public.clients where id = p_client;
  update public.waiter_requests set routed_to = public.route_request('waiter_request', w.id, z.id, 'new',
      '🛎️ نداء نادل — طاولة ' || t.label, z.name_ar || ' · ' || coalesce(v_guest,'') || ' · ' || w.number,
      '🛎️ Waiter call — table ' || t.label, z.name_en || ' · ' || coalesce(v_guest,'') || ' · ' || w.number)
    where id = w.id returning * into w;
  return to_jsonb(w);
end $$;

-- api/Order/createOrder: {type, branch_id, table_id, kitchen_notes, customer_notes, products[{product_id, quantity, unit_price, options[{modifier_option_id}]}]}
-- returns CreateOrderData: the API keeps data.id (CRM ntw_bookingintegrationreferenceid, the webhook key) and data.reference
create or replace function public.fx_create_order(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.lounges; t public.dining_tables; z public.zones; s public.fx_settings; n int;
        items jsonb := '[]'::jsonb; x jsonb; mid uuid; mods jsonb; v_notes text; o jsonb; w jsonb;
begin
  select * into s from public.fx_settings where id = 1;
  l := public.fx_find_lounge(p->>'branch_id');
  if l.id is null then raise exception 'BRANCH_NOT_FOUND'; end if;
  if not l.active then raise exception 'BRANCH_NOT_ACTIVE'; end if;
  if l.provider <> 'new' then raise exception 'BRANCH_NOT_ON_NEW_SYSTEM'; end if;
  t := public.fx_find_table(p->>'table_id');
  if t.id is null then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into z from public.zones where id = t.zone_id;
  if z.lounge_id is distinct from l.id then raise exception 'TABLE_NOT_IN_BRANCH'; end if;
  n := coalesce(jsonb_array_length(case when jsonb_typeof(p->'products') = 'array' then p->'products' end), 0);
  if n = 0 then raise exception 'PRODUCTS_REQUIRED'; end if;

  -- call waiter: the REST API sends a one-product order with the configured waiter product
  if s.waiter_product_id is not null and n = 1 and trim(p->'products'->0->>'product_id') = s.waiter_product_id then
    w := public.create_waiter_request_core(t.id, null, null, 'altanfeethi_api');
    return jsonb_build_object('id', w->>'id', 'reference', public.fx_ref(w->>'number'), 'number', w->>'number',
      'type', 1, 'source', 2, 'status', 1, 'guests', 1, 'kitchen_notes', null, 'customer_notes', null,
      'opened_at', w->>'created_at', 'created_at', w->>'created_at', 'updated_at', w->>'created_at');
  end if;

  for x in select * from jsonb_array_elements(p->'products') loop
    mid := public.fx_int('product', x->>'product_id');
    if mid is null or not exists (select 1 from public.menu_items where id = mid) then
      raise exception 'ITEM_NOT_FOUND:%', x->>'product_id';
    end if;
    select coalesce(jsonb_agg(to_jsonb(public.fx_int('modifier', op->>'modifier_option_id'))), '[]'::jsonb) into mods
    from jsonb_array_elements(case when jsonb_typeof(x->'options') = 'array' then x->'options' else '[]'::jsonb end) op;
    if exists (select 1 from jsonb_array_elements(mods) e where e = 'null'::jsonb) then
      raise exception 'OPTION_NOT_FOUND:%', x->>'product_id';
    end if;
    items := items || jsonb_build_array(jsonb_build_object('menu_item_id', mid,
      'qty', greatest(coalesce((x->>'quantity')::int, 1), 1), 'modifier_ids', mods));
  end loop;

  v_notes := nullif(concat_ws(' · ', nullif(trim(p->>'kitchen_notes'), ''), nullif(trim(p->>'customer_notes'), '')), '');
  perform public.check_lounge_lines(t.id, jsonb_build_object('items', items));
  o := public.create_order_core(jsonb_build_object('items', items, 'notes', v_notes, 'order_type', 'dine_in'),
         'customer', 'pending', null, null, null, 'altanfeethi_api', 'altanfeethi', t.id);
  return jsonb_build_object('id', o->>'id', 'reference', public.fx_ref(o->>'number'), 'number', o->>'number',
    'type', 1, 'source', 2, 'status', 1, 'guests', 1,
    'kitchen_notes', p->>'kitchen_notes', 'customer_notes', p->>'customer_notes',
    'opened_at', o->>'created_at', 'created_at', o->>'created_at', 'updated_at', o->>'created_at');
end $$;

-- ---------- one entry point for api/foodics.ts (service role only) ----------
create or replace function public.fx_handle(p_method text, p_path text, p_query jsonb default '{}'::jsonb, p_body jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t0 timestamptz := clock_timestamp();
  q jsonb := coalesce(p_query, '{}'::jsonb);
  m text := upper(coalesce(p_method, ''));
  r text := regexp_replace(lower(trim(both '/' from coalesce(p_path, ''))), '^api/', '');
  res jsonb; err text;
begin
  begin
    res := case
      when m = 'GET'  and r = 'category/listcategories'            then public.fx_ok(public.fx_categories_page(coalesce(nullif(q->>'page', '')::int, 1)))
      when m = 'GET'  and r = 'category/categorybyid'              then public.fx_ok(public.fx_category(q->>'categoryId'))
      when m = 'GET'  and r = 'product/listproducts'               then public.fx_ok(public.fx_products(public.fx_list(q->'ids')))
      when m = 'GET'  and r = 'product/productbyid'                then public.fx_ok(public.fx_product(q->>'productId'))
      when m = 'GET'  and r = 'modifieroptions/modifieroptions'     then public.fx_ok(public.fx_modifier_options(public.fx_list(q->'ids')))
      when m = 'GET'  and r = 'modifieroptions/modifieroptionsbyid' then public.fx_ok(public.fx_modifier_option(q->>'modifierOptionsId'))
      when m = 'GET'  and r = 'table/tablebyid'                    then public.fx_ok(public.fx_table(q->>'tableId'))
      when m = 'GET'  and r = 'table/listtables'                   then public.fx_ok(public.fx_tables())
      when m = 'GET'  and r = 'branch/listbranches'                then public.fx_ok(public.fx_branches())
      when m = 'GET'  and r = 'branch/branchbyid'                  then public.fx_ok(public.fx_branch(q->>'branchId'))
      when m = 'POST' and r = 'order/createorder'                  then public.fx_ok(public.fx_create_order(coalesce(p_body, '{}'::jsonb)))
      else public.fx_fail(404, 'NOT_SUPPORTED: ' || m || ' ' || coalesce(p_path, ''))
    end;
  exception when others then
    err := sqlerrm;
    res := public.fx_fail(400, err);
  end;
  insert into public.fx_request_log(method, path, query, body, http_status, ok, error, response, ms)
  values (m, coalesce(p_path, ''), q, p_body, (res->>'http')::int, coalesce((res->'body'->>'status')::boolean, false), err,
          case when m <> 'GET' or (res->>'http')::int <> 200 then res->'body' end,
          (extract(epoch from clock_timestamp() - t0) * 1000)::int);
  return res;
end $$;

-- ---------- status back to the ALTANFEETHI API as Foodics webhooks ----------
-- Aeo.Foodics.Webhook maps order.status 2 Active -> booking In progress (8), 4 Closed -> Completed (9),
-- 3 Declined / 7 Void -> Canceled (11), and copies delivery_status (1 sent to kitchen, 2 ready, 5 delivered, 6 closed).
create or replace function public.fx_webhook_payload(o public.orders) returns jsonb language sql stable as $$
  select case when x.st is null then null else jsonb_build_object(
      'event', 'application.order.updated',
      'business', jsonb_build_object('name', 'Altanfeethi Catering', 'reference', 0),
      'order', jsonb_build_object('id', o.id::text, 'status', x.st, 'delivery_status', x.ds, 'reference', public.fx_ref(o.number),
        'updated_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'))) end
  from (select
          case o.status when 'confirmed' then 2 when 'preparing' then 2 when 'ready' then 2 when 'served' then 2
            when 'completed' then 4 when 'cancelled' then case when o.decline_reason is not null then 3 else 7 end end st,
          case o.status when 'confirmed' then 1 when 'preparing' then 1 when 'ready' then 2 when 'served' then 5
            when 'completed' then 6 end ds) x
$$;

create or replace function public.fx_webhook_post(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r public.fx_webhook_outbox; v_url text; v_key text; v_req bigint;
begin
  select * into r from public.fx_webhook_outbox where id = p_id for update skip locked;
  if not found or r.sent_at is not null or r.superseded then return; end if;
  if not coalesce((select webhook_enabled from public.fx_settings where id = 1), false) then
    update public.fx_webhook_outbox set last_error = 'not sent: webhook disabled (dry run)' where id = p_id;
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'foodics_webhook_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'foodics_webhook_key';
  if coalesce(v_url, '') = '' then
    update public.fx_webhook_outbox set last_error = 'not sent: foodics_webhook_url is not in the vault' where id = p_id;
    return;
  end if;
  v_req := net.http_post(url := v_url, body := r.payload, params := jsonb_build_object('key', coalesce(v_key, '')),
             headers := jsonb_build_object('Content-Type', 'application/json'), timeout_milliseconds := 10000);
  update public.fx_webhook_outbox set request_id = v_req, attempts = attempts + 1, last_attempt_at = now(), last_error = null where id = p_id;
end $$;

-- Runs at commit (deferred), so it sees the order as committed: Delivered closes the order in the same step,
-- and only the closed state is sent. A status that sends the same values as the last one is skipped, so CRM
-- does not repeat its notification.
create or replace function public.trg_fx_webhook() returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.orders; pl jsonb; last_pl jsonb; v_id bigint;
begin
  select * into o from public.orders where id = new.id;
  if not found or o.source is distinct from 'altanfeethi_api' then return null; end if;
  pl := public.fx_webhook_payload(o);
  if pl is null then return null; end if;
  select payload into last_pl from public.fx_webhook_outbox where order_id = o.id order by id desc limit 1;
  if last_pl is not null and last_pl->'order'->'status' = pl->'order'->'status'
     and last_pl->'order'->'delivery_status' = pl->'order'->'delivery_status' then
    return null;
  end if;
  insert into public.fx_webhook_outbox(order_id, order_status, payload) values (o.id, o.status::text, pl)
    on conflict (order_id, order_status) do nothing returning id into v_id;
  if v_id is not null then
    update public.fx_webhook_outbox set superseded = true where order_id = o.id and id < v_id and sent_at is null;
    perform public.fx_webhook_post(v_id);
  end if;
  return null;
end $$;
drop trigger if exists orders_fx_webhook on public.orders;
create constraint trigger orders_fx_webhook after update of status on public.orders
  deferrable initially deferred for each row when (new.status is distinct from old.status)
  execute function public.trg_fx_webhook();

-- every minute: confirm delivered webhooks, retry failed ones (6 attempts), send what waited for configuration
create or replace function public.fx_webhook_reconcile() returns int language plpgsql security definer set search_path = '' as $$
declare r record; resp record; n int := 0;
begin
  for r in select * from public.fx_webhook_outbox
           where sent_at is null and not superseded and created_at > now() - interval '1 day' order by id loop
    if r.request_id is not null then
      select h.status_code, h.error_msg, h.timed_out into resp from net._http_response h where h.id = r.request_id;
      if found then
        if resp.status_code between 200 and 299 then
          update public.fx_webhook_outbox set sent_at = now(), last_status = resp.status_code, last_error = null where id = r.id;
          continue;
        end if;
        update public.fx_webhook_outbox set last_status = resp.status_code,
          last_error = left(coalesce(resp.error_msg, case when resp.timed_out then 'timed out' end, 'HTTP ' || resp.status_code), 500)
          where id = r.id;
      elsif r.last_attempt_at > now() - interval '2 minutes' then
        continue;   -- still in flight
      end if;
    end if;
    if r.attempts < 6 then
      perform public.fx_webhook_post(r.id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
select cron.schedule('foodics-facade-webhooks', '* * * * *', $$select public.fx_webhook_reconcile()$$);
select cron.schedule('foodics-facade-log-purge', '17 3 * * *', $$delete from public.fx_request_log where at < now() - interval '14 days'$$);

-- ---------- setup helpers (run in the SQL editor) ----------
create or replace function public.fx_set_secret(p_name text, p_value text) returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select id into v from vault.secrets where name = p_name;
  if v is null then perform vault.create_secret(p_value, p_name); else perform vault.update_secret(v, p_value); end if;
end $$;

-- select public.fx_configure_webhook('https://<dev host>/<webhook path>/Webhook', '<webhook key>', true);
create or replace function public.fx_configure_webhook(p_url text, p_key text, p_enabled boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.fx_set_secret('foodics_webhook_url', p_url);
  perform public.fx_set_secret('foodics_webhook_key', p_key);
  update public.fx_settings set webhook_enabled = p_enabled, updated_at = now() where id = 1;
end $$;

-- ---------- privileges: nothing here is callable from the browser ----------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'fx\_%' or p.proname in ('trg_fx_webhook')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
revoke execute on function public.create_order_core(jsonb, public.order_channel, public.order_status, uuid, uuid, uuid, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.create_waiter_request_core(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.fx_handle(text, text, jsonb, jsonb) to service_role;

commit;
