-- 22: Service enhancements
--  * Menu categories go to the kitchen or the bar; order lines carry the device they are shown on.
--  * Menu items have a preparation time range (min–max minutes).
--  * Stock items can have an expiry date; admins are told before and on the day.
--  * Escalations to the catering admin: kitchen not accepting in 3 min, no waiter accepting a call in 2 min,
--    an item not ready when its minimum preparation time is reached.
--  * Waiters may bypass guest scanning; bypasses are counted in waiter performance.
--  * A guest must have the previous waiter call closed before asking again.
--  * Dashboard and waiter performance without money figures.

-- ---------- settings ----------
alter table public.settings
  add column if not exists kitchen_accept_min int not null default 3,
  add column if not exists waiter_accept_min int not null default 2,
  add column if not exists expiry_warn_days int not null default 7;

-- ---------- kitchen / bar ----------
alter table public.menu_categories add column if not exists device text not null default 'kitchen';
do $$ begin
  alter table public.menu_categories add constraint menu_categories_device_chk check (device in ('kitchen','bar'));
exception when duplicate_object then null; end $$;
update public.menu_categories set device = 'bar' where name_en ilike any (array['%beverage%','%drink%','%coffee%','%juice%']);

alter table public.order_items add column if not exists device text not null default 'kitchen';
alter table public.profiles add column if not exists kds_device text;
do $$ begin
  alter table public.profiles add constraint profiles_kds_device_chk check (kds_device is null or kds_device in ('kitchen','bar'));
exception when duplicate_object then null; end $$;

create or replace function public.trg_order_item_device() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d text;
begin
  select c.device into d from public.menu_items m join public.menu_categories c on c.id = m.category_id where m.id = new.menu_item_id;
  new.device := coalesce(d, 'kitchen');
  return new;
end $$;
drop trigger if exists order_items_device on public.order_items;
create trigger order_items_device before insert on public.order_items for each row execute function public.trg_order_item_device();
update public.order_items oi set device = c.device
  from public.menu_items m join public.menu_categories c on c.id = m.category_id
  where m.id = oi.menu_item_id and oi.device is distinct from c.device;

-- ---------- preparation time range ----------
alter table public.menu_items
  add column if not exists prep_min_minutes int,
  add column if not exists prep_max_minutes int;
update public.menu_items set prep_min_minutes = greatest(coalesce(prep_minutes, 10) - 5, 1), prep_max_minutes = coalesce(prep_minutes, 10) + 5
  where prep_min_minutes is null;
create or replace function public.trg_menu_prep_range() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.prep_min_minutes := coalesce(new.prep_min_minutes, new.prep_minutes, 10);
  new.prep_max_minutes := greatest(coalesce(new.prep_max_minutes, new.prep_minutes, new.prep_min_minutes), new.prep_min_minutes);
  new.prep_minutes := new.prep_max_minutes;   -- the API "estimateTime" keeps reporting the upper bound
  return new;
end $$;
drop trigger if exists menu_items_prep_range on public.menu_items;
create trigger menu_items_prep_range before insert or update on public.menu_items for each row execute function public.trg_menu_prep_range();

-- ---------- stock expiry ----------
alter table public.inventory_items
  add column if not exists expiry_date date,
  add column if not exists expiry_alerted_on date;
create or replace function public.trg_inventory_expiry_reset() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.expiry_date is distinct from old.expiry_date then new.expiry_alerted_on := null; end if;
  return new;
end $$;
drop trigger if exists inventory_expiry_reset on public.inventory_items;
create trigger inventory_expiry_reset before update on public.inventory_items for each row execute function public.trg_inventory_expiry_reset();

-- ---------- order / call timing marks ----------
alter table public.orders
  add column if not exists kitchen_accepted_at timestamptz,
  add column if not exists kitchen_late boolean not null default false,
  add column if not exists kitchen_late_at timestamptz,
  add column if not exists prep_alerted_at timestamptz;
alter table public.waiter_requests
  add column if not exists accept_late boolean not null default false,
  add column if not exists accept_late_at timestamptz;

create or replace function public.trg_order_kitchen_accept() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim int;
begin
  if new.kitchen_accepted_at is null and new.status not in ('pending','cancelled') then
    new.kitchen_accepted_at := now();
    if tg_op = 'UPDATE' then
      select kitchen_accept_min into lim from public.settings where id = 1;
      if new.kitchen_accepted_at > new.created_at + make_interval(mins => coalesce(lim, 3)) then new.kitchen_late := true; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_kitchen_accept on public.orders;
create trigger orders_kitchen_accept before insert or update of status on public.orders for each row execute function public.trg_order_kitchen_accept();

-- history: accepted orders get their best-known time; stale pending orders and calls are marked late without a burst of alerts
update public.orders set kitchen_accepted_at = coalesce(accepted_at, created_at) where kitchen_accepted_at is null and status not in ('pending','cancelled');
update public.orders set prep_alerted_at = now() where status in ('confirmed','preparing','ready','served','completed') and created_at < now() - interval '30 minutes';
update public.orders set kitchen_late = true, kitchen_late_at = now() where status = 'pending' and created_at < now() - interval '3 minutes';
update public.waiter_requests set accept_late = true, accept_late_at = now() where status = 'requested' and created_at < now() - interval '2 minutes';

-- ---------- who is the catering admin for a lounge ----------
create or replace function public.catering_admin_ids(p_lounge uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select x from public.terminal_admin_ids(public.terminal_of_lounge(p_lounge)) x
  union
  select id from public.profiles where role = 'caterer' and active
$$;

create or replace function public.notify_catering_admins(p_lounge uuid, p_title_ar text, p_body_ar text, p_title_en text, p_body_en text, p_link text, p_kind text)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.notifications(profile_id, title, body, title_en, body_en, link, kind)
  select x, p_title_ar, p_body_ar, p_title_en, p_body_en, p_link, p_kind from public.catering_admin_ids(p_lounge) x;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- the one-minute service watcher ----------
create or replace function public.run_service_alerts() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st public.settings; o record; w record; i record; n1 int := 0; n2 int := 0; n3 int := 0; n4 int := 0;
  today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  select * into st from public.settings where id = 1;

  -- 1) kitchen (or bar) has not accepted the order
  for o in select id, number, table_label, lounge_id from public.orders
           where status = 'pending' and kitchen_late_at is null and created_at < now() - make_interval(mins => st.kitchen_accept_min) loop
    update public.orders set kitchen_late = true, kitchen_late_at = now() where id = o.id;
    perform public.notify_catering_admins(o.lounge_id,
      '⏱️ المطبخ لم يقبل الطلب خلال ' || st.kitchen_accept_min || ' دقائق', o.number || coalesce(' · طاولة ' || o.table_label, ''),
      '⏱️ Kitchen did not accept within ' || st.kitchen_accept_min || ' min', o.number || coalesce(' · table ' || o.table_label, ''),
      '/admin/orders', 'escalation');
    n1 := n1 + 1;
  end loop;

  -- 2) no waiter accepted the call
  for w in select wr.id, wr.number, wr.lounge_id, t.label from public.waiter_requests wr join public.dining_tables t on t.id = wr.table_id
           where wr.status = 'requested' and wr.accept_late_at is null and wr.created_at < now() - make_interval(mins => st.waiter_accept_min) loop
    update public.waiter_requests set accept_late = true, accept_late_at = now() where id = w.id;
    perform public.notify_catering_admins(w.lounge_id,
      '🛎️ لم يقبل أي نادل النداء خلال ' || st.waiter_accept_min || ' دقيقة', 'طاولة ' || w.label || ' · ' || w.number,
      '🛎️ No waiter accepted the call within ' || st.waiter_accept_min || ' min', 'Table ' || w.label || ' · ' || w.number,
      '/admin/service', 'escalation');
    n2 := n2 + 1;
  end loop;

  -- 3) an item is still not ready when its minimum preparation time is reached
  for o in select distinct on (od.id) od.id, od.number, od.table_label, od.lounge_id, oi.name_ar, oi.name_en, m.prep_min_minutes pm, m.prep_max_minutes px
           from public.orders od
           join public.order_items oi on oi.order_id = od.id and oi.status in ('new','preparing')
           join public.menu_items m on m.id = oi.menu_item_id
           where od.status in ('confirmed','preparing') and od.prep_alerted_at is null and od.kitchen_accepted_at is not null
             and now() >= od.kitchen_accepted_at + make_interval(mins => coalesce(m.prep_min_minutes, 10))
           order by od.id, m.prep_min_minutes loop
    update public.orders set prep_alerted_at = now() where id = o.id;
    perform public.notify_catering_admins(o.lounge_id,
      '🍳 بلغ الطلب الحد الأدنى لوقت التحضير', o.number || coalesce(' · طاولة ' || o.table_label, '') || ' · ' || o.name_ar || ' (' || o.pm || '–' || o.px || ' د)',
      '🍳 Order reached its minimum preparation time', o.number || coalesce(' · table ' || o.table_label, '') || ' · ' || o.name_en || ' (' || o.pm || '–' || o.px || ' min)',
      '/admin/orders', 'escalation');
    n3 := n3 + 1;
  end loop;

  -- 4) stock expiry: once when it enters the warning window, once more on/after the day
  for i in select id, name_ar, name_en, expiry_date, qty_on_hand, unit, expiry_alerted_on from public.inventory_items
           where active and expiry_date is not null and expiry_date <= today + st.expiry_warn_days
             and (expiry_alerted_on is null or (expiry_date <= today and expiry_alerted_on < expiry_date)) loop
    update public.inventory_items set expiry_alerted_on = today where id = i.id;
    insert into public.notifications(profile_id, title, body, title_en, body_en, link, kind)
    select p.id,
      case when i.expiry_date <= today then '⛔ انتهت صلاحية صنف' else '📅 صنف تقترب صلاحيته من الانتهاء' end,
      i.name_ar || ' · ' || to_char(i.expiry_date, 'YYYY-MM-DD') || ' · ' || round(i.qty_on_hand, 2) || ' ' || i.unit,
      case when i.expiry_date <= today then '⛔ Stock item expired' else '📅 Stock item expiring soon' end,
      i.name_en || ' · ' || to_char(i.expiry_date, 'YYYY-MM-DD') || ' · ' || round(i.qty_on_hand, 2) || ' ' || i.unit,
      '/admin/inventory', 'expiry'
    from public.profiles p where p.active and p.role in ('admin','caterer','storekeeper');
    n4 := n4 + 1;
  end loop;

  return jsonb_build_object('kitchen_late', n1, 'calls_late', n2, 'prep_reached', n3, 'expiry', n4);
end $$;

do $$ begin
  perform cron.unschedule('catering-service-alerts');
exception when others then null; end $$;
select cron.schedule('catering-service-alerts', '* * * * *', 'select public.run_service_alerts()');

-- ---------- one open waiter call per guest until it is closed ----------
do $$
declare d text := pg_get_functiondef('public.create_waiter_request_core(uuid,uuid,uuid,text)'::regprocedure);
begin
  if position($q$status in ('requested','accepted'))$q$ in d) > 0 then
    execute replace(d, $q$status in ('requested','accepted'))$q$, $q$status in ('requested','accepted','on_the_way'))$q$);
  end if;
end $$;

-- ---------- waiter bypass of guest scanning; kitchen vs bar new-order notifications ----------
do $$
declare d text := pg_get_functiondef('public.create_order_core(jsonb,order_channel,order_status,uuid,uuid,uuid,text,text,uuid)'::regprocedure);
begin
  d := replace(d, $q$if p_source is distinct from 'altanfeethi_api' then$q$,
                  $q$if p_source is distinct from 'altanfeethi_api' and p_verified is distinct from 'bypass' then$q$);
  d := replace(d, $q$from public.profiles where role in ('chef','admin','manager') and active$q$,
                  $q$from public.profiles where role in ('chef','admin','manager') and active
      and (role <> 'chef' or exists (select 1 from public.order_items oi where oi.order_id = v_order.id and oi.device = coalesce(profiles.kds_device, 'kitchen')))$q$);
  execute d;
end $$;

create or replace function public.place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.app_role := public.my_role(); v_client uuid; v_table uuid := nullif(p->>'table_id','')::uuid; v_ver text; v_p jsonb := p;
begin
  if r is null or r not in ('customer','waiter','manager','admin') then raise exception 'not_allowed'; end if;
  perform public.check_lounge_lines(v_table, p);
  if r = 'customer' then
    select id into v_client from public.clients where profile_id = auth.uid();
    return public.create_order_core(p, 'customer', 'pending', v_client, null, auth.uid(), 'app', 'member', v_table);
  end if;
  v_client := nullif(p->>'client_id','')::uuid;
  v_ver := coalesce(nullif(p->>'verified_by',''), '');
  if v_ver = 'bypass' then
    if v_table is null then raise exception 'invalid_input'; end if;
    v_client := null;
    v_p := p || jsonb_build_object('notes', concat_ws(' · ', '⚠️ ' || coalesce(nullif(trim(p->>'guest_name'),''), 'بدون تحقق / Not verified'), nullif(p->>'notes','')));
  elsif r = 'waiter' and v_table is not null and (v_client is null or v_ver not in ('qr','fr')) then
    raise exception 'guest_not_verified';
  end if;
  return public.create_order_core(v_p, case when r = 'waiter' then 'waiter'::public.order_channel else 'admin' end,
    case when v_table is not null then 'pending'::public.order_status else 'confirmed' end,
    v_client, auth.uid(), (select profile_id from public.clients where id = v_client), case when r = 'waiter' then 'waiter' else 'portal' end, nullif(v_ver,''), v_table);
end $$;

-- ---------- waiter performance (no money) ----------
create or replace function public.waiter_performance(p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f timestamptz := coalesce(p_from, (date_trunc('day', now() at time zone 'Asia/Riyadh')) at time zone 'Asia/Riyadh'); t timestamptz := coalesce(p_to, now());
begin
  if not public.has_role(array['admin','manager','caterer']::public.app_role[]) then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'orders_taken')::int desc, x->>'name') from (
    select jsonb_build_object(
      'id', p.id, 'name', p.full_name, 'terminal', (select name_ar from public.terminals where id = p.terminal_id),
      'orders_taken', (select count(*) from public.orders o where o.created_at between f and t and o.status <> 'cancelled' and (o.assigned_to = p.id or (o.channel = 'waiter' and o.waiter_id = p.id))),
      'orders_entered', (select count(*) from public.orders o where o.created_at between f and t and o.channel = 'waiter' and o.waiter_id = p.id),
      'orders_served', (select count(*) from public.orders o where o.created_at between f and t and o.assigned_to = p.id and o.status in ('served','completed')),
      'bypassed', (select count(*) from public.orders o where o.created_at between f and t and o.waiter_id = p.id and o.guest_verified_by = 'bypass'),
      'calls_accepted', (select count(*) from public.waiter_requests w where w.created_at between f and t and w.accepted_by = p.id),
      'calls_completed', (select count(*) from public.waiter_requests w where w.created_at between f and t and w.accepted_by = p.id and w.status = 'completed'),
      'avg_call_accept_sec', (select round(avg(extract(epoch from w.accepted_at - w.created_at))) from public.waiter_requests w where w.created_at between f and t and w.accepted_by = p.id and w.accepted_at is not null),
      'avg_serve_min', (select round(avg(extract(epoch from o.served_at - o.ready_at)) / 60, 1) from public.orders o where o.created_at between f and t and o.assigned_to = p.id and o.served_at is not null and o.ready_at is not null),
      'rating', (select round(avg(o.rating), 1) from public.orders o where o.created_at between f and t and o.assigned_to = p.id and o.rating is not null),
      'on_shift', exists (select 1 from public.shifts s where s.profile_id = p.id and s.status in ('scheduled','open') and now() between s.starts_at and s.ends_at)
    ) x
    from public.profiles p where p.role = 'waiter' and p.active) q), '[]'::jsonb);
end $$;

-- ---------- catering dashboard (no income, currency or other money figures) ----------
create or replace function public.catering_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st public.settings; d0 timestamptz := (date_trunc('day', now() at time zone 'Asia/Riyadh')) at time zone 'Asia/Riyadh';
  today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  if not public.is_staff() then raise exception 'not_allowed'; end if;
  select * into st from public.settings where id = 1;
  return jsonb_build_object(
    'orders_today', (select count(*) from public.orders where created_at >= d0 and status <> 'cancelled'),
    'served_today', (select count(*) from public.orders where created_at >= d0 and status in ('served','completed')),
    'cancelled_today', (select count(*) from public.orders where created_at >= d0 and status = 'cancelled'),
    'active_orders', (select count(*) from public.orders where status in ('pending','confirmed','preparing','ready')),
    'awaiting_accept', (select count(*) from public.orders where status = 'pending'),
    'kitchen_late_today', (select count(*) from public.orders where created_at >= d0 and kitchen_late),
    'avg_accept_sec', (select coalesce(round(avg(extract(epoch from kitchen_accepted_at - created_at))), 0) from public.orders where created_at >= d0 and kitchen_accepted_at is not null and channel <> 'admin'),
    'avg_prep_min', (select coalesce(round(avg(extract(epoch from ready_at - coalesce(kitchen_accepted_at, created_at))) / 60, 1), 0) from public.orders where created_at >= d0 and ready_at is not null),
    'calls_today', (select count(*) from public.waiter_requests where created_at >= d0),
    'open_calls', (select count(*) from public.waiter_requests where status in ('requested','accepted','on_the_way')),
    'calls_late_today', (select count(*) from public.waiter_requests where created_at >= d0 and accept_late),
    'avg_call_accept_sec', (select coalesce(round(avg(extract(epoch from accepted_at - created_at))), 0) from public.waiter_requests where created_at >= d0 and accepted_at is not null),
    'bypassed_today', (select count(*) from public.orders where created_at >= d0 and guest_verified_by = 'bypass'),
    'escalations_today', (select count(*) from public.notifications n where n.created_at >= d0 and n.kind = 'escalation' and n.profile_id = auth.uid())
                         + (select count(*) from public.hayak_cases h where h.created_at >= d0),
    'rating_today', (select round(avg(rating), 1) from public.orders where created_at >= d0 and rating is not null),
    'low_stock', (select count(*) from public.inventory_items where active and qty_on_hand <= reorder_level),
    'expiry_warn_days', st.expiry_warn_days,
    'expiring', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name_ar', name_ar, 'name_en', name_en, 'expiry_date', expiry_date,
                    'days_left', expiry_date - today, 'qty', round(qty_on_hand, 2), 'unit', unit) order by expiry_date), '[]'::jsonb)
                 from public.inventory_items where active and expiry_date is not null and expiry_date <= today + st.expiry_warn_days),
    'by_device', (select jsonb_build_object(
                    'kitchen', count(*) filter (where oi.device = 'kitchen'), 'bar', count(*) filter (where oi.device = 'bar'))
                  from public.order_items oi join public.orders o on o.id = oi.order_id
                  where oi.status in ('new','preparing') and o.status in ('confirmed','preparing')),
    'orders_series', (select coalesce(jsonb_agg(x order by x->>'d'), '[]'::jsonb) from (
        select jsonb_build_object('d', to_char(dd, 'YYYY-MM-DD'),
          'orders', (select count(*) from public.orders o where o.status <> 'cancelled' and (o.created_at at time zone 'Asia/Riyadh')::date = dd),
          'calls', (select count(*) from public.waiter_requests w where (w.created_at at time zone 'Asia/Riyadh')::date = dd)) x
        from generate_series(today - 13, today, interval '1 day') dd) s),
    'hourly_today', (select coalesce(jsonb_agg(jsonb_build_object('h', h, 'orders', c) order by h), '[]'::jsonb) from (
        select extract(hour from created_at at time zone 'Asia/Riyadh')::int h, count(*) c from public.orders
        where created_at >= d0 and status <> 'cancelled' group by 1) s),
    'top_items', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
        select oi.name_ar, oi.name_en, sum(oi.qty) qty, max(oi.device) device from public.order_items oi join public.orders o on o.id = oi.order_id
        where o.status <> 'cancelled' and oi.status <> 'cancelled' and o.created_at > now() - interval '30 days'
        group by oi.name_ar, oi.name_en order by sum(oi.qty) desc limit 6) t),
    'events_week', (select count(*) from public.events where starts_at between now() and now() + interval '7 days' and status in ('confirmed','quoted','in_progress'))
  );
end $$;

grant execute on function public.catering_dashboard() to authenticated;
grant execute on function public.waiter_performance(timestamptz, timestamptz) to authenticated;
revoke execute on function public.run_service_alerts() from public, anon, authenticated;
revoke execute on function public.notify_catering_admins(uuid, text, text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.catering_admin_ids(uuid) from public, anon, authenticated;

-- ---------- a barista account for the bar screen (password Demo@2026) ----------
do $$
declare ruh uuid := (select id from public.terminals where code = 'RUH-T1'); v uuid;
begin
  if not exists (select 1 from auth.users where email = 'bar@altanfeethi.demo') then
    v := gen_random_uuid();
    insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', 'bar@altanfeethi.demo', extensions.crypt('Demo@2026', extensions.gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'بدر', 'phone', '0551000104', 'invited_by', 'seed'), now(), now(), '', '', '', '');
    insert into auth.identities(id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v, v::text, jsonb_build_object('sub', v::text, 'email', 'bar@altanfeethi.demo', 'email_verified', true), 'email', now(), now(), now());
    update public.profiles set role = 'chef', full_name = 'بدر', job_title = 'باريستا — الرياض', terminal_id = ruh, phone = '0551000104', kds_device = 'bar' where id = v;
  end if;
end $$;
update public.profiles set kds_device = 'kitchen' where role = 'chef' and kds_device is null;
