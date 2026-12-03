-- Routing, alerts, pushed events, guest notifications and the shared order path.

alter table public.guest_sessions add column if not exists source text not null default 'web_link';

create table if not exists public.favorites (
  client_id uuid not null references public.clients(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  foodics_product_id text,
  created_at timestamptz not null default now(),
  primary key (client_id, menu_item_id)
);
alter table public.favorites enable row level security;
create policy fav_read on public.favorites for select using ((select public.is_staff()) or client_id in (select id from public.clients where profile_id = (select auth.uid())));
create policy fav_write on public.favorites for all using (client_id in (select id from public.clients where profile_id = (select auth.uid()))) with check (client_id in (select id from public.clients where profile_id = (select auth.uid())));

-- ---------- who receives what ----------
create or replace function public.zone_waiters_on_shift(p_zone uuid, p_at timestamptz default now())
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct s.profile_id
  from public.shifts s
  join public.shift_zones sz on sz.shift_id = s.id
  join public.profiles p on p.id = s.profile_id
  where sz.zone_id = p_zone and p.active and p.role = 'waiter'
    and s.status in ('scheduled','open') and p_at >= s.starts_at and p_at < s.ends_at
$$;

create or replace function public.terminal_admin_ids(p_terminal uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
  where p.active and (p.role = 'admin'
     or (p.role = 'manager' and exists (select 1 from public.terminal_admins ta where ta.profile_id = p.id and ta.terminal_id = p_terminal)))
$$;

create or replace function public.notify2(p_profile uuid, p_title_ar text, p_body_ar text, p_title_en text, p_body_en text, p_link text default null, p_kind text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications(profile_id, title, body, title_en, body_en, link, kind)
  select p_profile, p_title_ar, p_body_ar, p_title_en, p_body_en, p_link, p_kind where p_profile is not null
$$;

-- alert a set of staff about an order / waiter request and log time sent
create or replace function public.alert_staff(p_kind text, p_ref uuid, p_profiles uuid[], p_reason text,
  p_title_ar text, p_body_ar text, p_title_en text, p_body_en text, p_link text)
returns int language plpgsql security definer set search_path = '' as $$
declare pid uuid; n int := 0;
begin
  foreach pid in array coalesce(p_profiles, '{}') loop
    insert into public.request_alerts(kind, ref_id, profile_id, reason) values (p_kind, p_ref, pid, p_reason);
    perform public.notify2(pid, p_title_ar, p_body_ar, p_title_en, p_body_en, p_link, 'alert:' || p_reason);
    n := n + 1;
  end loop;
  return n;
end $$;

-- send a new request to the on-shift waiters of the zone, or to the terminal's catering admin
create or replace function public.route_request(p_kind text, p_ref uuid, p_zone uuid, p_reason text,
  p_title_ar text, p_body_ar text, p_title_en text, p_body_en text)
returns text language plpgsql security definer set search_path = '' as $$
declare w uuid[]; a uuid[]; link text := case when p_kind = 'order' then '/app/waiter' else '/app/waiter' end;
begin
  select array_agg(x) into w from public.zone_waiters_on_shift(p_zone) x;
  if coalesce(array_length(w, 1), 0) > 0 then
    perform public.alert_staff(p_kind, p_ref, w, p_reason, p_title_ar, p_body_ar, p_title_en, p_body_en, link);
    return 'zone';
  end if;
  select array_agg(x) into a from public.terminal_admin_ids(public.terminal_of_zone(p_zone)) x;
  perform public.alert_staff(p_kind, p_ref, a, case when p_reason = 'new' then 'no_waiter' else p_reason end,
    '⚠️ لا يوجد نادل مناوب — ' || p_title_ar, p_body_ar, 'No waiter on shift — ' || p_title_en, p_body_en, '/admin/service');
  return 'admin';
end $$;

-- ---------- pushed events to ALTANFEETHI (idempotent, order-safe) ----------
create or replace function public.event_rank(p_entity text, p_status text) returns int language sql immutable as $$
  select case when p_entity = 'order' then
    case p_status when 'created' then 1 when 'accepted' then 2 when 'in_progress' then 3 when 'ready' then 4
                  when 'delivered' then 5 when 'closed' then 6 when 'cancelled' then 7 else 0 end
  else case p_status when 'requested' then 1 when 'accepted' then 2 when 'on_the_way' then 2 when 'completed' then 3 when 'cancelled' then 4 else 0 end end
$$;

create or replace function public.crm_label(p_entity text, p_status text) returns text language sql immutable as $$
  select case when p_entity = 'order' then
    case p_status when 'created' then 'Pending' when 'accepted' then 'Accepted' when 'in_progress' then 'In progress'
      when 'ready' then 'Ready' when 'delivered' then 'Delivered' when 'closed' then 'Completed' when 'cancelled' then 'Cancelled' end
  else case p_status when 'requested' then 'Requested' when 'on_the_way' then 'On the way' when 'completed' then 'Completed' when 'cancelled' then 'Cancelled' end end
$$;

-- ALTANFEETHI side: apply one event to the CRM record; stale or repeated events change nothing
create or replace function public.apply_crm_event(p_event bigint) returns text language plpgsql security definer set search_path = '' as $$
declare e public.integration_events; c public.crm_records; rk int;
begin
  select * into e from public.integration_events where id = p_event;
  rk := public.event_rank(e.entity, e.status);
  select * into c from public.crm_records where entity_id = e.entity_id for update;
  if not found then
    insert into public.crm_records(entity_id, entity, crm_entity, reference, contact_id, crm_status, status_rank, applied_events)
    values (e.entity_id, e.entity, case when e.entity = 'order' then 'ntw_externalbooking (type 14)' else 'ntw_waiterrequest' end,
            e.payload->>'reference', nullif(e.payload->>'contact_id','')::uuid, public.crm_label(e.entity, e.status), rk, 1);
    return 'applied';
  end if;
  if rk <= c.status_rank or c.crm_status in ('Completed','Cancelled') then
    update public.crm_records set ignored_events = ignored_events + 1 where entity_id = e.entity_id;
    return 'ignored';
  end if;
  update public.crm_records set crm_status = public.crm_label(e.entity, e.status), status_rank = rk,
    applied_events = applied_events + 1, updated_at = now() where entity_id = e.entity_id;
  return 'applied';
end $$;

create or replace function public.deliver_events() returns int language plpgsql security definer set search_path = '' as $$
declare e record; n int := 0;
begin
  if (select integration_down from public.settings where id = 1) then
    update public.integration_events set attempts = attempts + 1, last_error = 'ALTANFEETHI event endpoint unavailable (timeout) — will retry'
      where delivered_at is null;
    return 0;
  end if;
  for e in select id from public.integration_events where delivered_at is null order by id for update skip locked loop
    perform public.apply_crm_event(e.id);
    update public.integration_events set delivered_at = now(), attempts = attempts + 1, last_error = null where id = e.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.push_event(p_entity text, p_id uuid, p_status text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.integration_events(event_key, entity, entity_id, status, payload)
  values (p_entity || ':' || p_id || ':' || p_status, p_entity, p_id, p_status, p_payload)
  on conflict (event_key) do update set duplicates = public.integration_events.duplicates + 1;
  perform public.deliver_events();
end $$;

-- re-send an already delivered event (duplicate push): it must not change the CRM record
create or replace function public.replay_event(p_event bigint) returns text language plpgsql security definer set search_path = '' as $$
declare res text;
begin
  if not public.is_manager() then raise exception 'not_allowed'; end if;
  update public.integration_events set duplicates = duplicates + 1 where id = p_event;
  res := public.apply_crm_event(p_event);
  return res;
end $$;

create or replace function public.retry_events() returns int language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_manager() then raise exception 'not_allowed'; end if;
  return public.deliver_events();
end $$;

create or replace function public.set_integration_down(p_down boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() <> 'admin' then raise exception 'not_allowed'; end if;
  update public.settings set integration_down = p_down where id = 1;
  if not p_down then perform public.deliver_events(); end if;
end $$;

-- ---------- order status -> events + guest notifications ----------
create or replace function public.order_status_text(s public.order_status) returns text language sql immutable as $$
  select case s when 'pending' then 'created' when 'confirmed' then 'accepted' when 'preparing' then 'in_progress'
    when 'ready' then 'ready' when 'served' then 'delivered' when 'completed' then 'closed' when 'cancelled' then 'cancelled' end
$$;

create or replace function public.trg_order_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare pl jsonb; ref text;
begin
  if new.lounge_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  pl := jsonb_build_object('reference', new.number, 'lounge', (select crm_lounge_id from public.lounges where id = new.lounge_id),
        'table', new.table_label, 'contact_id', new.client_id, 'source', new.source, 'total', new.total);
  if tg_op = 'INSERT' then
    perform public.push_event('order', new.id, 'created', pl);
    if new.status <> 'pending' then perform public.push_event('order', new.id, public.order_status_text(new.status), pl); end if;
  else
    perform public.push_event('order', new.id, public.order_status_text(new.status), pl);
  end if;

  -- guest notifications (app members only; web-link guests follow on the page)
  if tg_op = 'UPDATE' and new.customer_id is not null then
    ref := new.number;
    if new.status = 'preparing' then
      perform public.notify2(new.customer_id, 'جاري تحضير طلبك', 'الطلب ' || ref || ' قيد التحضير', 'Order in progress', 'Order ' || ref || ' is being prepared', '/app/customer/orders', 'guest');
    elsif new.status = 'ready' then
      perform public.notify2(new.customer_id, 'طلبك جاهز ✓', 'الطلب ' || ref || ' جاهز وفي الطريق إليك', 'Order ready ✓', 'Order ' || ref || ' is ready', '/app/customer/orders', 'guest');
    elsif new.status = 'cancelled' then
      perform public.notify2(new.customer_id, 'تم إلغاء الطلب', 'الطلب ' || ref || ' أُلغي' || coalesce(' — ' || new.decline_reason, ''), 'Order cancelled', 'Order ' || ref || ' was cancelled', '/app/customer/orders', 'guest');
    end if;
  end if;
  return new;
end $$;
create trigger orders_events after insert or update of status on public.orders for each row execute function public.trg_order_events();

create or replace function public.trg_wr_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare pl jsonb; st text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  st := case new.status when 'requested' then 'requested' when 'accepted' then 'on_the_way' else new.status::text end;
  pl := jsonb_build_object('reference', new.number, 'lounge', (select crm_lounge_id from public.lounges where id = new.lounge_id),
        'table', (select label from public.dining_tables where id = new.table_id), 'contact_id', new.client_id, 'source', new.source);
  perform public.push_event('waiter_request', new.id, st, pl);
  if new.customer_id is not null then
    if new.status = 'requested' then
      perform public.notify2(new.customer_id, 'تم استلام طلبك للنادل', 'رقم الطلب ' || new.number, 'Waiter call received', 'Request ' || new.number, '/app/customer', 'guest');
    elsif new.status = 'accepted' then
      perform public.notify2(new.customer_id, 'النادل في الطريق إليك', 'الطلب ' || new.number, 'Your waiter is on the way', 'Request ' || new.number, '/app/customer', 'guest');
    elsif new.status = 'completed' then
      perform public.notify2(new.customer_id, 'تمت خدمتك ✓', 'الطلب ' || new.number || ' مكتمل', 'Request completed ✓', 'Request ' || new.number, '/app/customer', 'guest');
    end if;
  end if;
  return new;
end $$;
create trigger wr_events after insert or update of status on public.waiter_requests for each row execute function public.trg_wr_events();

-- ---------- shared order path (app member, web-link guest, waiter, portal) ----------
create or replace function public.resolve_table(p_code text) returns public.dining_tables language plpgsql stable security definer set search_path = '' as $$
declare t public.dining_tables;
begin
  select * into t from public.dining_tables where (code = lower(trim(p_code)) or foodics_id = trim(p_code)) and active;
  if not found then
    select dt.* into t from public.id_mappings m join public.dining_tables dt on dt.id = m.new_id
      where m.entity = 'table' and m.foodics_id = trim(p_code) and dt.active;
  end if;
  if not found then raise exception 'table_not_found'; end if;
  return t;
end $$;

create or replace function public.is_checked_in(p_client uuid, p_lounge uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.checkins where client_id = p_client and lounge_id = p_lounge and checked_out_at is null)
$$;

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
    if p_client is null then raise exception 'guest_not_verified'; end if;
    if not public.is_checked_in(p_client, l.id) then raise exception 'not_checked_in'; end if;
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

  if p_customer is not null then
    perform public.notify2(p_customer, 'تم استلام طلبك', 'رقم الطلب ' || v_order.number, 'Order received', 'Reference ' || v_order.number, '/app/customer/orders', 'guest');
  end if;
  insert into public.audit_log(actor, action, entity, entity_id, details)
  values (auth.uid(), 'create', 'order', v_order.id, jsonb_build_object('number', v_order.number, 'total', v_order.total, 'source', p_source, 'routed', v_routed));
  select * into v_order from public.orders where id = v_order.id;
  return to_jsonb(v_order);
end $$;
revoke execute on function public.create_order_core(jsonb, public.order_channel, public.order_status, uuid, uuid, uuid, text, text, uuid) from public, anon, authenticated;

create or replace function public.place_order(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.app_role := public.my_role(); v_client uuid; v_table uuid := nullif(p->>'table_id','')::uuid; v_ver text;
begin
  if r is null or r not in ('customer','waiter','manager','admin') then raise exception 'not_allowed'; end if;
  if r = 'customer' then
    select id into v_client from public.clients where profile_id = auth.uid();
    return public.create_order_core(p, 'customer', 'pending', v_client, null, auth.uid(), 'app', 'member', v_table);
  end if;
  v_client := nullif(p->>'client_id','')::uuid;
  v_ver := nullif(p->>'verified_by','');
  if r = 'waiter' and v_table is not null and (v_client is null or v_ver not in ('qr','fr')) then raise exception 'guest_not_verified'; end if;
  return public.create_order_core(p, case when r = 'waiter' then 'waiter'::public.order_channel else 'admin' end, 'confirmed',
    v_client, auth.uid(), null, case when r = 'waiter' then 'waiter' else 'portal' end, v_ver, v_table);
end $$;
