-- Screens & roles table (Dec 2026): waiter call "On the way" step, reminders until completed, per-lounge stock,
-- order rating, HAYAK escalation hand-off, waiter accounts and shift CRUD per terminal, category activation.

-- ---------- waiter call: Requested -> Accepted -> On the way -> Completed ----------
alter type public.wr_status add value if not exists 'on_the_way' before 'completed';

-- (applied separately so the new enum value is committed before use)
drop index if exists public.wr_one_active_per_contact;
create unique index wr_one_active_per_contact on public.waiter_requests(client_id) where status in ('requested','accepted','on_the_way');
alter table public.waiter_requests add column if not exists on_the_way_at timestamptz;

create or replace function public.event_rank(p_entity text, p_status text) returns int language sql immutable as $$
  select case when p_entity = 'order' then
    case p_status when 'created' then 1 when 'accepted' then 2 when 'in_progress' then 3 when 'ready' then 4
                  when 'delivered' then 5 when 'closed' then 6 when 'cancelled' then 7 else 0 end
  when p_entity = 'waiter_request' then
    case p_status when 'requested' then 1 when 'accepted' then 2 when 'on_the_way' then 3 when 'completed' then 4 when 'cancelled' then 5 else 0 end
  else 1 end
$$;

create or replace function public.crm_label(p_entity text, p_status text) returns text language sql immutable as $$
  select coalesce(case when p_entity = 'order' then
    case p_status when 'created' then 'Pending' when 'accepted' then 'Accepted' when 'in_progress' then 'In progress'
      when 'ready' then 'Ready' when 'delivered' then 'Delivered' when 'closed' then 'Completed' when 'cancelled' then 'Cancelled' end
  when p_entity = 'waiter_request' then
    case p_status when 'requested' then 'Requested' when 'accepted' then 'Accepted' when 'on_the_way' then 'On the way' when 'completed' then 'Completed' when 'cancelled' then 'Cancelled' end
  end, initcap(replace(p_status, '_', ' ')))
$$;

create or replace function public.apply_crm_event(p_event bigint) returns text language plpgsql security definer set search_path = '' as $$
declare e public.integration_events; c public.crm_records; rk int;
begin
  select * into e from public.integration_events where id = p_event;
  rk := public.event_rank(e.entity, e.status);
  select * into c from public.crm_records where entity_id = e.entity_id for update;
  if not found then
    insert into public.crm_records(entity_id, entity, crm_entity, reference, contact_id, crm_status, status_rank, applied_events)
    values (e.entity_id, e.entity,
            case e.entity when 'order' then 'ntw_externalbooking (type 14)' when 'waiter_request' then 'ntw_waiterrequest' else 'HAYAK escalation case' end,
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

create or replace function public.trg_wr_events() returns trigger language plpgsql security definer set search_path = '' as $$
declare pl jsonb;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  pl := jsonb_build_object('reference', new.number, 'lounge', (select crm_lounge_id from public.lounges where id = new.lounge_id),
        'table', (select label from public.dining_tables where id = new.table_id), 'contact_id', new.client_id, 'source', new.source);
  perform public.push_event('waiter_request', new.id, new.status::text, pl);
  if new.customer_id is not null then
    if new.status = 'requested' then
      perform public.notify2(new.customer_id, 'تم استلام طلبك للنادل', 'رقم الطلب ' || new.number, 'Waiter call requested', 'Request ' || new.number, '/app/customer', 'guest');
    elsif new.status = 'on_the_way' then
      perform public.notify2(new.customer_id, 'النادل في الطريق إليك', 'الطلب ' || new.number, 'Your waiter is on the way', 'Request ' || new.number, '/app/customer', 'guest');
    elsif new.status = 'completed' then
      perform public.notify2(new.customer_id, 'تمت خدمتك ✓', 'الطلب ' || new.number || ' مكتمل', 'Request completed ✓', 'Request ' || new.number, '/app/customer', 'guest');
    end if;
  end if;
  return new;
end $$;

create or replace function public.set_waiter_call_on_the_way(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare w public.waiter_requests;
begin
  select * into w from public.waiter_requests where id = p_id for update;
  if w.status = 'requested' then perform public.accept_request('waiter_request', p_id); select * into w from public.waiter_requests where id = p_id; end if;
  if w.status <> 'accepted' then raise exception 'invalid_transition'; end if;
  if not (w.accepted_by = auth.uid() or public.is_manager()) then raise exception 'already_taken'; end if;
  update public.waiter_requests set status = 'on_the_way', on_the_way_at = now() where id = p_id;
end $$;

create or replace function public.complete_waiter_request(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare w public.waiter_requests;
begin
  select * into w from public.waiter_requests where id = p_id for update;
  if w.status not in ('accepted','on_the_way') then raise exception 'invalid_transition'; end if;
  if not (w.accepted_by = auth.uid() or public.is_manager()) then raise exception 'not_allowed'; end if;
  update public.waiter_requests set status = 'completed', completed_at = now() where id = p_id;
  update public.request_alerts set accepted_at = coalesce(accepted_at, now()) where kind = 'waiter_request' and ref_id = p_id and profile_id = auth.uid();
end $$;

create or replace function public.cancel_waiter_request(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare w public.waiter_requests;
begin
  select * into w from public.waiter_requests where id = p_id for update;
  if not (w.customer_id = auth.uid() or public.is_manager()) then raise exception 'not_allowed'; end if;
  if w.status not in ('requested','accepted','on_the_way') then raise exception 'invalid_transition'; end if;
  update public.waiter_requests set status = 'cancelled', cancelled_at = now() where id = p_id;
end $$;

create or replace function public.wl_cancel_waiter(p_token uuid, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  s := public.session_row(p_token);
  update public.waiter_requests set status = 'cancelled', cancelled_at = now() where id = p_id and client_id = s.client_id and status in ('requested','accepted','on_the_way');
  if not found then raise exception 'invalid_transition'; end if;
end $$;

-- ---------- per-lounge stock (caterer back office) ----------
create table if not exists public.lounge_menu (
  lounge_id uuid not null references public.lounges(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  active boolean not null default true,
  stock_qty int check (stock_qty is null or stock_qty >= 0),      -- null = not counted per lounge
  updated_at timestamptz not null default now(),
  primary key (lounge_id, menu_item_id)
);
alter table public.lounge_menu enable row level security;
create policy lm_read on public.lounge_menu for select using ((select public.is_staff()));
create policy lm_write on public.lounge_menu for all using ((select public.can_manage_terminal(public.terminal_of_lounge(lounge_id)))) with check ((select public.can_manage_terminal(public.terminal_of_lounge(lounge_id))));
create trigger lounge_menu_audit after insert or update or delete on public.lounge_menu for each row execute function public.audit_row();
alter publication supabase_realtime add table public.lounge_menu;

alter table public.menu_categories add column if not exists active boolean not null default true;
alter table public.orders add column if not exists rating int check (rating between 1 and 5), add column if not exists rating_comment text, add column if not exists rated_at timestamptz;

create or replace function public.lounge_item_ok(p_lounge uuid, p_item uuid, p_qty int) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select lm.active and (lm.stock_qty is null or lm.stock_qty >= p_qty) from public.lounge_menu lm where lm.lounge_id = p_lounge and lm.menu_item_id = p_item), true)
     and coalesce((select c.active from public.menu_items m join public.menu_categories c on c.id = m.category_id where m.id = p_item), true)
$$;

-- lounge stock moves with the order: taken when placed, given back when cancelled
create or replace function public.trg_lounge_stock() returns trigger language plpgsql security definer set search_path = '' as $$
declare l uuid; st public.order_status;
begin
  if tg_table_name = 'order_items' then
    select lounge_id into l from public.orders where id = new.order_id;
    if l is not null then
      update public.lounge_menu set stock_qty = stock_qty - new.qty, updated_at = now()
        where lounge_id = l and menu_item_id = new.menu_item_id and stock_qty is not null;
    end if;
  elsif new.status = 'cancelled' and old.status <> 'cancelled' and new.lounge_id is not null then
    update public.lounge_menu lm set stock_qty = lm.stock_qty + x.q, updated_at = now()
      from (select menu_item_id, sum(qty) q from public.order_items where order_id = new.id group by 1) x
      where lm.lounge_id = new.lounge_id and lm.menu_item_id = x.menu_item_id and lm.stock_qty is not null;
  end if;
  return new;
end $$;
create trigger order_items_lounge_stock after insert on public.order_items for each row execute function public.trg_lounge_stock();
create trigger orders_lounge_stock_restore after update of status on public.orders for each row execute function public.trg_lounge_stock();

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
        'modifiers', (select coalesce(jsonb_agg(jsonb_build_object('id', md.id, 'name_ar', md.name_ar, 'name_en', md.name_en, 'price_delta', md.price_delta)), '[]') from public.modifiers md where md.menu_item_id = m.id))
        order by m.featured desc, m.name_ar), '[]')
      from public.menu_items m
      join public.menu_categories c on c.id = m.category_id and c.active
      left join public.menu_availability() a on a.menu_item_id = m.id
      left join public.lounge_menu lm on lm.lounge_id = l and lm.menu_item_id = m.id
      where m.available and coalesce(a.portions_left, 1) > 0 and coalesce(lm.active, true) and coalesce(lm.stock_qty, 1) > 0));
end $$;

-- every order line is checked against lounge stock before ordering
create or replace function public.check_lounge_lines(p_table uuid, p jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
declare l uuid; x record;
begin
  if p_table is null then return; end if;
  select z.lounge_id into l from public.dining_tables t join public.zones z on z.id = t.zone_id where t.id = p_table;
  for x in select (it->>'menu_item_id')::uuid mid, sum(greatest(coalesce((it->>'qty')::int,1),1))::int q from jsonb_array_elements(p->'items') it group by 1 loop
    if not public.lounge_item_ok(l, x.mid, x.q) then raise exception 'item_unavailable:%', x.mid; end if;
  end loop;
end $$;

create or replace function public.wl_place_order(p_token uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions; prof uuid;
begin
  s := public.session_row(p_token);
  perform public.check_lounge_lines(s.table_id, p);
  if s.verified_by = 'member' then select profile_id into prof from public.clients where id = s.client_id; end if;
  return public.create_order_core(p, 'customer', 'pending', s.client_id, null, prof, s.source, s.verified_by, s.table_id);
end $$;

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
  return public.create_order_core(p, case when r = 'waiter' then 'waiter'::public.order_channel else 'admin' end, 'confirmed',
    v_client, auth.uid(), null, case when r = 'waiter' then 'waiter' else 'portal' end, nullif(v_ver,''), v_table);
end $$;

-- ---------- rating (also Foodics-era orders) ----------
create or replace function public.wl_rate_order(p_token uuid, p_order uuid, p_rating int, p_comment text) returns void language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  s := public.session_row(p_token);
  update public.orders set rating = p_rating, rating_comment = nullif(trim(p_comment),''), rated_at = now()
    where id = p_order and client_id = s.client_id and status in ('served','completed');
  if not found then raise exception 'invalid_transition'; end if;
end $$;
create or replace function public.rate_order(p_order uuid, p_rating int, p_comment text) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set rating = p_rating, rating_comment = nullif(trim(p_comment),''), rated_at = now()
    where id = p_order and status in ('served','completed')
      and (customer_id = auth.uid() or client_id in (select id from public.clients where profile_id = auth.uid()));
  if not found then raise exception 'invalid_transition'; end if;
end $$;
grant execute on function public.wl_rate_order(uuid, uuid, int, text) to anon, authenticated;

-- ---------- escalations: notify the catering admin and hand the case to HAYAK ----------
create or replace function public.alert_staff(p_kind text, p_ref uuid, p_profiles uuid[], p_reason text,
  p_title_ar text, p_body_ar text, p_title_en text, p_body_en text, p_link text)
returns int language plpgsql security definer set search_path = '' as $$
declare pid uuid; n int := 0; ref text; lounge uuid;
begin
  foreach pid in array coalesce(p_profiles, '{}') loop
    insert into public.request_alerts(kind, ref_id, profile_id, reason) values (p_kind, p_ref, pid, p_reason);
    perform public.notify2(pid, p_title_ar, p_body_ar, p_title_en, p_body_en, p_link, 'alert:' || p_reason);
    n := n + 1;
  end loop;
  if p_reason in ('escalation','no_waiter') then
    if p_kind = 'order' then select number, lounge_id into ref, lounge from public.orders where id = p_ref;
    else select number, lounge_id into ref, lounge from public.waiter_requests where id = p_ref; end if;
    perform public.push_event('hayak_escalation', gen_random_uuid(), 'raised',
      jsonb_build_object('reference', ref, 'kind', p_kind, 'reason', p_reason, 'lounge', (select crm_lounge_id from public.lounges where id = lounge), 'sla', 'HAYAK terminal manager'));
  end if;
  return n;
end $$;

-- reminders for waiter calls accepted but not yet completed
create or replace function public.remind_open_calls() returns int language plpgsql security definer set search_path = '' as $$
declare w record; st public.settings; n int := 0;
begin
  select * into st from public.settings where id = 1;
  for w in select wr.*, t.label from public.waiter_requests wr join public.dining_tables t on t.id = wr.table_id
           where wr.status in ('accepted','on_the_way') and wr.reminded_at is null
             and coalesce(wr.on_the_way_at, wr.accepted_at) < now() - make_interval(mins => st.waiter_reminder_min) loop
    perform public.alert_staff('waiter_request', w.id, array[w.accepted_by], 'reminder', '🔁 لم يكتمل بعد: نداء نادل — طاولة ' || w.label, w.number,
      '🔁 Not completed yet: waiter call — table ' || w.label, w.number, '/app/waiter');
    update public.waiter_requests set reminded_at = now() where id = w.id;
    n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('catering-call-reminders', '* * * * *', $$select public.remind_open_calls()$$);

-- ---------- terminals: catering admins can create; creator is assigned ----------
drop policy if exists term_ins on public.terminals;
create policy term_ins on public.terminals for insert with check ((select public.is_manager()));
create or replace function public.trg_terminal_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() = 'manager' then insert into public.terminal_admins(profile_id, terminal_id) values (auth.uid(), new.id) on conflict do nothing; end if;
  return new;
end $$;
create trigger terminals_owner after insert on public.terminals for each row execute function public.trg_terminal_owner();

-- ---------- waiter accounts per terminal ----------
alter table public.profiles add column if not exists terminal_id uuid references public.terminals(id);
update public.profiles set terminal_id = (select id from public.terminals where code = 'RUH-T1') where id in (select id from auth.users where email in ('waiter@altanfeethi.demo','waiter2@altanfeethi.demo'));
update public.profiles set terminal_id = (select id from public.terminals where code = 'JED-T1') where id in (select id from auth.users where email = 'waiter3@altanfeethi.demo');

create or replace function public.portal_waiters() returns table(id uuid, full_name text, phone text, active boolean, terminal_id uuid, email text, on_shift boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.phone, p.active, p.terminal_id, u.email::text,
    exists (select 1 from public.shifts s where s.profile_id = p.id and s.status in ('scheduled','open') and now() >= s.starts_at and now() < s.ends_at)
  from public.profiles p join auth.users u on u.id = p.id
  where p.role = 'waiter' and public.is_manager() and (public.my_role() = 'admin' or public.can_manage_terminal(p.terminal_id))
  order by p.active desc, p.full_name
$$;

create or replace function public.portal_create_waiter(p_name text, p_email text, p_phone text, p_password text, p_terminal uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid := gen_random_uuid();
begin
  if not public.can_manage_terminal(p_terminal) then raise exception 'not_allowed_terminal'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'weak_password'; end if;
  if exists (select 1 from auth.users where lower(email) = lower(trim(p_email))) then raise exception 'email_taken'; end if;
  insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', lower(trim(p_email)), extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name, 'phone', p_phone), now(), now(), '', '', '', '');
  insert into auth.identities(id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v, v::text, jsonb_build_object('sub', v::text, 'email', lower(trim(p_email)), 'email_verified', true), 'email', now(), now(), now());
  delete from public.clients where profile_id = v;
  update public.profiles set role = 'waiter', job_title = 'نادل', terminal_id = p_terminal, full_name = p_name, phone = p_phone where id = v;
  return v;
end $$;

create or replace function public.portal_update_waiter(p_id uuid, p_name text, p_phone text, p_active boolean, p_terminal uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare cur uuid;
begin
  select terminal_id into cur from public.profiles where id = p_id and role = 'waiter';
  if not found then raise exception 'not_found'; end if;
  if not public.can_manage_terminal(cur) or not public.can_manage_terminal(p_terminal) then raise exception 'not_allowed_terminal'; end if;
  update public.profiles set full_name = p_name, phone = p_phone, active = p_active, terminal_id = p_terminal where id = p_id;
  if not p_active then  -- deactivated waiters receive nothing: drop their future shift assignments
    update public.shifts set status = 'cancelled' where profile_id = p_id and ends_at > now() and status in ('scheduled','open');
  end if;
end $$;

-- ---------- shift update / delete ----------
create or replace function public.update_shift(p_id uuid, p_profile uuid, p_starts timestamptz, p_ends timestamptz, p_zones uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare z uuid;
begin
  if p_ends <= p_starts then raise exception 'invalid_shift_time'; end if;
  if coalesce(array_length(p_zones,1),0) = 0 then raise exception 'zones_required'; end if;
  for z in select zone_id from public.shift_zones where shift_id = p_id union select unnest(p_zones) loop
    if not public.can_manage_terminal(public.terminal_of_zone(z)) then raise exception 'not_allowed_terminal'; end if;
  end loop;
  update public.shifts set profile_id = p_profile, starts_at = p_starts, ends_at = p_ends where id = p_id;
  delete from public.shift_zones where shift_id = p_id and zone_id <> all(p_zones);
  insert into public.shift_zones(shift_id, zone_id) select p_id, unnest(p_zones) on conflict do nothing;
end $$;

create or replace function public.delete_shift(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare z uuid;
begin
  for z in select zone_id from public.shift_zones where shift_id = p_id loop
    if not public.can_manage_terminal(public.terminal_of_zone(z)) then raise exception 'not_allowed_terminal'; end if;
  end loop;
  delete from public.shifts where id = p_id;
end $$;
