-- ALTANFEETHI API contract kept as-is (Altanfeethi_API: CateringGuestController, WaiterRequestController, FoodicsModels).
-- These functions return the same shapes the app and the catering web link read today, now served by the new solution.

-- order items carry the menu item id (mapped from Foodics product ids), so reorder keeps working
create or replace function public.wl_state(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions; t public.dining_tables; info jsonb; c public.clients; ci public.checkins;
begin
  s := public.session_row(p_token);
  select * into t from public.dining_tables where id = s.table_id;
  info := public.table_info(t.code);
  select * into c from public.clients where id = s.client_id;
  select * into ci from public.checkins where client_id = c.id and lounge_id = (info->'lounge'->>'id')::uuid order by checked_in_at desc limit 1;
  return info || jsonb_build_object(
    'guest', jsonb_build_object('id', c.id, 'name', c.name, 'member', c.is_member, 'tier', c.member_tier, 'verified_by', s.verified_by),
    'checked_in', ci.id is not null and ci.checked_out_at is null,
    'orders', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
        select jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'total', o.total, 'created_at', o.created_at,
          'table', o.table_label, 'decline_reason', o.decline_reason, 'rating', o.rating,
          'items', (select jsonb_agg(jsonb_build_object('menu_item_id', oi.menu_item_id, 'name_ar', oi.name_ar, 'name_en', oi.name_en, 'qty', oi.qty, 'status', oi.status)) from public.order_items oi where oi.order_id = o.id)) x
        from public.orders o where o.client_id = c.id and o.lounge_id = (info->'lounge'->>'id')::uuid
          and o.created_at >= coalesce(ci.checked_in_at, now() - interval '1 day') order by o.created_at desc limit 10) q), '[]'),
    'waiter_request', (select jsonb_build_object('id', w.id, 'number', w.number, 'status', w.status, 'created_at', w.created_at,
          'accepted_at', w.accepted_at, 'completed_at', w.completed_at, 'waiter', (select full_name from public.profiles where id = w.accepted_by))
        from public.waiter_requests w where w.client_id = c.id and w.created_at >= coalesce(ci.checked_in_at, now() - interval '1 day')
        order by w.created_at desc limit 1));
end $$;

-- CateringSessionDTO
create or replace function public.api_catering_session(p_table text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i jsonb := public.table_info(p_table);
begin
  return jsonb_build_object('AirportId', i->'lounge'->>'id', 'Airport', i->'lounge'->>'name_en', 'AirportAr', i->'lounge'->>'name_ar',
    'Terminal', i->'terminal'->>'name_en', 'TerminalAr', i->'terminal'->>'name_ar', 'TableId', i->>'code', 'TableName', i->>'label');
end $$;

-- CategoryDTO[]
create or replace function public.api_categories() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('Id', id, 'Title', name_en, 'TitleAr', name_ar, 'Reference', icon, 'Image', null) order by sort), '[]') from public.menu_categories where active
$$;

-- FoodItemDTO[] (out-of-stock, inactive and deleted items are not returned)
create or replace function public.api_food_items(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m jsonb := public.wl_menu(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'Id', it->>'id',
      'Sku', (select foodics_id from public.id_mappings where entity = 'product' and new_id = (it->>'id')::uuid limit 1),
      'Image', it->>'image_url', 'Name', it->>'name_en', 'NameAr', it->>'name_ar', 'Description', it->>'desc_en', 'DescriptionAr', it->>'desc_ar',
      'PreparationTime', it->>'prep_minutes', 'Calories', it->>'calories', 'FavFoodId', null,
      'CategoryName', c.name_en, 'CategoryNameAr', c.name_ar,
      'Tags', coalesce((select jsonb_agg(jsonb_build_object('Id', tg, 'Name', tg, 'NameAr', tg)) from jsonb_array_elements_text(coalesce(it->'tags','[]')) tg), '[]'),
      'Rating', (select round(avg(o.rating)::numeric, 1) from public.orders o join public.order_items oi on oi.order_id = o.id where oi.menu_item_id = (it->>'id')::uuid and o.rating is not null),
      'ReviewsCount', (select count(*) from public.orders o join public.order_items oi on oi.order_id = o.id where oi.menu_item_id = (it->>'id')::uuid and o.rating is not null),
      'Modifiers', case when jsonb_array_length(it->'modifiers') = 0 then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
          'Id', 'extras-' || (it->>'id'), 'Name', 'Extras', 'NameAr', 'إضافات', 'UniqueOptions', false, 'MinimumOptions', 0,
          'MaximumOptions', jsonb_array_length(it->'modifiers'), 'DefaultOptionsIds', '[]'::jsonb,
          'Options', (select jsonb_agg(jsonb_build_object('Id', md->>'id', 'Name', md->>'name_en', 'NameAr', md->>'name_ar', 'Calories', null)) from jsonb_array_elements(it->'modifiers') md))) end))
    from jsonb_array_elements(m->'items') it left join public.menu_categories c on c.id = (it->>'category_id')::uuid), '[]');
end $$;

-- FoodOrder -> FoodOrderResultDTO { BookingId, RefNum }
create or replace function public.api_create_food_order(p_token uuid, p_order jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  r := public.wl_place_order(p_token, jsonb_build_object('client_ref', p_order->>'ClientRef', 'notes', p_order->>'Notes',
    'items', (select jsonb_agg(jsonb_build_object('menu_item_id', x->>'Id', 'qty', coalesce((x->>'Quantity')::int, 1),
              'modifier_ids', coalesce((select jsonb_agg(o->>'Id') from jsonb_array_elements(coalesce(x->'Options','[]')) o), '[]'::jsonb))) from jsonb_array_elements(p_order->'Items') x)));
  return jsonb_build_object('BookingId', r->>'id', 'RefNum', r->>'number');
end $$;

-- FoodBookingDTO[] — Stage: Pending=1, Preparing=2, Completed=3
create or replace function public.api_food_bookings(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  s := public.session_row(p_token);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'Id', o.id, 'Name', 'Food order', 'CreatedOn', o.created_at, 'BookingDateTime', o.created_at,
      'Airport', (select name_en from public.lounges where id = o.lounge_id), 'Table', o.table_label,
      'Status', case o.status when 'cancelled' then 961110001 when 'completed' then 2 when 'served' then 2 else 1 end,
      'DeliveryStatus', case o.status when 'pending' then null when 'confirmed' then 1 when 'preparing' then 1 when 'ready' then 2 when 'served' then 5 when 'completed' then 6 else null end,
      'Stage', case when o.status in ('pending','confirmed') then 1 when o.status in ('preparing','ready') then 2 else 3 end,
      'RefNum', o.number, 'ItemsCount', (select coalesce(sum(qty),0) from public.order_items where order_id = o.id), 'Rating', o.rating,
      'Items', (select jsonb_agg(jsonb_build_object('Id', oi.menu_item_id, 'Name', oi.name_en, 'NameAr', oi.name_ar, 'Quantity', oi.qty)) from public.order_items oi where oi.order_id = o.id),
      'estimateTime', (select max(m.prep_minutes) from public.order_items oi join public.menu_items m on m.id = oi.menu_item_id where oi.order_id = o.id)::text) order by o.created_at desc)
    from public.orders o where o.client_id = s.client_id and o.lounge_id is not null), '[]');
end $$;

-- ReorderPreviewDTO
create or replace function public.api_reorder_preview(p_token uuid, p_booking uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions; menu jsonb; items jsonb;
begin
  s := public.session_row(p_token);
  menu := public.wl_menu(p_token)->'items';
  select jsonb_agg(jsonb_build_object('Id', oi.menu_item_id, 'Quantity', oi.qty, 'Name', oi.name_en, 'NameAr', oi.name_ar, 'Image', null,
      'IsAvailable', exists (select 1 from jsonb_array_elements(menu) m where m->>'id' = oi.menu_item_id::text),
      'Options', coalesce((select jsonb_agg(jsonb_build_object('Id', md->>'id')) from jsonb_array_elements(oi.modifiers) md), '[]')))
    into items from public.order_items oi join public.orders o on o.id = oi.order_id where o.id = p_booking and o.client_id = s.client_id;
  if items is null then raise exception 'not_found'; end if;
  return jsonb_build_object('SourceBookingId', p_booking, 'Notes', (select notes from public.orders where id = p_booking),
    'HasUnavailableItems', exists (select 1 from jsonb_array_elements(items) x where not (x->>'IsAvailable')::boolean), 'Items', items);
end $$;

-- WaiterRequestTracker — Pending=1, OnTheWay=961110000, Completed=2, Canceled=961110001
create or replace function public.api_waiter_tracker(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions; w public.waiter_requests; code int; k text; en text; ar text;
begin
  s := public.session_row(p_token);
  select * into w from public.waiter_requests where client_id = s.client_id and status in ('requested','accepted','on_the_way') order by created_at desc limit 1;
  if not found then return null; end if;
  code := case w.status when 'on_the_way' then 961110000 when 'completed' then 2 when 'cancelled' then 961110001 else 1 end;
  k := case w.status when 'on_the_way' then 'OnTheWay' when 'completed' then 'Completed' when 'cancelled' then 'Canceled' else 'Pending' end;
  en := case k when 'OnTheWay' then 'On the way' when 'Pending' then 'Requested' else k end;
  ar := case k when 'OnTheWay' then 'في الطريق' when 'Completed' then 'مكتمل' when 'Canceled' then 'ملغي' else 'تم الطلب' end;
  return jsonb_build_object('WaiterRequestId', w.id, 'RequestNumber', w.number, 'Status', code, 'StatusKey', k, 'StatusName', en, 'StatusNameAr', ar,
    'CanCancel', w.status in ('requested','accepted','on_the_way'), 'CreatedOn', w.created_at,
    'Stages', jsonb_build_array(
      jsonb_build_object('ActionEn', 'Requested', 'ActionAr', 'تم الطلب', 'ActionShortName', 'Pending', 'IsActive', true),
      jsonb_build_object('ActionEn', 'On the way', 'ActionAr', 'في الطريق', 'ActionShortName', 'OnTheWay', 'IsActive', w.status in ('on_the_way','completed')),
      jsonb_build_object('ActionEn', 'Completed', 'ActionAr', 'مكتمل', 'ActionShortName', 'Completed', 'IsActive', w.status = 'completed')));
end $$;

-- CateringGuestIdentifyResult — Skip removed: a token is only issued after OTP (wl_verify) or member login
create or replace function public.api_identify(p_branch text, p_mobile text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb := public.wl_request_otp(p_branch, p_mobile);
begin
  return jsonb_build_object('SelectionRequired', jsonb_array_length(r->'contacts') > 1, 'OtpRequired', true, 'Token', null, 'ExpiresInSeconds', null, 'Guest', null,
    'Matches', (select jsonb_agg(jsonb_build_object('ContactId', c->>'id', 'FirstName', split_part(c->>'name', ' ', 1), 'FullName', c->>'name', 'FullNameAr', c->>'name')) from jsonb_array_elements(r->'contacts') c),
    'DemoOtp', r->>'demo_code');
end $$;

grant execute on function public.api_catering_session(text), public.api_categories(), public.api_food_items(uuid), public.api_create_food_order(uuid, jsonb),
  public.api_food_bookings(uuid), public.api_reorder_preview(uuid, uuid), public.api_waiter_tracker(uuid), public.api_identify(text, text) to anon, authenticated;

-- reconciliation: order query by lounge, status and date (kept from the Foodics integration)
create or replace function public.api_orders_query(p_lounge uuid, p_status text default null, p_from date default null, p_to date default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('BookingId', o.id, 'RefNum', o.number, 'Status', o.status, 'Table', o.table_label, 'ContactId', o.client_id,
      'Total', o.total, 'CreatedOn', o.created_at, 'CrmStatus', (select crm_status from public.crm_records where entity_id = o.id)) order by o.created_at), '[]')
  from public.orders o
  where o.lounge_id = p_lounge and public.is_manager()
    and (p_status is null or o.status::text = p_status)
    and (p_from is null or o.created_at >= p_from) and (p_to is null or o.created_at < p_to + 1)
$$;

-- Foodics-era history for the demo member: one served order (still readable and rateable) and its mapping
do $$
declare c uuid; l uuid; t uuid; m uuid; o uuid;
begin
  select id into c from public.clients where fr_number = 'FR-100245';
  select id into l from public.lounges where code = 'RUH-INTL';
  select id into t from public.dining_tables where code = 'ruh-a1';
  select id into m from public.menu_items where available order by featured desc, name_en limit 1;
  insert into public.orders(channel, order_type, status, client_id, customer_id, table_label, lounge_id, table_id, source, subtotal, vat, total, foodics_id, created_at, served_at)
  values ('customer', 'dine_in', 'completed', c, (select profile_id from public.clients where id = c), 'A1', l, t, 'app', 95, 14.25, 109.25, 'FDX-ORD-55102', now() - interval '21 days', now() - interval '21 days')
  returning id into o;
  insert into public.order_items(order_id, menu_item_id, name_ar, name_en, qty, unit_price, modifiers, station, status)
  select o, id, name_ar, name_en, 1, price, '[]', station, 'served' from public.menu_items where id = m;
  insert into public.id_mappings(entity, foodics_id, new_id) values ('order', 'FDX-ORD-55102', o);
end $$;

-- audit view shows who made the change
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'audit_log_actor_fkey') then
    alter table public.audit_log add constraint audit_log_actor_fkey foreign key (actor) references public.profiles(id) on delete set null not valid;
  end if;
end $$;
