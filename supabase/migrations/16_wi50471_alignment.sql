-- Alignment with PBI 50471 (3 Dec 2026): HAYAK escalations, 10-minute waiter-call rule, kitchen accepts every order,
-- Delivered closes the order, guest notifications driven by the ALTANFEETHI side (no duplicates), signed events with
-- rotatable keys, menu-change events, data-warehouse feed, Foodics fully retired, terminal = CRM lounge, OTP rules.

update public.settings set waiter_reminder_min = 5, waiter_escalate_min = 10, order_escalate_min = 45 where id = 1;
update public.lounges set provider = 'new';
alter table public.dining_tables add column if not exists name_ar text, add column if not exists name_en text;
update public.dining_tables set name_ar = coalesce(name_ar, 'طاولة ' || label), name_en = coalesce(name_en, 'Table ' || label);
alter table public.modifiers add column if not exists active boolean not null default true;
alter table public.terminals add column if not exists crm_lounge_id text;
update public.terminals t set crm_lounge_id = (select l.crm_lounge_id from public.lounges l where l.terminal_id = t.id order by l.code limit 1);

-- ---------- terminal = CRM lounge (one lounge record per terminal, kept in step) ----------
create or replace function public.trg_terminal_lounge() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lounges(terminal_id, code, name_ar, name_en, crm_lounge_id, active)
    values (new.id, new.code, new.name_ar, new.name_en, new.crm_lounge_id, new.active) on conflict (code) do nothing;
  else
    update public.lounges set name_ar = new.name_ar, name_en = new.name_en, crm_lounge_id = new.crm_lounge_id, active = new.active where terminal_id = new.id;
  end if;
  return new;
end $$;
create trigger terminals_lounge after insert or update of name_ar, name_en, crm_lounge_id, active on public.terminals for each row execute function public.trg_terminal_lounge();

-- ---------- HAYAK escalation cases (terminal manager, existing HAYAK SLA) ----------
insert into public.doc_counters(doc, prefix, last_value) values ('hayak', 'HYK-', 7000) on conflict do nothing;
create table public.hayak_cases (
  id uuid primary key default gen_random_uuid(),
  case_number text not null,
  terminal_id uuid references public.terminals(id),
  kind text not null check (kind in ('order','waiter_request')),
  ref_id uuid not null,
  reference text,
  table_label text,
  reason text not null check (reason in ('order_not_completed_45','call_not_completed_10','no_waiter_on_shift','shift_ended_no_waiter')),
  assigned_to text not null default 'Terminal manager',
  sla text not null default 'Existing HAYAK hierarchy',
  status text not null default 'open',
  created_at timestamptz not null default now(),
  unique (kind, ref_id, reason)
);
alter table public.hayak_cases enable row level security;
create policy hc_read on public.hayak_cases for select using ((select public.is_manager()) and (select public.can_see_terminal(terminal_id)));
alter publication supabase_realtime add table public.hayak_cases;

-- alerts no longer push anything themselves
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

-- escalate to the terminal manager on HAYAK; the catering admin only receives a notification of the escalation
create or replace function public.escalate_to_hayak(p_kind text, p_ref uuid, p_reason text) returns text language plpgsql security definer set search_path = '' as $$
declare ref text; tbl text; lounge uuid; term uuid; c public.hayak_cases; admins uuid[];
  why_ar text := case p_reason when 'order_not_completed_45' then 'طلب لم يكتمل بعد 45 دقيقة' when 'call_not_completed_10' then 'نداء نادل لم يكتمل بعد 10 دقائق'
    when 'no_waiter_on_shift' then 'لا يوجد نادل مناوب للمنطقة' else 'انتهت الوردية ولا يوجد نادل' end;
  why_en text := case p_reason when 'order_not_completed_45' then 'Order not completed after 45 min' when 'call_not_completed_10' then 'Waiter call not completed after 10 min'
    when 'no_waiter_on_shift' then 'No waiter on shift for the zone' else 'Shift ended, no waiter on shift' end;
begin
  if p_kind = 'order' then select number, table_label, lounge_id into ref, tbl, lounge from public.orders where id = p_ref;
  else select w.number, t.label, w.lounge_id into ref, tbl, lounge from public.waiter_requests w join public.dining_tables t on t.id = w.table_id where w.id = p_ref; end if;
  term := public.terminal_of_lounge(lounge);
  insert into public.hayak_cases(case_number, terminal_id, kind, ref_id, reference, table_label, reason)
  values (public.next_doc_number('hayak'), term, p_kind, p_ref, ref, tbl, p_reason)
  on conflict (kind, ref_id, reason) do nothing returning * into c;
  if c.id is null then return null; end if;
  perform public.push_event('hayak_escalation', c.id, 'raised', jsonb_build_object('reference', c.case_number, 'request', ref, 'kind', p_kind,
    'reason', p_reason, 'table', tbl, 'lounge', (select crm_lounge_id from public.lounges where id = lounge), 'assigned_to', 'Terminal manager'));
  select array_agg(x) into admins from public.terminal_admin_ids(term) x;
  perform public.alert_staff(p_kind, p_ref, admins, 'escalation',
    '⚠️ تصعيد إلى HAYAK — ' || c.case_number, why_ar || ' · ' || ref || coalesce(' · طاولة ' || tbl, ''),
    '⚠️ Escalated to HAYAK — ' || c.case_number, why_en || ' · ' || ref || coalesce(' · table ' || tbl, ''), '/admin/service');
  return c.case_number;
end $$;

-- new request: on-shift zone waiters, otherwise escalate to HAYAK
create or replace function public.route_request(p_kind text, p_ref uuid, p_zone uuid, p_reason text,
  p_title_ar text, p_body_ar text, p_title_en text, p_body_en text)
returns text language plpgsql security definer set search_path = '' as $$
declare w uuid[];
begin
  select array_agg(x) into w from public.zone_waiters_on_shift(p_zone) x;
  if coalesce(array_length(w, 1), 0) > 0 then
    perform public.alert_staff(p_kind, p_ref, w, p_reason, p_title_ar, p_body_ar, p_title_en, p_body_en, '/app/waiter');
    return 'zone';
  end if;
  if p_reason = 'new' then perform public.escalate_to_hayak(p_kind, p_ref, 'no_waiter_on_shift'); return 'hayak'; end if;
  return 'none';
end $$;
update public.waiter_requests set routed_to = 'hayak' where routed_to = 'admin';

-- every minute: order 45-min rule, waiter-call reminders and 10-min rule, shift hand-over
create or replace function public.run_escalations() returns jsonb language plpgsql security definer set search_path = '' as $$
declare st public.settings; o record; w record; now_w uuid[]; rec uuid[]; n_o int := 0; n_r int := 0; n_e int := 0; n_h int := 0;
begin
  select * into st from public.settings where id = 1;
  for o in select id from public.orders where lounge_id is not null and escalated_at is null
             and status not in ('served','completed','cancelled') and created_at < now() - make_interval(mins => st.order_escalate_min) loop
    perform public.escalate_to_hayak('order', o.id, 'order_not_completed_45');
    update public.orders set escalated_at = now() where id = o.id; n_o := n_o + 1;
  end loop;

  for w in select wr.*, t.label from public.waiter_requests wr join public.dining_tables t on t.id = wr.table_id
           where wr.status in ('requested','accepted','on_the_way') loop
    if w.reminded_at is null and w.created_at < now() - make_interval(mins => st.waiter_reminder_min) then
      if w.accepted_by is not null then rec := array[w.accepted_by];
      else select array_agg(x) into rec from public.zone_waiters_on_shift(w.zone_id) x; end if;
      if coalesce(array_length(rec,1),0) > 0 then
        perform public.alert_staff('waiter_request', w.id, rec, 'reminder', '🔁 تذكير: نداء نادل لم يكتمل — طاولة ' || w.label, w.number,
          '🔁 Reminder: waiter call not completed — table ' || w.label, w.number, '/app/waiter');
      end if;
      update public.waiter_requests set reminded_at = now() where id = w.id; n_r := n_r + 1;
    end if;
    if w.escalated_at is null and w.created_at < now() - make_interval(mins => st.waiter_escalate_min) then
      perform public.escalate_to_hayak('waiter_request', w.id, 'call_not_completed_10');
      update public.waiter_requests set escalated_at = now() where id = w.id; n_e := n_e + 1;
    end if;
  end loop;

  for w in
    select 'waiter_request'::text kind, wr.id, wr.zone_id, wr.number, t.label from public.waiter_requests wr join public.dining_tables t on t.id = wr.table_id where wr.status = 'requested'
    union all
    select 'order'::text, o2.id, o2.zone_id, o2.number, o2.table_label from public.orders o2
      where o2.lounge_id is not null and o2.assigned_to is null and o2.status not in ('served','completed','cancelled')
  loop
    select array_agg(x) into now_w from public.zone_waiters_on_shift(w.zone_id) x;
    if coalesce(array_length(now_w,1),0) > 0 then
      select array_agg(x) into now_w from unnest(now_w) x
        where not exists (select 1 from public.request_alerts ra where ra.kind = w.kind and ra.ref_id = w.id and ra.profile_id = x);
      if coalesce(array_length(now_w,1),0) > 0 then
        perform public.alert_staff(w.kind, w.id, now_w, 'handover', '↪️ محوّل من الوردية السابقة — طاولة ' || w.label, w.number,
          '↪️ Handed over from the previous shift — table ' || w.label, w.number, '/app/waiter');
        n_h := n_h + 1;
      end if;
    elsif exists (select 1 from public.request_alerts ra join public.profiles p on p.id = ra.profile_id where ra.kind = w.kind and ra.ref_id = w.id and p.role = 'waiter') then
      if public.escalate_to_hayak(w.kind, w.id, 'shift_ended_no_waiter') is not null then n_h := n_h + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('orders_escalated', n_o, 'calls_reminded', n_r, 'calls_escalated', n_e, 'handed_over_or_escalated', n_h);
end $$;
create or replace function public.remind_open_calls() returns int language sql as $$ select 0 $$;  -- merged into run_escalations

-- ---------- kitchen accepts or declines every lounge order (waiter orders too); Delivered closes the order ----------
create or replace function public.place_order(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.app_role := public.my_role(); v_client uuid; v_table uuid := nullif(p->>'table_id','')::uuid; v_ver text;
begin
  if r is null or r not in ('customer','waiter','manager','admin') then raise exception 'not_allowed'; end if;
  perform public.check_lounge_lines(v_table, p);
  if r = 'customer' then
    select id into v_client from public.clients where profile_id = auth.uid();
    return public.create_order_core(p, 'customer', 'pending', v_client, null, auth.uid(), 'app', 'member', v_table);
  end if;
  v_client := nullif(p->>'client_id','')::uuid;
  v_ver := coalesce(nullif(p->>'verified_by',''), '');
  if r = 'waiter' and v_table is not null and (v_client is null or v_ver not in ('qr','fr')) then raise exception 'guest_not_verified'; end if;
  return public.create_order_core(p, case when r = 'waiter' then 'waiter'::public.order_channel else 'admin' end,
    case when v_table is not null then 'pending'::public.order_status else 'confirmed' end,
    v_client, auth.uid(), (select profile_id from public.clients where id = v_client), case when r = 'waiter' then 'waiter' else 'portal' end, nullif(v_ver,''), v_table);
end $$;

create or replace function public.set_order_status(p_order uuid, p_status public.order_status) returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; r public.app_role := public.my_role();
begin
  if r is null then raise exception 'not_allowed'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found'; end if;
  if r = 'manager' and o.lounge_id is not null and not public.can_manage_terminal(public.terminal_of_lounge(o.lounge_id)) then raise exception 'not_allowed_terminal'; end if;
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
    if o.status = 'pending' then raise exception 'invalid_transition'; end if;
    update public.order_items set status = 'preparing', started_at = coalesce(started_at, now()) where order_id = p_order and status = 'new';
    perform public.recompute_order_status(p_order);
  elsif p_status = 'ready' then
    if r not in ('chef','manager','admin') then raise exception 'not_allowed'; end if;
    if o.status = 'pending' then raise exception 'invalid_transition'; end if;
    update public.order_items set status = 'ready', ready_at = now(), started_at = coalesce(started_at, now()) where order_id = p_order and status in ('new','preparing');
    perform public.recompute_order_status(p_order);
  elsif p_status = 'served' then
    if o.status <> 'ready' then raise exception 'invalid_transition'; end if;
    if o.lounge_id is not null and r = 'waiter' and o.assigned_to is distinct from auth.uid() then raise exception 'already_taken'; end if;
    update public.order_items set status = 'served' where order_id = p_order and status = 'ready';
    perform public.recompute_order_status(p_order);
    if o.lounge_id is not null then update public.orders set status = 'completed' where id = p_order and status = 'served'; end if;  -- Delivered -> closed, booking Completed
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

-- ---------- guest notifications come from the ALTANFEETHI side when an event is applied (never twice) ----------
create or replace function public.guest_notify(p_entity text, p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare cust uuid; ref text; t_ar text := 'تحديث بشأن طلب الطعام الخاص بك'; t_en text := 'Update on your food order';
begin
  if current_setting('app.migrating', true) = 'on' then return; end if;
  if p_entity = 'order' then
    select customer_id, number into cust, ref from public.orders where id = p_id;
    if cust is null then return; end if;   -- web-link guests: status on the web page only
    if p_status = 'created' then perform public.notify2(cust, t_ar, 'تم استلام طلبك. رقم الطلب ' || ref, t_en, 'Your order was received. Reference ' || ref, '/app/customer', 'guest');
    elsif p_status = 'in_progress' then perform public.notify2(cust, t_ar, 'طلبك قيد التنفيذ.', t_en, 'Your order is in progress.', '/app/customer', 'guest');
    elsif p_status = 'ready' then perform public.notify2(cust, t_ar, 'طلبك جاهز.', t_en, 'Your order is ready.', '/app/customer', 'guest');
    elsif p_status = 'cancelled' then perform public.notify2(cust, t_ar, 'لقد تم إلغاء طلبك.', t_en, 'Your order has been cancelled.', '/app/customer', 'guest');
    end if;
  elsif p_entity = 'waiter_request' then
    select customer_id, number into cust, ref from public.waiter_requests where id = p_id;
    if cust is null then return; end if;
    if p_status = 'requested' then perform public.notify2(cust, 'طلب النادل', 'تم استلام طلبك ' || ref || '. يرجى الانتظار بضع دقائق وسيكون النادل في خدمتك.', 'Waiter request', 'Request ' || ref || ' received. Please wait a few minutes and a waiter will be there for you.', '/app/customer', 'guest');
    elsif p_status = 'on_the_way' then perform public.notify2(cust, 'طلب النادل', 'النادل في الطريق إليك.', 'Waiter request', 'Your waiter is on the way.', '/app/customer', 'guest');
    elsif p_status = 'completed' then perform public.notify2(cust, 'طلب النادل', 'تم إكمال طلبك.', 'Waiter request', 'Your request is completed.', '/app/customer', 'guest');
    end if;
  end if;
end $$;

create or replace function public.trg_order_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare pl jsonb;
begin
  if new.lounge_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  pl := jsonb_build_object('reference', new.number, 'lounge', (select crm_lounge_id from public.lounges where id = new.lounge_id),
        'table', new.table_label, 'contact_id', new.client_id, 'source', new.source, 'total', new.total);
  if tg_op = 'INSERT' then
    perform public.push_event('order', new.id, 'created', pl);
    if new.status <> 'pending' then perform public.push_event('order', new.id, public.order_status_text(new.status), pl); end if;
  else
    if new.status = 'completed' and old.status not in ('served') then perform public.push_event('order', new.id, 'delivered', pl); end if;
    perform public.push_event('order', new.id, public.order_status_text(new.status), pl);
  end if;
  return new;
end $$;

create or replace function public.trg_wr_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare pl jsonb;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  pl := jsonb_build_object('reference', new.number, 'lounge', (select crm_lounge_id from public.lounges where id = new.lounge_id),
        'table', (select label from public.dining_tables where id = new.table_id), 'contact_id', new.client_id, 'source', new.source);
  perform public.push_event('waiter_request', new.id, new.status::text, pl);
  return new;
end $$;

-- the order 'created' confirmation is now sent by guest_notify (remove the direct one in create_order_core)
do $$
declare src text;
begin
  select pg_get_functiondef('public.create_order_core(jsonb, public.order_channel, public.order_status, uuid, uuid, uuid, text, text, uuid)'::regprocedure) into src;
  src := replace(src, $r$  if p_customer is not null then
    perform public.notify2(p_customer, 'تم استلام طلبك', 'رقم الطلب ' || v_order.number, 'Order received', 'Reference ' || v_order.number, '/app/customer/orders', 'guest');
  end if;
$r$, '');
  execute src;
end $$;

-- ---------- signed events with rotatable keys ----------
create table public.integration_keys (
  version int primary key,
  secret text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  retired_at timestamptz
);
alter table public.integration_keys enable row level security;   -- no policies: the secret is never readable by clients
insert into public.integration_keys(version, secret) values (1, encode(extensions.gen_random_bytes(32), 'hex'));
alter table public.integration_events add column if not exists key_version int, add column if not exists signature text;

create or replace function public.sign_payload(p_key int, p_body text) returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(p_body, (select secret from public.integration_keys where version = p_key), 'sha256'), 'hex')
$$;
revoke execute on function public.sign_payload(int, text) from public, anon, authenticated;

create or replace function public.push_event(p_entity text, p_id uuid, p_status text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare k int := (select max(version) from public.integration_keys where active); key text := p_entity || ':' || p_id || ':' || p_status;
begin
  insert into public.integration_events(event_key, entity, entity_id, status, payload, key_version, signature)
  values (key, p_entity, p_id, p_status, p_payload, k, public.sign_payload(k, key || p_payload::text))
  on conflict (event_key) do update set duplicates = public.integration_events.duplicates + 1;
  perform public.deliver_events();
end $$;

-- ALTANFEETHI side: verify the signature, apply once, then notify the guest
create or replace function public.apply_crm_event(p_event bigint) returns text language plpgsql security definer set search_path = '' as $$
declare e public.integration_events; c public.crm_records; rk int; lines jsonb;
begin
  select * into e from public.integration_events where id = p_event;
  if e.signature is not null and e.signature <> public.sign_payload(e.key_version, e.event_key || e.payload::text) then
    update public.integration_events set last_error = 'signature_invalid' where id = p_event;
    return 'rejected';
  end if;
  rk := public.event_rank(e.entity, e.status);
  select * into c from public.crm_records where entity_id = e.entity_id for update;
  if not found then
    if e.entity = 'order' then
      select jsonb_agg(jsonb_build_object('product', coalesce((select foodics_id from public.id_mappings m where m.entity = 'product' and m.new_id = oi.menu_item_id limit 1), oi.menu_item_id::text), 'qty', oi.qty))
        into lines from public.order_items oi where oi.order_id = e.entity_id;
    end if;
    insert into public.crm_records(entity_id, entity, crm_entity, reference, contact_id, crm_status, status_rank, applied_events, lines)
    values (e.entity_id, e.entity,
            case e.entity when 'order' then 'ntw_externalbooking (type 14)' when 'waiter_request' then 'ntw_waiterrequest' when 'menu' then 'menu cache' else 'HAYAK escalation case' end,
            e.payload->>'reference', nullif(e.payload->>'contact_id','')::uuid, public.crm_label(e.entity, e.status), rk, 1, lines);
    perform public.guest_notify(e.entity, e.entity_id, e.status);
    return 'applied';
  end if;
  if rk <= c.status_rank or c.crm_status in ('Completed','Cancelled') then
    update public.crm_records set ignored_events = ignored_events + 1 where entity_id = e.entity_id;
    return 'ignored';
  end if;
  update public.crm_records set crm_status = public.crm_label(e.entity, e.status), status_rank = rk,
    applied_events = applied_events + 1, updated_at = now() where entity_id = e.entity_id;
  perform public.guest_notify(e.entity, e.entity_id, e.status);
  return 'applied';
end $$;
alter table public.crm_records add column if not exists lines jsonb;

create or replace function public.rotate_integration_key() returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if public.my_role() <> 'admin' then raise exception 'not_allowed'; end if;
  select coalesce(max(version),0) + 1 into v from public.integration_keys;
  update public.integration_keys set active = false, retired_at = now() where active;
  insert into public.integration_keys(version, secret) values (v, encode(extensions.gen_random_bytes(32), 'hex'));
  insert into public.audit_log(actor, action, entity, details) values (auth.uid(), 'rotate', 'integration_keys', jsonb_build_object('new_version', v));
  return v;
end $$;
create or replace function public.integration_key_info() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('active_version', (select max(version) from public.integration_keys where active),
    'rotated_at', (select max(created_at) from public.integration_keys), 'versions', (select count(*) from public.integration_keys))
  where public.is_manager()
$$;

-- ---------- menu-change event (clears the ALTANFEETHI menu cache) ----------
create or replace function public.trg_menu_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.push_event('menu', gen_random_uuid(), 'changed', jsonb_build_object('reference', tg_table_name, 'at', now()));
  return null;
end $$;
create trigger menu_items_changed after insert or update or delete on public.menu_items for each statement execute function public.trg_menu_changed();
create trigger menu_categories_changed after insert or update or delete on public.menu_categories for each statement execute function public.trg_menu_changed();
create trigger modifiers_changed after insert or update or delete on public.modifiers for each statement execute function public.trg_menu_changed();
create trigger lounge_menu_changed after insert or update or delete on public.lounge_menu for each statement execute function public.trg_menu_changed();

-- inactive modifiers are not offered
create or replace function public.wl_menu(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions; l uuid;
begin
  s := public.session_row(p_token);
  select z.lounge_id into l from public.dining_tables t join public.zones z on z.id = t.zone_id where t.id = s.table_id;
  return jsonb_build_object(
    'cache_seconds', (select menu_cache_seconds from public.settings where id = 1),
    'categories', (select jsonb_agg(jsonb_build_object('id', id, 'name_ar', name_ar, 'name_en', name_en, 'icon', icon) order by sort) from public.menu_categories where active),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'category_id', m.category_id, 'name_ar', m.name_ar, 'name_en', m.name_en,
        'desc_ar', m.desc_ar, 'desc_en', m.desc_en, 'price', m.price, 'image_url', m.image_url, 'allergens', m.allergens, 'tags', m.tags, 'station', m.station,
        'prep_minutes', m.prep_minutes, 'calories', m.calories, 'featured', m.featured,
        'left', least(coalesce(a.portions_left, 999), coalesce(lm.stock_qty, 999)),
        'modifiers', (select coalesce(jsonb_agg(jsonb_build_object('id', md.id, 'name_ar', md.name_ar, 'name_en', md.name_en, 'price_delta', md.price_delta)), '[]') from public.modifiers md where md.menu_item_id = m.id and md.active))
        order by m.featured desc, m.name_ar), '[]')
      from public.menu_items m
      join public.menu_categories c on c.id = m.category_id and c.active
      left join public.menu_availability() a on a.menu_item_id = m.id
      left join public.lounge_menu lm on lm.lounge_id = l and lm.menu_item_id = m.id
      where m.available and coalesce(a.portions_left, 1) > 0 and coalesce(lm.active, true) and coalesce(lm.stock_qty, 1) > 0));
end $$;

-- ---------- data warehouse feed (replaces the Foodics feed of WI-9304) ----------
create table public.dw_catering_requests (
  source_id uuid primary key,
  kind text not null, reference text, terminal text, lounge_crm_id text, zone text, table_label text, contact_id uuid,
  status text, source text, total numeric, rating int,
  created_at timestamptz, accepted_at timestamptz, ready_at timestamptz, delivered_at timestamptz, closed_at timestamptz,
  escalated boolean, foodics_id text, loaded_at timestamptz not null default now()
);
create table public.dw_feed_runs (id bigserial primary key, run_at timestamptz not null default now(), rows_loaded int not null, trigger text not null);
alter table public.dw_catering_requests enable row level security;
alter table public.dw_feed_runs enable row level security;
create policy dw_read on public.dw_catering_requests for select using ((select public.is_manager()));
create policy dwr_read on public.dw_feed_runs for select using ((select public.is_manager()));

create or replace function public.run_reporting_feed(p_trigger text default 'schedule') returns int language plpgsql security definer set search_path = '' as $$
declare n1 int; n2 int;
begin
  if p_trigger <> 'schedule' and not public.is_manager() then raise exception 'not_allowed'; end if;
  insert into public.dw_catering_requests as d (source_id, kind, reference, terminal, lounge_crm_id, zone, table_label, contact_id, status, source, total, rating,
    created_at, accepted_at, ready_at, delivered_at, closed_at, escalated, foodics_id, loaded_at)
  select o.id, 'order', o.number, te.code, l.crm_lounge_id, z.name_en, o.table_label, o.client_id, o.status::text, o.source, o.total, o.rating,
         o.created_at, o.accepted_at, o.ready_at, o.served_at, case when o.status = 'completed' then o.updated_at end, o.escalated_at is not null, o.foodics_id, now()
  from public.orders o join public.lounges l on l.id = o.lounge_id join public.terminals te on te.id = l.terminal_id left join public.zones z on z.id = o.zone_id
  on conflict (source_id) do update set status = excluded.status, total = excluded.total, rating = excluded.rating, accepted_at = excluded.accepted_at,
    ready_at = excluded.ready_at, delivered_at = excluded.delivered_at, closed_at = excluded.closed_at, escalated = excluded.escalated, loaded_at = now();
  get diagnostics n1 = row_count;
  insert into public.dw_catering_requests as d (source_id, kind, reference, terminal, lounge_crm_id, zone, table_label, contact_id, status, source,
    created_at, accepted_at, delivered_at, closed_at, escalated, foodics_id, loaded_at)
  select w.id, 'waiter_request', w.number, te.code, l.crm_lounge_id, z.name_en, t.label, w.client_id, w.status::text, w.source,
         w.created_at, w.accepted_at, w.on_the_way_at, coalesce(w.completed_at, w.cancelled_at), w.escalated_at is not null, w.foodics_id, now()
  from public.waiter_requests w join public.lounges l on l.id = w.lounge_id join public.terminals te on te.id = l.terminal_id
  join public.zones z on z.id = w.zone_id join public.dining_tables t on t.id = w.table_id
  on conflict (source_id) do update set status = excluded.status, accepted_at = excluded.accepted_at, delivered_at = excluded.delivered_at,
    closed_at = excluded.closed_at, escalated = excluded.escalated, loaded_at = now();
  get diagnostics n2 = row_count;
  insert into public.dw_feed_runs(rows_loaded, trigger) values (n1 + n2, p_trigger);
  return n1 + n2;
end $$;
select cron.schedule('catering-dw-feed', '*/15 * * * *', $$select public.run_reporting_feed('schedule')$$);

-- ---------- web link verification rules (WI-49715 contract): codes, limits, lifetimes ----------
alter table public.guest_otps add column if not exists contact_id uuid;
create or replace function public.wl_request_otp(p_code text, p_phone text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ph text := public.norm_phone(p_phone); v_code text; contacts jsonb;
begin
  perform public.table_info(p_code);
  if ph !~ '^05[0-9]{8}$' then raise exception 'INVALID_MOBILE'; end if;
  if (select count(*) from public.guest_otps where phone = ph and created_at > now() - interval '1 day') >= 10 then raise exception 'TOO_MANY_ATTEMPTS'; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'first_name', split_part(name, ' ', 1), 'member', is_member) order by name) into contacts
    from public.clients where public.norm_phone(phone) = ph;
  if contacts is null then raise exception 'GUEST_NOT_FOUND'; end if;
  v_code := lpad((floor(random() * 10000))::int::text, 4, '0');
  insert into public.guest_otps(phone, code, expires_at) values (ph, v_code, now() + interval '30 minutes');
  return jsonb_build_object('contacts', contacts, 'demo_code', v_code, 'masked', '•••• ' || right(ph, 4));
end $$;

create or replace function public.wl_verify(p_code text, p_phone text, p_client uuid, p_otp text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ph text := public.norm_phone(p_phone); o public.guest_otps; info jsonb; s public.guest_sessions; fname text;
begin
  info := public.table_info(p_code);
  select * into o from public.guest_otps where phone = ph order by created_at desc limit 1;
  if not found then raise exception 'OTP_INVALID'; end if;
  if o.consumed then raise exception 'OTP_ALREADY_USED'; end if;
  if o.expires_at < now() then raise exception 'OTP_EXPIRED'; end if;
  if o.code <> trim(p_otp) then raise exception 'OTP_INVALID'; end if;
  if not exists (select 1 from public.clients where id = p_client and public.norm_phone(phone) = ph) then raise exception 'GUEST_NOT_FOUND'; end if;
  if not public.is_checked_in(p_client, (info->'lounge'->>'id')::uuid) then raise exception 'not_checked_in'; end if;
  update public.guest_otps set consumed = true, contact_id = p_client where id = o.id;
  insert into public.guest_sessions(client_id, table_id, verified_by, source, expires_at)
  values (p_client, (info->>'table_id')::uuid, 'otp', 'web_link', now() + interval '180 minutes') returning * into s;
  select split_part(name, ' ', 1) into fname from public.clients where id = p_client;
  return jsonb_build_object('token', s.token, 'expires_in_seconds', 10800, 'first_name', fname);
end $$;

-- ---------- Foodics-era waiter request migrated (readable in history) ----------
do $$
declare c uuid; l uuid; z uuid; t uuid; w uuid;
begin
  perform set_config('app.migrating', 'on', true);
  select id into c from public.clients where fr_number = 'FR-100245';
  select id into l from public.lounges where code = 'RUH-INTL';
  select id, zone_id into t, z from public.dining_tables where code = 'ruh-a1';
  insert into public.waiter_requests(number, lounge_id, zone_id, table_id, client_id, customer_id, source, status, routed_to, created_at, accepted_at, completed_at, foodics_id)
  values ('WR-02417', l, z, t, c, (select profile_id from public.clients where id = c), 'app', 'completed', 'zone', now() - interval '21 days', now() - interval '21 days', now() - interval '21 days', 'FDX-WR-8812')
  returning id into w;
  insert into public.id_mappings(entity, foodics_id, new_id) values ('waiter_request', 'FDX-WR-8812', w);
end $$;
