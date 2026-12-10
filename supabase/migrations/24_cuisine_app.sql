-- 24: ALTANFEETHI Cuisine guest app and service features
--  * membership types (guest, vip, gvip, royal) and paid menu items priced per type (SAR, VAT added on top)
--  * focus items, courses for the serving order, guest serving-order choice (sequential / first prepared first served)
--  * guest preferences: allergies, serving order, email; favourites from history; travelling companions and the order party
--  * per-item "for" person, payment gating through HyperPay (hp_payments), waiter-collected payments
--  * waiter guest lookup by FR and/or mobile with prompts; welcome dishes per table
--  * SMS to the terminal manager on every escalation (zone, table, responsible waiter)
--  * feedback requests by email after an order is delivered, and a public feedback page

-- ---------- membership types ----------
alter table public.clients add column if not exists membership_type text not null default 'guest';
do $$ begin
  alter table public.clients add constraint clients_membership_type_chk check (membership_type in ('guest','vip','gvip','royal'));
exception when duplicate_object then null; end $$;
update public.clients set membership_type = case
  when member_tier ilike 'royal%' then 'royal' when member_tier ilike 'platinum%' then 'gvip'
  when member_tier ilike any (array['gold%','silver%','vip%']) then 'vip' else 'guest' end;

-- ---------- menu: paid items, focus items, courses ----------
alter table public.menu_items
  add column if not exists is_paid boolean not null default false,
  add column if not exists paid_price numeric(10,2),
  add column if not exists paid_for text[] not null default '{}',
  add column if not exists focus boolean not null default false;
do $$ begin
  alter table public.menu_items add constraint menu_items_paid_chk check (
    not is_paid or (paid_price is not null and paid_price > 0 and cardinality(paid_for) > 0
      and paid_for <@ array['all','vip','gvip','royal','guest']));
exception when duplicate_object then null; end $$;
alter table public.menu_categories add column if not exists course int not null default 2;
update public.menu_categories set course = case
  when name_en ilike '%appetizer%' or name_en ilike '%starter%' then 1
  when name_en ilike '%dessert%' or name_en ilike '%sweet%' then 3
  when name_en ilike '%beverage%' or name_en ilike '%drink%' then 0 else 2 end;

-- what one portion costs this person (SAR, without VAT); free unless the item is paid for their membership type
create or replace function public.item_charge(p_item uuid, p_client uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when m.is_paid and ('all' = any(m.paid_for) or coalesce(c.membership_type, 'guest') = any(m.paid_for)) then m.paid_price else 0 end
  from public.menu_items m left join public.clients c on c.id = p_client where m.id = p_item
$$;

-- ---------- orders ----------
alter table public.orders
  add column if not exists serving_order text not null default 'sequential',
  add column if not exists amount_due numeric(10,2) not null default 0,
  add column if not exists vat_due numeric(10,2) not null default 0,
  add column if not exists total_due numeric(10,2) not null default 0,
  add column if not exists payment_status text not null default 'none',
  add column if not exists payment_ref text,
  add column if not exists payment_method text,
  add column if not exists paid_at timestamptz;
do $$ begin
  alter table public.orders add constraint orders_serving_order_chk check (serving_order in ('sequential','asap'));
  alter table public.orders add constraint orders_payment_status_chk check (payment_status in ('none','pending','paid','waived'));
exception when duplicate_object then null; end $$;
alter table public.order_items
  add column if not exists for_client_id uuid references public.clients(id),
  add column if not exists charge numeric(10,2) not null default 0,
  add column if not exists course int;

-- ---------- guest preferences, companions, party ----------
create table if not exists public.client_prefs (
  client_id uuid primary key references public.clients(id) on delete cascade,
  serving_order text not null default 'sequential' check (serving_order in ('sequential','asap')),
  allergies text[] not null default '{}',
  updated_at timestamptz not null default now());
create table if not exists public.client_companions (
  client_id uuid not null references public.clients(id) on delete cascade,
  companion_id uuid not null references public.clients(id) on delete cascade,
  relation text,
  created_at timestamptz not null default now(),
  primary key (client_id, companion_id));
alter table public.guest_sessions add column if not exists party uuid[] not null default '{}';
alter table public.client_prefs enable row level security;
alter table public.client_companions enable row level security;
drop policy if exists prefs_staff on public.client_prefs;
create policy prefs_staff on public.client_prefs for select using ((select public.is_staff()));
drop policy if exists companions_staff on public.client_companions;
create policy companions_staff on public.client_companions for select using ((select public.is_staff()));

-- ---------- HyperPay payments ----------
create table if not exists public.hp_payments (
  id uuid primary key default gen_random_uuid(),
  checkout_id text unique,
  kind text not null default 'guest' check (kind in ('guest','waiter')),
  session_token uuid,
  client_id uuid references public.clients(id),
  order_id uuid references public.orders(id),
  amount numeric(10,2) not null,
  currency text not null default 'SAR',
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  result_code text, result_desc text,
  created_by uuid,
  created_at timestamptz not null default now(),
  paid_at timestamptz);
alter table public.hp_payments enable row level security;
drop policy if exists hp_staff on public.hp_payments;
create policy hp_staff on public.hp_payments for select using ((select public.is_staff()));

-- ---------- welcome dishes per table ----------
create table if not exists public.table_welcome (
  table_id uuid not null references public.dining_tables(id) on delete cascade,
  day date not null default ((now() at time zone 'Asia/Riyadh')::date),
  served_count int not null default 0,
  last_served_at timestamptz,
  last_served_by uuid references public.profiles(id),
  primary key (table_id, day));
alter table public.table_welcome enable row level security;
drop policy if exists welcome_staff on public.table_welcome;
create policy welcome_staff on public.table_welcome for select using ((select public.is_staff()));
do $$ begin alter publication supabase_realtime add table public.table_welcome; exception when others then null; end $$;

create or replace function public.welcome_served(p_table uuid, p_delta int default 1) returns int
language plpgsql security definer set search_path = '' as $$
declare n int; d date := (now() at time zone 'Asia/Riyadh')::date;
begin
  if not public.has_role(array['waiter','manager','admin']::public.app_role[]) then raise exception 'not_allowed'; end if;
  insert into public.table_welcome(table_id, day, served_count, last_served_at, last_served_by)
  values (p_table, d, greatest(p_delta, 0), now(), auth.uid())
  on conflict (table_id, day) do update set served_count = greatest(public.table_welcome.served_count + p_delta, 0),
    last_served_at = case when p_delta > 0 then now() else public.table_welcome.last_served_at end,
    last_served_by = case when p_delta > 0 then auth.uid() else public.table_welcome.last_served_by end
  returning served_count into n;
  return n;
end $$;

-- ---------- guest profile for staff: membership, prefs, favourites, companions ----------
create or replace function public.guest_brief(p_client uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'client_id', c.id, 'name', c.name, 'fr_number', c.fr_number, 'phone', c.phone, 'member', c.is_member, 'tier', c.member_tier,
    'membership_type', c.membership_type,
    'serving_order', coalesce(p.serving_order, 'sequential'), 'allergies', coalesce(p.allergies, '{}'),
    'favourites', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('menu_item_id', oi.menu_item_id, 'name_ar', max(oi.name_ar), 'name_en', max(oi.name_en), 'times', sum(oi.qty)) x
        from public.order_items oi join public.orders o on o.id = oi.order_id
        where coalesce(oi.for_client_id, o.client_id) = c.id and oi.status <> 'cancelled'
        group by oi.menu_item_id order by sum(oi.qty) desc limit 5) f), '[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_build_object('menu_item_id', m.id, 'name_ar', m.name_ar, 'name_en', m.name_en, 'times', 0, 'saved', true))
          from public.favorites fv join public.menu_items m on m.id = fv.menu_item_id where fv.client_id = c.id), '[]'::jsonb),
    'companions', coalesce((select jsonb_agg(jsonb_build_object('id', cc.companion_id, 'name', k.name, 'relation', cc.relation, 'membership_type', k.membership_type))
        from public.client_companions cc join public.clients k on k.id = cc.companion_id where cc.client_id = c.id), '[]'::jsonb))
  from public.clients c left join public.client_prefs p on p.client_id = c.id where c.id = p_client
$$;
revoke execute on function public.guest_brief(uuid) from public, anon;

-- ---------- waiter guest lookup ----------
-- QR and membership ID stay in verify_guest; this adds FR + mobile, FR only, mobile only (any country code).
create or replace function public.find_guest(p_table uuid, p_fr text default null, p_phone text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l uuid; fr text := upper(trim(coalesce(p_fr, ''))); ph text := public.norm_phone(p_phone); res jsonb; n int;
begin
  if not public.is_staff() then raise exception 'not_allowed'; end if;
  select z.lounge_id into l from public.dining_tables t join public.zones z on z.id = t.zone_id where t.id = p_table;
  if fr <> '' and fr !~ '^FR-' then fr := 'FR-' || regexp_replace(fr, '\D', '', 'g'); end if;
  if fr = '' and coalesce(ph, '') = '' then raise exception 'invalid_input'; end if;
  select coalesce(jsonb_agg(public.guest_brief(c.id) || jsonb_build_object('checked_in', public.is_checked_in(c.id, l))), '[]'::jsonb), count(*)
    into res, n
  from public.clients c
  where (fr = '' or upper(c.fr_number) = fr) and (coalesce(ph, '') = '' or public.norm_phone(c.phone) = ph);
  if n = 0 then
    -- not found: ask for the other identifier
    return jsonb_build_object('status', case when fr <> '' and coalesce(ph, '') = '' then 'need_phone'
                                             when fr = '' then 'need_fr' else 'not_found' end, 'guests', '[]'::jsonb);
  end if;
  if not exists (select 1 from jsonb_array_elements(res) g where (g->>'checked_in')::boolean) then
    return jsonb_build_object('status', 'not_checked_in', 'guests', res);
  end if;
  return jsonb_build_object('status', 'found', 'guests', (select jsonb_agg(g) from jsonb_array_elements(res) g where (g->>'checked_in')::boolean));
end $$;
revoke execute on function public.find_guest(uuid, text, text) from public, anon;
grant execute on function public.find_guest(uuid, text, text) to authenticated;
grant execute on function public.welcome_served(uuid, int) to authenticated;
grant execute on function public.guest_brief(uuid) to authenticated;

-- ---------- order charges and payment ----------
-- runs inside create_order_core right after the totals: prices each line for its person and gates guest orders on payment
create or replace function public.apply_order_payment(p_order uuid, p jsonb, p_channel public.order_channel) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; rate numeric; amt numeric; vat numeric; tot numeric; pay public.hp_payments; so text;
begin
  select * into o from public.orders where id = p_order;
  select vat_rate into rate from public.settings where id = 1;
  select coalesce(sum(charge * qty), 0) into amt from public.order_items where order_id = p_order and status <> 'cancelled';
  vat := round(amt * rate, 2); tot := amt + vat;
  so := coalesce(nullif(p->>'serving_order', ''), (select serving_order from public.client_prefs where client_id = o.client_id), 'sequential');
  if so not in ('sequential','asap') then so := 'sequential'; end if;
  update public.orders set amount_due = amt, vat_due = vat, total_due = tot, serving_order = so,
    payment_status = case when tot = 0 then 'none' else 'pending' end where id = p_order;
  if tot > 0 and p_channel = 'customer' then
    select * into pay from public.hp_payments where id = nullif(p->>'payment_id', '')::uuid for update;
    if not found or pay.status <> 'paid' or pay.order_id is not null or pay.amount <> tot or pay.client_id is distinct from o.client_id then
      raise exception 'payment_required:%', tot;
    end if;
    update public.hp_payments set order_id = p_order where id = pay.id;
    update public.orders set payment_status = 'paid', payment_ref = pay.checkout_id, payment_method = 'hyperpay', paid_at = pay.paid_at where id = p_order;
  end if;
end $$;
revoke execute on function public.apply_order_payment(uuid, jsonb, public.order_channel) from public, anon, authenticated;

do $$
declare d text := pg_get_functiondef('public.create_order_core(jsonb,order_channel,order_status,uuid,uuid,uuid,text,text,uuid)'::regprocedure);
  a text := $q$insert into public.order_items(order_id, menu_item_id, name_ar, name_en, qty, unit_price, modifiers, notes, station)
    values (v_order.id, mi.id, mi.name_ar, mi.name_en, greatest(coalesce((it->>'qty')::int,1),1), mi.price + mod_total, mods, it->>'notes', mi.station);$q$;
  b text := $q$update public.orders set subtotal = round(v_sub,2), vat = round(v_sub * v_rate,2), total = round(v_sub * (1+v_rate),2)
    where id = v_order.id returning * into v_order;$q$;
begin
  if position(a in d) = 0 or position(b in d) = 0 then raise exception 'create_order_core changed; update migration 24'; end if;
  d := replace(d, a, $q$insert into public.order_items(order_id, menu_item_id, name_ar, name_en, qty, unit_price, modifiers, notes, station, for_client_id, charge, course)
    values (v_order.id, mi.id, mi.name_ar, mi.name_en, greatest(coalesce((it->>'qty')::int,1),1), mi.price + mod_total, mods, it->>'notes', mi.station,
            coalesce(nullif(it->>'for_client_id','')::uuid, p_client),
            case when v_order.lounge_id is not null then public.item_charge(mi.id, coalesce(nullif(it->>'for_client_id','')::uuid, p_client)) else 0 end,
            (select course from public.menu_categories where id = mi.category_id));$q$);
  d := replace(d, b, b || $q$
  if v_order.lounge_id is not null then perform public.apply_order_payment(v_order.id, p, p_channel); select * into v_order from public.orders where id = v_order.id; end if;$q$);
  execute d;
end $$;

-- price check for the guest app before payment (same rules as the order)
create or replace function public.wl_quote(p_token uuid, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions; rate numeric; amt numeric := 0; it jsonb; who uuid;
begin
  s := public.session_row(p_token);
  select vat_rate into rate from public.settings where id = 1;
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) loop
    who := coalesce(nullif(it->>'for_client_id','')::uuid, s.client_id);
    if who <> s.client_id and not (who = any(s.party)) then raise exception 'invalid_contact'; end if;
    amt := amt + public.item_charge((it->>'menu_item_id')::uuid, who) * greatest(coalesce((it->>'qty')::int, 1), 1);
  end loop;
  return jsonb_build_object('amount', round(amt, 2), 'vat', round(amt * rate, 2), 'total', round(amt * (1 + rate), 2), 'vat_rate', rate, 'currency', 'SAR', 'client_id', s.client_id);
end $$;

-- guest order: the items must be for the guest or someone in their party
create or replace function public.wl_place_order(p_token uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions; prof uuid; it jsonb; who uuid;
begin
  s := public.session_row(p_token);
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) loop
    who := nullif(it->>'for_client_id','')::uuid;
    if who is not null and who <> s.client_id and not (who = any(s.party)) then raise exception 'invalid_contact'; end if;
  end loop;
  perform public.check_lounge_lines(s.table_id, p);
  if s.verified_by = 'member' then select profile_id into prof from public.clients where id = s.client_id; end if;
  return public.create_order_core(p, 'customer', 'pending', s.client_id, null, prof, s.source, s.verified_by, s.table_id);
end $$;

-- waiter collects a payment (card terminal / cash) or confirms a HyperPay payment made on the waiter screen
create or replace function public.record_order_payment(p_order uuid, p_method text, p_ref text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; pay public.hp_payments;
begin
  if not public.has_role(array['waiter','manager','admin']::public.app_role[]) then raise exception 'not_allowed'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.payment_status <> 'pending' then raise exception 'invalid_transition'; end if;
  if p_method = 'hyperpay' then
    select * into pay from public.hp_payments where checkout_id = p_ref and order_id = p_order and status = 'paid';
    if not found then raise exception 'payment_required:%', o.total_due; end if;
  elsif p_method not in ('card_terminal','cash') then raise exception 'invalid_input';
  end if;
  update public.orders set payment_status = 'paid', payment_method = p_method, payment_ref = coalesce(p_ref, p_method), paid_at = now() where id = p_order;
  insert into public.audit_log(actor, action, entity, entity_id, details)
  values (auth.uid(), 'payment', 'order', p_order, jsonb_build_object('method', p_method, 'total', o.total_due));
end $$;
grant execute on function public.record_order_payment(uuid, text, text) to authenticated;

-- ---------- guest app RPCs: party, companions, prefs, email ----------
create or replace function public.wl_party(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions; l uuid;
begin
  s := public.session_row(p_token);
  select z.lounge_id into l from public.dining_tables t join public.zones z on z.id = t.zone_id where t.id = s.table_id;
  return jsonb_build_object(
    'me', (select jsonb_build_object('id', c.id, 'name', c.name, 'membership_type', c.membership_type, 'fr_number', c.fr_number) from public.clients c where c.id = s.client_id),
    'party', s.party,
    'companions', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'relation', cc.relation, 'membership_type', k.membership_type,
        'checked_in', public.is_checked_in(k.id, l)) order by k.name)
      from public.client_companions cc join public.clients k on k.id = cc.companion_id where cc.client_id = s.client_id), '[]'::jsonb));
end $$;

create or replace function public.wl_add_companion(p_token uuid, p_fr text default null, p_phone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions; fr text := upper(trim(coalesce(p_fr, ''))); ph text := public.norm_phone(p_phone); k public.clients; n int;
begin
  s := public.session_row(p_token);
  if fr <> '' and fr !~ '^FR-' then fr := 'FR-' || regexp_replace(fr, '\D', '', 'g'); end if;
  if fr = '' and coalesce(ph, '') = '' then raise exception 'invalid_input'; end if;
  select count(*) into n from public.clients c where (fr = '' or upper(c.fr_number) = fr) and (coalesce(ph, '') = '' or public.norm_phone(c.phone) = ph) and c.id <> s.client_id;
  if n = 0 then raise exception 'contact_not_found'; end if;
  if n > 1 then raise exception 'invalid_contact'; end if;
  select * into k from public.clients c where (fr = '' or upper(c.fr_number) = fr) and (coalesce(ph, '') = '' or public.norm_phone(c.phone) = ph) and c.id <> s.client_id;
  insert into public.client_companions(client_id, companion_id, relation) values (s.client_id, k.id, 'companion') on conflict do nothing;
  update public.guest_sessions set party = (select array_agg(distinct x) from unnest(party || k.id) x) where token = p_token;
  return jsonb_build_object('id', k.id, 'name', k.name, 'membership_type', k.membership_type);
end $$;

create or replace function public.wl_set_party(p_token uuid, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  s := public.session_row(p_token);
  if exists (select 1 from unnest(coalesce(p_ids, '{}')) x where x not in (select companion_id from public.client_companions where client_id = s.client_id)) then
    raise exception 'invalid_contact';
  end if;
  update public.guest_sessions set party = coalesce(p_ids, '{}') where token = p_token;
end $$;

create or replace function public.wl_set_prefs(p_token uuid, p_serving_order text default null, p_allergies text[] default null, p_email text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  s := public.session_row(p_token);
  insert into public.client_prefs(client_id) values (s.client_id) on conflict do nothing;
  if p_serving_order in ('sequential','asap') then update public.client_prefs set serving_order = p_serving_order, updated_at = now() where client_id = s.client_id; end if;
  if p_allergies is not null then update public.client_prefs set allergies = p_allergies, updated_at = now() where client_id = s.client_id; end if;
  if p_email is not null then
    if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
    update public.clients set email = lower(trim(p_email)) where id = s.client_id;
  end if;
  return (select jsonb_build_object('serving_order', p.serving_order, 'allergies', p.allergies, 'email', c.email)
          from public.client_prefs p join public.clients c on c.id = p.client_id where p.client_id = s.client_id);
end $$;

-- the Cuisine app's one-call state: table, guest, prefs, party, menu flags, orders with ETA and payment
create or replace function public.cx_state(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.guest_sessions; base jsonb;
begin
  s := public.session_row(p_token);
  base := public.wl_state(p_token);
  return base
    || jsonb_build_object(
      'me', (select jsonb_build_object('id', c.id, 'name', c.name, 'first_name', split_part(c.name, ' ', 1), 'membership_type', c.membership_type,
              'fr_number', c.fr_number, 'email', c.email, 'member', c.is_member) from public.clients c where c.id = s.client_id),
      'prefs', coalesce((select jsonb_build_object('serving_order', serving_order, 'allergies', allergies) from public.client_prefs where client_id = s.client_id),
                        jsonb_build_object('serving_order', 'sequential', 'allergies', '{}'::text[])),
      'party_ids', s.party,
      'orders', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
        select jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'created_at', o.created_at, 'serving_order', o.serving_order,
          'kitchen_accepted_at', o.kitchen_accepted_at, 'ready_at', o.ready_at, 'served_at', o.served_at, 'rating', o.rating, 'decline_reason', o.decline_reason,
          'eta_at', case when o.kitchen_accepted_at is not null then o.kitchen_accepted_at + make_interval(mins => coalesce((select max(m.prep_max_minutes) from public.order_items oi join public.menu_items m on m.id = oi.menu_item_id where oi.order_id = o.id and oi.status <> 'cancelled'), 15)) end,
          'total_due', o.total_due, 'payment_status', o.payment_status,
          'feedback_token', (select f.id from public.feedback_requests f where f.order_id = o.id limit 1),
          'items', (select jsonb_agg(jsonb_build_object('name_ar', oi.name_ar, 'name_en', oi.name_en, 'qty', oi.qty, 'status', oi.status, 'course', oi.course,
                     'for', (select split_part(name, ' ', 1) from public.clients where id = oi.for_client_id), 'charge', oi.charge) order by oi.course nulls first)
                    from public.order_items oi where oi.order_id = o.id)) x
        from public.orders o
        where (o.client_id = s.client_id) and o.lounge_id is not null and o.created_at > now() - interval '1 day'
        order by o.created_at desc limit 10) q), '[]'::jsonb));
end $$;

-- menu for the Cuisine app: adds paid / focus / course to the session menu
create or replace function public.cx_menu(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m jsonb;
begin
  m := public.wl_menu(p_token);
  return m || jsonb_build_object(
    'categories', (select jsonb_agg(jsonb_build_object('id', id, 'name_ar', name_ar, 'name_en', name_en, 'icon', icon, 'course', course) order by sort) from public.menu_categories where active),
    'items', (select coalesce(jsonb_agg(i || jsonb_build_object('is_paid', mi.is_paid, 'paid_price', mi.paid_price, 'paid_for', mi.paid_for, 'focus', mi.focus,
                 'prep_min', mi.prep_min_minutes, 'prep_max', mi.prep_max_minutes)
                 order by mi.focus desc, (i->>'featured')::boolean desc, mi.name_ar), '[]'::jsonb)
              from jsonb_array_elements(m->'items') i join public.menu_items mi on mi.id = (i->>'id')::uuid),
    'vat_rate', (select vat_rate from public.settings where id = 1));
end $$;

-- ---------- feedback by email ----------
create table if not exists public.feedback_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  client_id uuid references public.clients(id),
  email text,
  status text not null default 'queued' check (status in ('queued','sent','no_email','failed','waiting_domain')),
  provider_id text, error text,
  created_at timestamptz not null default now(), sent_at timestamptz, opened_at timestamptz);
create table if not exists public.order_feedback (
  order_id uuid primary key references public.orders(id) on delete cascade,
  client_id uuid references public.clients(id),
  rating int not null check (rating between 1 and 5),
  food int check (food between 1 and 5), speed int check (speed between 1 and 5), service int check (service between 1 and 5),
  liked text[] not null default '{}',
  comment text,
  source text not null default 'email',
  created_at timestamptz not null default now());
alter table public.feedback_requests enable row level security;
alter table public.order_feedback enable row level security;
drop policy if exists fb_staff on public.feedback_requests;
create policy fb_staff on public.feedback_requests for select using ((select public.is_staff()));
drop policy if exists ofb_staff on public.order_feedback;
create policy ofb_staff on public.order_feedback for select using ((select public.is_staff()));

create table if not exists public.email_outbox (
  id bigint generated always as identity primary key,
  to_email text not null, subject text not null, html text not null, text_body text,
  kind text, ref uuid,
  status text not null default 'queued', provider_id text, error text,
  created_at timestamptz not null default now(), sent_at timestamptz);
alter table public.email_outbox enable row level security;
drop trigger if exists email_outbox_dispatch on public.email_outbox;
create trigger email_outbox_dispatch after insert on public.email_outbox for each row execute function public.trg_dispatch();

create or replace function public.feedback_email_html(p_req uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.feedback_requests; o public.orders; c public.clients; l public.lounges; base text := 'https://altanfeethi-cuisine.vercel.app'; stars text := ''; i int; items text;
begin
  select * into f from public.feedback_requests where id = p_req;
  select * into o from public.orders where id = f.order_id;
  select * into c from public.clients where id = f.client_id;
  select * into l from public.lounges where id = o.lounge_id;
  select string_agg(oi.qty || '× ' || oi.name_ar, ' · ') into items from public.order_items oi where oi.order_id = o.id and oi.status <> 'cancelled';
  for i in reverse 5..1 loop
    stars := stars || '<a href="' || base || '/f/' || f.id || '?r=' || i || '" style="display:inline-block;margin:0 4px;width:48px;height:48px;line-height:48px;border-radius:50%;background:' ||
      case when i >= 4 then '#A25436' else '#F5EAE7' end || ';color:' || case when i >= 4 then '#ffffff' else '#A25436' end || ';font-size:22px;text-decoration:none;font-family:Arial">★' || i || '</a>';
  end loop;
  return jsonb_build_object(
    'subject', 'كيف كانت تجربتك في ' || coalesce(l.name_ar, 'صالة التنفيذي') || '؟ · How was your experience?',
    'html', '<!doctype html><html dir="rtl" lang="ar"><body style="margin:0;background:#F4F1EE;font-family:Tahoma,Arial,sans-serif;color:#1C252C">'
      || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F1EE;padding:28px 12px"><tr><td align="center">'
      || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden">'
      || '<tr><td style="background:#1C252C;padding:34px 28px;text-align:center"><img src="' || base || '/brand/cuisine-light.png" alt="ALTANFEETHI Cuisine" width="150" style="display:block;margin:0 auto 6px"/></td></tr>'
      || '<tr><td style="padding:34px 30px 8px;text-align:center"><div style="font-size:13px;color:#A25436;letter-spacing:2px">' || coalesce(l.name_ar, '') || '</div>'
      || '<h1 style="margin:10px 0 6px;font-size:26px;line-height:1.35">شكراً لك ' || coalesce(split_part(c.name, ' ', 1), '') || '، نتمنى أنك استمتعت</h1>'
      || '<p style="margin:0;color:#6b7680;font-size:15px;line-height:1.7">طلبك ' || o.number || ' · ' || coalesce(items, '') || '</p></td></tr>'
      || '<tr><td style="padding:22px 20px 6px;text-align:center"><div style="font-size:16px;font-weight:bold;margin-bottom:14px">كيف تقيّم تجربتك؟</div>' || stars || '</td></tr>'
      || '<tr><td style="padding:22px 30px 8px;text-align:center"><a href="' || base || '/f/' || f.id || '" style="display:inline-block;background:linear-gradient(135deg,#CE7A5B,#A25436);background-color:#A25436;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;padding:15px 34px;border-radius:999px">شاركنا رأيك</a></td></tr>'
      || '<tr><td style="padding:18px 30px 30px;text-align:center;color:#6b7680;font-size:13px;line-height:1.7" dir="ltr">Thank you for dining with ALTANFEETHI Cuisine. Tap a star to rate your order ' || o.number || ' — it takes 10 seconds.</td></tr>'
      || '<tr><td style="background:#F5EAE7;padding:16px;text-align:center;font-size:12px;color:#A25436">التنفيذي كوزين · ALTANFEETHI Cuisine</td></tr>'
      || '</table></td></tr></table></body></html>',
    'text', 'شكراً لك. قيّم تجربتك: ' || base || '/f/' || f.id || chr(10) || 'Rate your experience: ' || base || '/f/' || f.id);
end $$;
revoke execute on function public.feedback_email_html(uuid) from public, anon, authenticated;

create or replace function public.trg_order_feedback() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.clients; f public.feedback_requests; e jsonb;
begin
  if new.status in ('served','completed') and old.status not in ('served','completed') and new.lounge_id is not null and new.client_id is not null then
    select * into c from public.clients where id = new.client_id;
    insert into public.feedback_requests(order_id, client_id, email, status)
    values (new.id, new.client_id, c.email, case when coalesce(c.email, '') = '' then 'no_email' else 'queued' end)
    on conflict (order_id) do nothing returning * into f;
    if f.id is not null and f.status = 'queued' then
      e := public.feedback_email_html(f.id);
      insert into public.email_outbox(to_email, subject, html, text_body, kind, ref) values (c.email, e->>'subject', e->>'html', e->>'text', 'feedback', f.id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists orders_feedback on public.orders;
create trigger orders_feedback after update of status on public.orders for each row execute function public.trg_order_feedback();

create or replace function public.feedback_info(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('order_number', o.number, 'created_at', o.created_at, 'first_name', split_part(c.name, ' ', 1),
    'lounge_ar', l.name_ar, 'lounge_en', l.name_en,
    'items', (select jsonb_agg(jsonb_build_object('name_ar', oi.name_ar, 'name_en', oi.name_en, 'qty', oi.qty, 'image_url', m.image_url))
              from public.order_items oi left join public.menu_items m on m.id = oi.menu_item_id where oi.order_id = o.id and oi.status <> 'cancelled'),
    'done', exists (select 1 from public.order_feedback x where x.order_id = o.id),
    'rating', (select rating from public.order_feedback x where x.order_id = o.id))
  from public.feedback_requests f join public.orders o on o.id = f.order_id left join public.clients c on c.id = f.client_id left join public.lounges l on l.id = o.lounge_id
  where f.id = p_token
$$;

create or replace function public.submit_feedback(p_token uuid, p_rating int, p_food int default null, p_speed int default null, p_service int default null,
  p_liked text[] default '{}', p_comment text default null, p_source text default 'email') returns void
language plpgsql security definer set search_path = '' as $$
declare f public.feedback_requests;
begin
  select * into f from public.feedback_requests where id = p_token;
  if not found then raise exception 'not_found'; end if;
  insert into public.order_feedback(order_id, client_id, rating, food, speed, service, liked, comment, source)
  values (f.order_id, f.client_id, p_rating, p_food, p_speed, p_service, coalesce(p_liked, '{}'), nullif(trim(p_comment), ''), coalesce(p_source, 'email'))
  on conflict (order_id) do update set rating = excluded.rating, food = excluded.food, speed = excluded.speed, service = excluded.service,
    liked = excluded.liked, comment = excluded.comment, source = excluded.source, created_at = now();
  update public.orders set rating = p_rating, rating_comment = nullif(trim(p_comment), ''), rated_at = now() where id = f.order_id;
  update public.feedback_requests set opened_at = coalesce(opened_at, now()) where id = p_token;
end $$;
grant execute on function public.feedback_info(uuid) to anon, authenticated;
grant execute on function public.submit_feedback(uuid, int, int, int, int, text[], text, text) to anon, authenticated;

-- ---------- SMS to the terminal manager on every escalation ----------
create or replace function public.escalation_sms(p_kind text, p_ref uuid, p_what text, p_case text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare lounge uuid; zone text; tbl text; ref text; waiter text; n int := 0; m record; body text;
begin
  if p_kind = 'order' then
    select o.lounge_id, z.name_ar, o.table_label, o.number, coalesce(pa.full_name, pw.full_name)
      into lounge, zone, tbl, ref, waiter
      from public.orders o left join public.zones z on z.id = o.zone_id left join public.profiles pa on pa.id = o.assigned_to
      left join public.profiles pw on pw.id = o.waiter_id and o.channel = 'waiter' where o.id = p_ref;
    if waiter is null then
      select string_agg(p.full_name, '، ') into waiter from public.orders o cross join lateral public.zone_waiters_on_shift(o.zone_id) x join public.profiles p on p.id = x where o.id = p_ref;
    end if;
  elsif p_kind = 'waiter_request' then
    select w.lounge_id, z.name_ar, t.label, w.number, pa.full_name into lounge, zone, tbl, ref, waiter
      from public.waiter_requests w join public.zones z on z.id = w.zone_id join public.dining_tables t on t.id = w.table_id
      left join public.profiles pa on pa.id = w.accepted_by where w.id = p_ref;
    if waiter is null then
      select string_agg(p.full_name, '، ') into waiter from public.waiter_requests w cross join lateral public.zone_waiters_on_shift(w.zone_id) x join public.profiles p on p.id = x where w.id = p_ref;
    end if;
  else
    return 0;
  end if;
  body := 'التنفيذي كوزين — تصعيد: ' || p_what
    || coalesce(' · ' || zone, '') || coalesce(' · طاولة ' || tbl, '')
    || ' · النادل: ' || coalesce(waiter, 'لا يوجد') || ' · ' || ref || coalesce(' · ' || p_case, '');
  for m in select p.phone from public.profiles p
           where p.active and p.role = 'manager' and p.phone is not null
             and exists (select 1 from public.terminal_admins ta where ta.profile_id = p.id and ta.terminal_id = public.terminal_of_lounge(lounge)) loop
    insert into public.sms_outbox(phone, body, kind, ref) values (public.norm_phone(m.phone), body, 'escalation', ref);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.escalation_sms(text, uuid, text, text) from public, anon, authenticated;

-- HAYAK escalations also SMS the terminal manager
do $$
declare d text := pg_get_functiondef('public.escalate_to_hayak(text,uuid,text)'::regprocedure);
  a text := $q$  select array_agg(x) into admins from public.terminal_admin_ids(term) x;$q$;
begin
  if position('escalation_sms' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'escalate_to_hayak changed; update migration 24'; end if;
  d := replace(d, a, $q$  perform public.escalation_sms(p_kind, p_ref, 'HAYAK: ' || why_ar, c.case_number);
$q$ || a);
  execute d;
end $$;

-- the one-minute watcher: same rules as migration 22, plus the SMS
create or replace function public.run_service_alerts() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare st public.settings; o record; w record; i record; n1 int := 0; n2 int := 0; n3 int := 0; n4 int := 0;
  today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  select * into st from public.settings where id = 1;
  for o in select id, number, table_label, lounge_id from public.orders
           where status = 'pending' and kitchen_late_at is null and created_at < now() - make_interval(mins => st.kitchen_accept_min) loop
    update public.orders set kitchen_late = true, kitchen_late_at = now() where id = o.id;
    perform public.notify_catering_admins(o.lounge_id,
      '⏱️ المطبخ لم يقبل الطلب خلال ' || st.kitchen_accept_min || ' دقائق', o.number || coalesce(' · طاولة ' || o.table_label, ''),
      '⏱️ Kitchen did not accept within ' || st.kitchen_accept_min || ' min', o.number || coalesce(' · table ' || o.table_label, ''),
      '/admin/orders', 'escalation');
    perform public.escalation_sms('order', o.id, 'المطبخ لم يقبل الطلب خلال ' || st.kitchen_accept_min || ' دقائق');
    n1 := n1 + 1;
  end loop;
  for w in select wr.id, wr.number, wr.lounge_id, t.label from public.waiter_requests wr join public.dining_tables t on t.id = wr.table_id
           where wr.status = 'requested' and wr.accept_late_at is null and wr.created_at < now() - make_interval(mins => st.waiter_accept_min) loop
    update public.waiter_requests set accept_late = true, accept_late_at = now() where id = w.id;
    perform public.notify_catering_admins(w.lounge_id,
      '🛎️ لم يقبل أي نادل النداء خلال ' || st.waiter_accept_min || ' دقيقة', 'طاولة ' || w.label || ' · ' || w.number,
      '🛎️ No waiter accepted the call within ' || st.waiter_accept_min || ' min', 'Table ' || w.label || ' · ' || w.number,
      '/admin/service', 'escalation');
    perform public.escalation_sms('waiter_request', w.id, 'لم يقبل أي نادل نداء الضيف خلال ' || st.waiter_accept_min || ' دقيقة');
    n2 := n2 + 1;
  end loop;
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
    perform public.escalation_sms('order', o.id, 'بلغ الطلب الحد الأدنى لوقت التحضير (' || o.name_ar || ' ' || o.pm || '–' || o.px || ' د)');
    n3 := n3 + 1;
  end loop;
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
revoke execute on function public.run_service_alerts() from public, anon, authenticated;

-- ---------- grants for the guest app (anon, token-checked inside) ----------
grant execute on function public.wl_quote(uuid, jsonb) to anon, authenticated;
grant execute on function public.wl_party(uuid) to anon, authenticated;
grant execute on function public.wl_add_companion(uuid, text, text) to anon, authenticated;
grant execute on function public.wl_set_party(uuid, uuid[]) to anon, authenticated;
grant execute on function public.wl_set_prefs(uuid, text, text[], text) to anon, authenticated;
grant execute on function public.cx_state(uuid) to anon, authenticated;
grant execute on function public.cx_menu(uuid) to anon, authenticated;
revoke execute on function public.item_charge(uuid, uuid) from public, anon;

-- ---------- demo data ----------
update public.profiles set phone = '0551000100' where full_name = 'نورة' and role = 'manager' and phone is null;
-- paid items: premium seafood and grills paid for guests and VIP; one item paid by everyone
update public.menu_items set is_paid = true, paid_price = 95, paid_for = array['guest','vip'] where name_en ilike '%hamour%';
update public.menu_items set is_paid = true, paid_price = 120, paid_for = array['guest','vip','gvip'] where name_en ilike '%lamb chops%';
update public.menu_items set is_paid = true, paid_price = 35, paid_for = array['all'] where name_en ilike '%fresh orange juice%';
-- focus items
update public.menu_items set focus = true where name_en ilike any (array['%haneeth%', '%arabic coffee%', '%basbousa%']);
-- a Royal member and Saud's travelling family, checked in at Riyadh
do $$
declare ruh uuid := (select id from public.lounges where name_en = 'Altanfeethi International Lounge'); saud uuid; f uuid; n uuid; a uuid; m uuid;
begin
  select id into saud from public.clients where fr_number = 'FR-100245';
  if not exists (select 1 from public.clients where fr_number = 'FR-300001') then
    insert into public.clients(name, client_type, phone, fr_number, is_member, member_tier, membership_type) values ('فيصل الشمري', 'individual', '0555000777', 'FR-300001', true, 'Royal', 'royal') returning id into f;
    insert into public.clients(name, client_type, phone, is_member, membership_type) values ('منيرة الشمري', 'individual', '0555000778', false, 'guest') returning id into m;
    insert into public.checkins(client_id, lounge_id, flight) values (f, ruh, 'SV 117'), (m, ruh, 'SV 117');
    insert into public.client_companions(client_id, companion_id, relation) values (f, m, 'spouse');
  end if;
  if saud is not null and not exists (select 1 from public.client_companions where client_id = saud) then
    insert into public.clients(name, client_type, phone, is_member, membership_type) values ('نوف الغامدي', 'individual', '0555000888', false, 'guest') returning id into n;
    insert into public.clients(name, client_type, phone, fr_number, is_member, member_tier, membership_type) values ('عبدالرحمن الغامدي', 'individual', '0555000889', 'FR-100246', true, 'Gold', 'vip') returning id into a;
    insert into public.checkins(client_id, lounge_id, flight) values (n, ruh, 'SV 1021'), (a, ruh, 'SV 1021');
    insert into public.client_companions(client_id, companion_id, relation) values (saud, n, 'spouse'), (saud, a, 'son');
  end if;
  insert into public.client_companions(client_id, companion_id, relation)
  select r.id, mo.id, 'family' from public.clients r, public.clients mo where r.name = 'ريم العنزي' and mo.name = 'محمد العنزي' on conflict do nothing;
  insert into public.client_prefs(client_id, serving_order, allergies) select id, 'sequential', array['nuts'] from public.clients where fr_number = 'FR-100245' on conflict do nothing;
end $$;
