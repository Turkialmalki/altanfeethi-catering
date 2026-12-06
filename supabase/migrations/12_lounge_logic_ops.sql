-- Status changes, waiter calls, staff acceptance, guest verification, web link, portal operations, escalations.

create or replace function public.place_order(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.app_role := public.my_role(); v_client uuid; v_table uuid := nullif(p->>'table_id','')::uuid; v_ver text;
begin
  if r is null or r not in ('customer','waiter','manager','admin') then raise exception 'not_allowed'; end if;
  if r = 'customer' then
    select id into v_client from public.clients where profile_id = auth.uid();
    return public.create_order_core(p, 'customer', 'pending', v_client, null, auth.uid(), 'app', 'member', v_table);
  end if;
  v_client := nullif(p->>'client_id','')::uuid;
  v_ver := coalesce(nullif(p->>'verified_by',''), '');
  if r = 'waiter' and v_table is not null and (v_client is null or v_ver not in ('qr','fr')) then raise exception 'guest_not_verified'; end if;
  return public.create_order_core(p, case when r = 'waiter' then 'waiter'::public.order_channel else 'admin' end, 'confirmed',
    v_client, auth.uid(), null, case when r = 'waiter' then 'waiter' else 'portal' end, nullif(v_ver,''), v_table);
end $$;

-- ---------- order status (guest notifications now come from the orders trigger) ----------
create or replace function public.recompute_order_status(p_order uuid) returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; n_total int; n_new int; n_prep int; n_ready int; n_served int; new_status public.order_status;
begin
  select * into o from public.orders where id = p_order;
  if o.status in ('pending','cancelled','completed') then return; end if;
  select count(*) filter (where status <> 'cancelled'), count(*) filter (where status = 'new'),
         count(*) filter (where status = 'preparing'), count(*) filter (where status = 'ready'), count(*) filter (where status = 'served')
    into n_total, n_new, n_prep, n_ready, n_served from public.order_items where order_id = p_order;
  if n_total = 0 then new_status := 'cancelled';
  elsif n_served = n_total then new_status := 'served';
  elsif n_ready + n_served = n_total then new_status := 'ready';
  elsif n_prep + n_ready + n_served > 0 then new_status := 'preparing';
  else new_status := 'confirmed'; end if;
  if new_status <> o.status then
    update public.orders set status = new_status,
      ready_at = case when new_status = 'ready' then now() else ready_at end,
      served_at = case when new_status = 'served' then now() else served_at end
    where id = p_order;
    if new_status = 'ready' then
      perform public.deduct_stock_for_order(p_order);
      perform public.notify2(coalesce(o.assigned_to, o.waiter_id), 'الطلب جاهز للتقديم ✓', 'الطلب ' || o.number || coalesce(' — طاولة ' || o.table_label,''),
        'Order ready to serve ✓', 'Order ' || o.number || coalesce(' — table ' || o.table_label,''), '/app/waiter', 'ready');
      if o.lounge_id is not null and o.assigned_to is null then
        perform public.route_request('order', p_order, o.zone_id, 'reminder', 'جاهز للتقديم — طاولة ' || o.table_label, 'الطلب ' || o.number,
          'Ready to serve — table ' || o.table_label, 'Order ' || o.number);
      end if;
    end if;
  end if;
end $$;

create or replace function public.set_order_status(p_order uuid, p_status public.order_status) returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; r public.app_role := public.my_role();
begin
  if r is null then raise exception 'not_allowed'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found'; end if;
  if r = 'manager' and o.lounge_id is not null and not public.can_manage_terminal(public.terminal_of_lounge(o.lounge_id)) then
    raise exception 'not_allowed_terminal';
  end if;
  if r = 'customer' then
    if not (o.customer_id = auth.uid() and o.status = 'pending' and p_status = 'cancelled') then raise exception 'not_allowed'; end if;
    update public.orders set status = 'cancelled' where id = p_order; return;
  end if;
  if p_status = 'confirmed' then
    if o.status <> 'pending' or r not in ('chef','manager','admin') then raise exception 'invalid_transition'; end if;
    update public.orders set status = 'confirmed' where id = p_order;
    perform public.deduct_stock_for_order(p_order);
  elsif p_status = 'preparing' then
    if r not in ('chef','manager','admin') then raise exception 'not_allowed'; end if;
    update public.order_items set status = 'preparing', started_at = coalesce(started_at, now()) where order_id = p_order and status = 'new';
    perform public.recompute_order_status(p_order);
  elsif p_status = 'ready' then
    if r not in ('chef','manager','admin') then raise exception 'not_allowed'; end if;
    update public.order_items set status = 'ready', ready_at = now(), started_at = coalesce(started_at, now()) where order_id = p_order and status in ('new','preparing');
    perform public.recompute_order_status(p_order);
  elsif p_status = 'served' then
    update public.order_items set status = 'served' where order_id = p_order and status = 'ready';
    if o.assigned_to is null and r = 'waiter' then update public.orders set assigned_to = auth.uid(), accepted_at = now() where id = p_order; end if;
    perform public.recompute_order_status(p_order);
  elsif p_status = 'completed' then
    if o.status not in ('ready','served') then raise exception 'invalid_transition'; end if;
    perform public.deduct_stock_for_order(p_order);
    update public.orders set status = 'completed' where id = p_order;
  elsif p_status = 'cancelled' then
    if r not in ('manager','admin') and not (r = 'chef' and o.status = 'pending') then raise exception 'not_allowed'; end if;
    update public.order_items set status = 'cancelled' where order_id = p_order and status in ('new','preparing');
    update public.orders set status = 'cancelled' where id = p_order;
    perform public.restore_stock_for_order(p_order);
  else
    raise exception 'invalid_transition';
  end if;
  insert into public.audit_log(actor, action, entity, entity_id, details) values (auth.uid(), 'status','order', p_order, jsonb_build_object('from', o.status, 'to', p_status));
end $$;

create or replace function public.decline_order(p_order uuid, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if public.my_role() not in ('chef','manager','admin') then raise exception 'not_allowed'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.status <> 'pending' then raise exception 'invalid_transition'; end if;
  update public.orders set decline_reason = coalesce(nullif(trim(p_reason),''), 'رفض المطبخ') where id = p_order;
  perform public.set_order_status(p_order, 'cancelled');
end $$;

-- ---------- waiter requests ----------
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
  if p_client is null then raise exception 'guest_not_verified'; end if;
  if not public.is_checked_in(p_client, l.id) then raise exception 'not_checked_in'; end if;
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
revoke execute on function public.create_waiter_request_core(uuid, uuid, uuid, text) from public, anon, authenticated;

-- staff accept: the first one keeps it
create or replace function public.accept_request(p_kind text, p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.app_role := public.my_role(); n int; who uuid;
begin
  if r not in ('waiter','manager','admin') then raise exception 'not_allowed'; end if;
  if p_kind = 'order' then
    update public.orders set assigned_to = auth.uid(), accepted_at = now()
      where id = p_id and assigned_to is null and status not in ('served','completed','cancelled');
    get diagnostics n = row_count;
    if n = 0 then select assigned_to into who from public.orders where id = p_id; end if;
  else
    update public.waiter_requests set status = 'accepted', accepted_by = auth.uid(), accepted_at = now()
      where id = p_id and status = 'requested';
    get diagnostics n = row_count;
    if n = 0 then select accepted_by into who from public.waiter_requests where id = p_id; end if;
  end if;
  if n = 0 and who is distinct from auth.uid() then raise exception 'already_taken'; end if;
  update public.request_alerts set accepted_at = now() where kind = p_kind and ref_id = p_id and profile_id = auth.uid() and accepted_at is null;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.complete_waiter_request(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare w public.waiter_requests;
begin
  select * into w from public.waiter_requests where id = p_id for update;
  if w.status <> 'accepted' then raise exception 'invalid_transition'; end if;
  if not (w.accepted_by = auth.uid() or public.is_manager()) then raise exception 'not_allowed'; end if;
  update public.waiter_requests set status = 'completed', completed_at = now() where id = p_id;
end $$;

create or replace function public.cancel_waiter_request(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare w public.waiter_requests;
begin
  select * into w from public.waiter_requests where id = p_id for update;
  if not (w.customer_id = auth.uid() or public.is_manager()) then raise exception 'not_allowed'; end if;
  if w.status not in ('requested','accepted') then raise exception 'invalid_transition'; end if;
  update public.waiter_requests set status = 'cancelled', cancelled_at = now() where id = p_id;
end $$;

-- ---------- member (app) context ----------
create or replace function public.my_lounge() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('checkin_id', ci.id, 'checked_in_at', ci.checked_in_at, 'flight', ci.flight,
    'client_id', c.id, 'client_name', c.name, 'fr_number', c.fr_number, 'tier', c.member_tier,
    'lounge', jsonb_build_object('id', l.id, 'name_ar', l.name_ar, 'name_en', l.name_en, 'provider', l.provider),
    'terminal', jsonb_build_object('name_ar', t.name_ar, 'name_en', t.name_en))
  from public.clients c
  join public.checkins ci on ci.client_id = c.id and ci.checked_out_at is null
  join public.lounges l on l.id = ci.lounge_id
  join public.terminals t on t.id = l.terminal_id
  where c.profile_id = auth.uid()
  limit 1
$$;

-- table info for any signed-in or anonymous caller (NFC / QR / old Foodics code)
create or replace function public.table_info(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.dining_tables; z public.zones; l public.lounges; te public.terminals;
begin
  t := public.resolve_table(p_code);
  select * into z from public.zones where id = t.zone_id;
  select * into l from public.lounges where id = z.lounge_id;
  select * into te from public.terminals where id = l.terminal_id;
  if not l.active or not te.active then raise exception 'lounge_not_found'; end if;
  return jsonb_build_object('table_id', t.id, 'code', t.code, 'label', t.label, 'seats', t.seats,
    'zone', jsonb_build_object('id', z.id, 'name_ar', z.name_ar, 'name_en', z.name_en),
    'lounge', jsonb_build_object('id', l.id, 'name_ar', l.name_ar, 'name_en', l.name_en, 'provider', l.provider),
    'terminal', jsonb_build_object('name_ar', te.name_ar, 'name_en', te.name_en));
end $$;

-- a signed-in member opens a table: same session model as the web link, verified as member
create or replace function public.member_session(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.dining_tables; c public.clients; l uuid; s public.guest_sessions;
begin
  if public.my_role() <> 'customer' then raise exception 'not_allowed'; end if;
  t := public.resolve_table(p_code);
  select z.lounge_id into l from public.zones z where z.id = t.zone_id;
  select * into c from public.clients where profile_id = auth.uid();
  if not public.is_checked_in(c.id, l) then raise exception 'not_checked_in'; end if;
  if (select provider from public.lounges where id = l) <> 'new' then raise exception 'lounge_on_foodics'; end if;
  insert into public.guest_sessions(client_id, table_id, verified_by, source) values (c.id, t.id, 'member', 'app') returning * into s;
  return jsonb_build_object('token', s.token);
end $$;

-- ---------- web link (anonymous guests) ----------
create or replace function public.norm_phone(p text) returns text language sql immutable as $$
  select case when d like '9665%' then '0' || substr(d, 4) when d like '5%' and length(d) = 9 then '0' || d else d end
  from (select regexp_replace(coalesce(p,''), '\D', '', 'g') d) x
$$;

create or replace function public.wl_request_otp(p_code text, p_phone text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ph text := public.norm_phone(p_phone); v_code text; contacts jsonb;
begin
  perform public.table_info(p_code);
  if ph !~ '^05[0-9]{8}$' then raise exception 'invalid_mobile'; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'member', is_member) order by name) into contacts
    from public.clients where public.norm_phone(phone) = ph;
  if contacts is null then raise exception 'contact_not_found'; end if;
  v_code := lpad((floor(random() * 10000))::int::text, 4, '0');
  insert into public.guest_otps(phone, code) values (ph, v_code);
  -- POC: the code is returned so the demo can show it; production sends it by SMS
  return jsonb_build_object('contacts', contacts, 'demo_code', v_code, 'masked', '•••• ' || right(ph, 4));
end $$;

create or replace function public.wl_verify(p_code text, p_phone text, p_client uuid, p_otp text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ph text := public.norm_phone(p_phone); o public.guest_otps; info jsonb; s public.guest_sessions;
begin
  info := public.table_info(p_code);
  select * into o from public.guest_otps where phone = ph and not consumed and expires_at > now() order by created_at desc limit 1;
  if not found or o.code <> trim(p_otp) then raise exception 'invalid_code'; end if;
  if not exists (select 1 from public.clients where id = p_client and public.norm_phone(phone) = ph) then raise exception 'invalid_contact'; end if;
  if info->'lounge'->>'provider' <> 'new' then raise exception 'lounge_on_foodics'; end if;
  if not public.is_checked_in(p_client, (info->'lounge'->>'id')::uuid) then raise exception 'not_checked_in'; end if;
  update public.guest_otps set consumed = true where id = o.id;
  insert into public.guest_sessions(client_id, table_id, verified_by, source) values (p_client, (info->>'table_id')::uuid, 'otp', 'web_link') returning * into s;
  return jsonb_build_object('token', s.token);
end $$;

create or replace function public.session_row(p_token uuid) returns public.guest_sessions language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  select * into s from public.guest_sessions where token = p_token and expires_at > now();
  if not found then raise exception 'session_expired'; end if;
  return s;
end $$;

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
          'table', o.table_label, 'decline_reason', o.decline_reason,
          'items', (select jsonb_agg(jsonb_build_object('name_ar', oi.name_ar, 'name_en', oi.name_en, 'qty', oi.qty, 'status', oi.status)) from public.order_items oi where oi.order_id = o.id)) x
        from public.orders o where o.client_id = c.id and o.lounge_id = (info->'lounge'->>'id')::uuid
          and o.created_at >= coalesce(ci.checked_in_at, now() - interval '1 day') order by o.created_at desc limit 10) q), '[]'),
    'waiter_request', (select jsonb_build_object('id', w.id, 'number', w.number, 'status', w.status, 'created_at', w.created_at,
          'accepted_at', w.accepted_at, 'completed_at', w.completed_at, 'waiter', (select full_name from public.profiles where id = w.accepted_by))
        from public.waiter_requests w where w.client_id = c.id and w.created_at >= coalesce(ci.checked_in_at, now() - interval '1 day')
        order by w.created_at desc limit 1));
end $$;

create or replace function public.wl_menu(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.session_row(p_token);
  return jsonb_build_object(
    'cache_seconds', (select menu_cache_seconds from public.settings where id = 1),
    'categories', (select jsonb_agg(jsonb_build_object('id', id, 'name_ar', name_ar, 'name_en', name_en, 'icon', icon) order by sort) from public.menu_categories),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'category_id', m.category_id, 'name_ar', m.name_ar, 'name_en', m.name_en,
        'desc_ar', m.desc_ar, 'desc_en', m.desc_en, 'price', m.price, 'image_url', m.image_url, 'allergens', m.allergens, 'tags', m.tags,
        'prep_minutes', m.prep_minutes, 'calories', m.calories, 'featured', m.featured, 'left', a.portions_left,
        'modifiers', (select coalesce(jsonb_agg(jsonb_build_object('id', md.id, 'name_ar', md.name_ar, 'name_en', md.name_en, 'price_delta', md.price_delta)), '[]') from public.modifiers md where md.menu_item_id = m.id))
        order by m.featured desc, m.name_ar), '[]')
      from public.menu_items m left join public.menu_availability() a on a.menu_item_id = m.id
      where m.available and coalesce(a.portions_left, 1) > 0));
end $$;

create or replace function public.wl_place_order(p_token uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions; prof uuid;
begin
  s := public.session_row(p_token);
  if s.verified_by = 'member' then select profile_id into prof from public.clients where id = s.client_id; end if;
  return public.create_order_core(p, 'customer', 'pending', s.client_id, null, prof, s.source, s.verified_by, s.table_id);
end $$;

create or replace function public.wl_cancel_order(p_token uuid, p_order uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  s := public.session_row(p_token);
  update public.orders set status = 'cancelled', decline_reason = 'ألغاه الضيف' where id = p_order and client_id = s.client_id and status = 'pending';
  if not found then raise exception 'invalid_transition'; end if;
end $$;

create or replace function public.wl_call_waiter(p_token uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions; prof uuid;
begin
  s := public.session_row(p_token);
  if s.verified_by = 'member' then select profile_id into prof from public.clients where id = s.client_id; end if;
  return public.create_waiter_request_core(s.table_id, s.client_id, prof, s.source);
end $$;

create or replace function public.wl_cancel_waiter(p_token uuid, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  s := public.session_row(p_token);
  update public.waiter_requests set status = 'cancelled', cancelled_at = now() where id = p_id and client_id = s.client_id and status in ('requested','accepted');
  if not found then raise exception 'invalid_transition'; end if;
end $$;

grant execute on function public.table_info(text), public.wl_request_otp(text, text), public.wl_verify(text, text, uuid, text),
  public.wl_state(uuid), public.wl_menu(uuid), public.wl_place_order(uuid, jsonb), public.wl_cancel_order(uuid, uuid),
  public.wl_call_waiter(uuid), public.wl_cancel_waiter(uuid, uuid) to anon, authenticated;

-- ---------- waiter: shift context and guest verification ----------
create or replace function public.my_shift() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'on_shift', cur.id is not null,
    'shift', case when cur.id is not null then jsonb_build_object('id', cur.id, 'starts_at', cur.starts_at, 'ends_at', cur.ends_at) end,
    'next', (select jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at) from public.shifts s
             where s.profile_id = auth.uid() and s.starts_at > now() and s.status in ('scheduled','open') order by s.starts_at limit 1),
    'zones', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'name_ar', z.name_ar, 'name_en', z.name_en, 'lounge_ar', l.name_ar, 'lounge_en', l.name_en,
        'tables', (select jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label, 'seats', t.seats, 'code', t.code) order by t.label) from public.dining_tables t where t.zone_id = z.id and t.active)) order by z.sort)
      from public.shift_zones sz join public.zones z on z.id = sz.zone_id join public.lounges l on l.id = z.lounge_id where sz.shift_id = cur.id), '[]'))
  from (select null) x
  left join lateral (select s.* from public.shifts s where s.profile_id = auth.uid() and s.status in ('scheduled','open')
                     and now() >= s.starts_at and now() < s.ends_at order by s.starts_at limit 1) cur on true
$$;

create or replace function public.verify_guest(p_table uuid, p_method text, p_value text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v text := upper(trim(coalesce(p_value,''))); c public.clients; l uuid;
begin
  if not public.is_staff() then raise exception 'not_allowed'; end if;
  if p_method = 'qr' then
    if v like 'ALTANFEETHI:%' then v := substr(v, 13); else raise exception 'invalid_membership_qr'; end if;
  end if;
  select * into c from public.clients where upper(fr_number) = v;
  if not found then
    if p_method = 'qr' then raise exception 'invalid_membership_qr'; else raise exception 'fr_not_found'; end if;
  end if;
  select z.lounge_id into l from public.dining_tables t join public.zones z on z.id = t.zone_id where t.id = p_table;
  if not public.is_checked_in(c.id, l) then raise exception 'not_checked_in'; end if;
  return jsonb_build_object('client_id', c.id, 'name', c.name, 'fr_number', c.fr_number, 'tier', c.member_tier, 'member', c.is_member, 'method', p_method);
end $$;

-- ---------- Catering Portal operations ----------
create or replace function public.issue_table_code(p_table uuid) returns text language plpgsql security definer set search_path = '' as $$
declare t public.dining_tables; v text;
begin
  select * into t from public.dining_tables where id = p_table;
  if not public.can_manage_terminal(public.terminal_of_zone(t.zone_id)) then raise exception 'not_allowed_terminal'; end if;
  v := lower(substr(md5(gen_random_uuid()::text), 1, 8));
  update public.dining_tables set code = v, code_issued_at = now() where id = p_table;
  return v;
end $$;

create or replace function public.set_lounge_provider(p_lounge uuid, p_provider text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_terminal(public.terminal_of_lounge(p_lounge)) then raise exception 'not_allowed_terminal'; end if;
  update public.lounges set provider = p_provider where id = p_lounge;
end $$;

create or replace function public.checkin_guest(p_client uuid, p_lounge uuid, p_flight text) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not public.can_manage_terminal(public.terminal_of_lounge(p_lounge)) then raise exception 'not_allowed_terminal'; end if;
  update public.checkins set checked_out_at = now() where client_id = p_client and checked_out_at is null;
  insert into public.checkins(client_id, lounge_id, flight) values (p_client, p_lounge, nullif(p_flight,'')) returning id into v;
  return v;
end $$;

create or replace function public.checkout_guest(p_checkin uuid) returns void language plpgsql security definer set search_path = '' as $$
declare ci public.checkins;
begin
  select * into ci from public.checkins where id = p_checkin;
  if not public.can_manage_terminal(public.terminal_of_lounge(ci.lounge_id)) then raise exception 'not_allowed_terminal'; end if;
  update public.checkins set checked_out_at = now() where id = p_checkin and checked_out_at is null;
end $$;

create or replace function public.assign_shift(p_profile uuid, p_starts timestamptz, p_ends timestamptz, p_zones uuid[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare z uuid; v uuid;
begin
  if p_ends <= p_starts then raise exception 'invalid_shift_time'; end if;
  if coalesce(array_length(p_zones,1),0) = 0 then raise exception 'zones_required'; end if;
  foreach z in array p_zones loop
    if not public.can_manage_terminal(public.terminal_of_zone(z)) then raise exception 'not_allowed_terminal'; end if;
  end loop;
  if not exists (select 1 from public.profiles where id = p_profile and role = 'waiter' and active) then raise exception 'waiter_inactive'; end if;
  insert into public.shifts(profile_id, role_label, starts_at, ends_at, status) values (p_profile, 'نادل', p_starts, p_ends, 'scheduled') returning id into v;
  insert into public.shift_zones(shift_id, zone_id) select v, unnest(p_zones);
  perform public.notify2(p_profile, 'وردية جديدة', to_char(p_starts at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') || ' → ' || to_char(p_ends at time zone 'Asia/Riyadh', 'HH24:MI'),
    'New shift', to_char(p_starts at time zone 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI'), '/app/waiter', 'shift');
  return v;
end $$;

create or replace function public.open_orders_checked_out() returns setof public.orders language sql stable security definer set search_path = '' as $$
  select o.* from public.orders o
  where o.lounge_id is not null and o.status not in ('served','completed','cancelled')
    and public.can_manage_terminal(public.terminal_of_lounge(o.lounge_id))
    and o.client_id is not null and not public.is_checked_in(o.client_id, o.lounge_id)
  order by o.created_at
$$;

-- ---------- escalations, reminders and shift hand-over (runs every minute) ----------
create or replace function public.run_escalations() returns jsonb language plpgsql security definer set search_path = '' as $$
declare st public.settings; o record; w record; admins uuid[]; now_w uuid[]; n_orders int := 0; n_rem int := 0; n_esc int := 0; n_hand int := 0;
begin
  select * into st from public.settings where id = 1;
  -- orders not completed 45 minutes after they were placed
  for o in select * from public.orders where lounge_id is not null and escalated_at is null
             and status not in ('served','completed','cancelled') and created_at < now() - make_interval(mins => st.order_escalate_min) loop
    select array_agg(x) into admins from public.terminal_admin_ids(public.terminal_of_lounge(o.lounge_id)) x;
    perform public.alert_staff('order', o.id, admins, 'escalation', '⏱️ طلب متأخر — ' || o.number,
      'طاولة ' || coalesce(o.table_label,'') || ' · لم يكتمل بعد ' || st.order_escalate_min || ' دقيقة',
      '⏱️ Late order — ' || o.number, 'Table ' || coalesce(o.table_label,'') || ' · not completed after ' || st.order_escalate_min || ' min', '/admin/service');
    update public.orders set escalated_at = now() where id = o.id;
    n_orders := n_orders + 1;
  end loop;

  -- waiter calls: reminder to the same zone waiters, then escalation to the catering admin
  for w in select wr.*, t.label from public.waiter_requests wr join public.dining_tables t on t.id = wr.table_id where wr.status = 'requested' loop
    if w.reminded_at is null and w.created_at < now() - make_interval(mins => st.waiter_reminder_min) then
      select array_agg(x) into now_w from public.zone_waiters_on_shift(w.zone_id) x;
      perform public.alert_staff('waiter_request', w.id, now_w, 'reminder', '🔁 تذكير: نداء نادل — طاولة ' || w.label, w.number,
        '🔁 Reminder: waiter call — table ' || w.label, w.number, '/app/waiter');
      update public.waiter_requests set reminded_at = now() where id = w.id;
      n_rem := n_rem + 1;
    end if;
    if w.escalated_at is null and w.created_at < now() - make_interval(mins => st.waiter_escalate_min) then
      select array_agg(x) into admins from public.terminal_admin_ids(public.terminal_of_lounge(w.lounge_id)) x;
      perform public.alert_staff('waiter_request', w.id, admins, 'escalation', '⚠️ نداء نادل بلا استجابة — طاولة ' || w.label,
        w.number || ' · منذ ' || st.waiter_escalate_min || ' دقائق', '⚠️ Unanswered waiter call — table ' || w.label, w.number, '/admin/service');
      update public.waiter_requests set escalated_at = now() where id = w.id;
      n_esc := n_esc + 1;
    end if;
  end loop;

  -- shift ended with unaccepted requests: hand over to the waiters now on shift, or to the catering admin
  for w in
    select 'waiter_request'::text kind, wr.id, wr.zone_id, wr.lounge_id, wr.number, t.label from public.waiter_requests wr join public.dining_tables t on t.id = wr.table_id where wr.status = 'requested'
    union all
    select 'order'::text, o2.id, o2.zone_id, o2.lounge_id, o2.number, o2.table_label from public.orders o2
      where o2.lounge_id is not null and o2.assigned_to is null and o2.status not in ('served','completed','cancelled')
  loop
    select array_agg(x) into now_w from public.zone_waiters_on_shift(w.zone_id) x;
    if coalesce(array_length(now_w,1),0) > 0 then
      select array_agg(x) into now_w from unnest(now_w) x
        where not exists (select 1 from public.request_alerts ra where ra.kind = w.kind and ra.ref_id = w.id and ra.profile_id = x);
      if coalesce(array_length(now_w,1),0) > 0 then
        perform public.alert_staff(w.kind, w.id, now_w, 'handover', '↪️ محوّل من الوردية السابقة — طاولة ' || w.label, w.number,
          '↪️ Handed over from previous shift — table ' || w.label, w.number, '/app/waiter');
        n_hand := n_hand + 1;
      end if;
    elsif not exists (select 1 from public.request_alerts ra join public.profiles p on p.id = ra.profile_id
                      where ra.kind = w.kind and ra.ref_id = w.id and p.role in ('admin','manager')) then
      select array_agg(x) into admins from public.terminal_admin_ids(public.terminal_of_lounge(w.lounge_id)) x;
      perform public.alert_staff(w.kind, w.id, admins, 'handover', '↪️ انتهت الوردية ولا يوجد نادل — طاولة ' || w.label, w.number,
        '↪️ Shift ended, no waiter on shift — table ' || w.label, w.number, '/admin/service');
      n_hand := n_hand + 1;
    end if;
  end loop;
  return jsonb_build_object('orders_escalated', n_orders, 'calls_reminded', n_rem, 'calls_escalated', n_esc, 'handed_over', n_hand);
end $$;
