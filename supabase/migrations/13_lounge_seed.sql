-- Demo data for lounge catering: two terminals, lounges, zones, tables, waiter shifts, guests and check-ins.
do $$
declare
  t1 uuid; t2 uuid; l1 uuid; l2 uuid; za uuid; zb uuid; zc uuid; zj uuid;
  w1 uuid := (select id from auth.users where email = 'waiter@altanfeethi.demo');
  w2 uuid := (select id from auth.users where email = 'waiter2@altanfeethi.demo');
  w3 uuid := (select id from auth.users where email = 'waiter3@altanfeethi.demo');
  mgr uuid := (select id from auth.users where email = 'manager@altanfeethi.demo');
  day0 timestamptz := date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
  s uuid; c_member uuid; c_laila uuid; c_moh uuid; c_reem uuid; c_turki uuid; c_khalid uuid; c_hind uuid;
begin
  insert into public.terminals(code, name_ar, name_en) values
    ('RUH-T1', 'مطار الملك خالد الدولي — مبنى 1', 'King Khalid Intl. Airport — Terminal 1') returning id into t1;
  insert into public.terminals(code, name_ar, name_en) values
    ('JED-T1', 'مطار الملك عبدالعزيز الدولي — مبنى 1', 'King Abdulaziz Intl. Airport — Terminal 1') returning id into t2;

  insert into public.lounges(terminal_id, code, name_ar, name_en, crm_lounge_id) values
    (t1, 'RUH-INTL', 'صالة التنفيذي الدولية', 'Altanfeethi International Lounge', 'CRM-LNG-0101') returning id into l1;
  insert into public.lounges(terminal_id, code, name_ar, name_en, crm_lounge_id) values
    (t2, 'JED-INTL', 'صالة التنفيذي — جدة', 'Altanfeethi Lounge — Jeddah', 'CRM-LNG-0201') returning id into l2;

  insert into public.zones(lounge_id, name_ar, name_en, sort) values (l1, 'المنطقة أ — الإطلالة', 'Zone A — Apron view', 1) returning id into za;
  insert into public.zones(lounge_id, name_ar, name_en, sort) values (l1, 'المنطقة ب — العائلات', 'Zone B — Family', 2) returning id into zb;
  insert into public.zones(lounge_id, name_ar, name_en, sort) values (l1, 'المنطقة ج — الأعمال', 'Zone C — Business', 3) returning id into zc;
  insert into public.zones(lounge_id, name_ar, name_en, sort) values (l2, 'الصالة الرئيسية', 'Main hall', 1) returning id into zj;

  insert into public.dining_tables(zone_id, label, seats, code, foodics_id) values
    (za, 'A1', 2, 'ruh-a1', 'fdx-9a71c2'), (za, 'A2', 4, 'ruh-a2', 'fdx-9a71c3'), (za, 'A3', 4, 'ruh-a3', null), (za, 'A4', 6, 'ruh-a4', null),
    (zb, 'B1', 6, 'ruh-b1', 'fdx-9b0410'), (zb, 'B2', 4, 'ruh-b2', null), (zb, 'B3', 4, 'ruh-b3', null),
    (zc, 'C1', 2, 'ruh-c1', null), (zc, 'C2', 2, 'ruh-c2', null), (zc, 'C3', 4, 'ruh-c3', null),
    (zj, 'J1', 4, 'jed-j1', null), (zj, 'J2', 4, 'jed-j2', null), (zj, 'J3', 6, 'jed-j3', null);

  -- Foodics id mapping (printed codes, favourites, reorder, history keep working)
  insert into public.id_mappings(entity, foodics_id, new_id) values ('lounge', 'fdx-branch-77310', l1), ('lounge', 'fdx-branch-77320', l2);
  insert into public.id_mappings(entity, foodics_id, new_id) select 'table', foodics_id, id from public.dining_tables where foodics_id is not null;
  insert into public.id_mappings(entity, foodics_id, new_id) values ('table', '8f2e4b10-a7c1-4f0e-9d33-19aa5d0c71a2', (select id from public.dining_tables where code = 'ruh-a2'));
  insert into public.id_mappings(entity, foodics_id, new_id)
    select 'product', 'fdx-p-' || lpad(row_number() over (order by name_en)::text, 4, '0'), id from public.menu_items;

  -- the terminal-scoped catering admin: Noura manages Riyadh only
  insert into public.terminal_admins(profile_id, terminal_id) values (mgr, t1);

  -- shifts: Fahd A+B and Sara C on shift now; Abdullah covers Jeddah tomorrow (so Jeddah has nobody now)
  insert into public.shifts(profile_id, role_label, starts_at, ends_at, status) values (w1, 'نادل', day0 + interval '6 hours', day0 + interval '23 hours 59 minutes', 'scheduled') returning id into s;
  insert into public.shift_zones values (s, za), (s, zb);
  insert into public.shifts(profile_id, role_label, starts_at, ends_at, status) values (w2, 'نادل', day0 + interval '6 hours', day0 + interval '23 hours 59 minutes', 'scheduled') returning id into s;
  insert into public.shift_zones values (s, zc);
  insert into public.shifts(profile_id, role_label, starts_at, ends_at, status) values (w3, 'نادل', day0 + interval '1 day 6 hours', day0 + interval '1 day 14 hours', 'scheduled') returning id into s;
  insert into public.shift_zones values (s, zj);
  insert into public.shifts(profile_id, role_label, starts_at, ends_at, status) values (w1, 'نادل', day0 + interval '1 day 6 hours', day0 + interval '1 day 14 hours', 'scheduled') returning id into s;
  insert into public.shift_zones values (s, za), (s, zb), (s, zc);

  -- guests and members (CRM contacts)
  select id into c_member from public.clients where profile_id = (select id from auth.users where email = 'customer@altanfeethi.demo');
  update public.clients set phone = '0501234567', fr_number = 'FR-100245', is_member = true, member_tier = 'Platinum', client_type = 'individual' where id = c_member;
  insert into public.clients(name, client_type, phone, fr_number, is_member, member_tier) values ('ليلى الحربي', 'individual', '0555000111', 'FR-200318', true, 'Gold') returning id into c_laila;
  insert into public.clients(name, client_type, phone) values ('محمد العنزي', 'individual', '0555000222') returning id into c_moh;
  insert into public.clients(name, client_type, phone) values ('ريم العنزي', 'individual', '0555000222') returning id into c_reem;
  insert into public.clients(name, client_type, phone) values ('تركي الشمري', 'individual', '0555000333') returning id into c_turki;
  insert into public.clients(name, client_type, phone, fr_number, is_member, member_tier) values ('خالد القرني', 'individual', '0555000444', 'FR-300577', true, 'Silver') returning id into c_khalid;
  insert into public.clients(name, client_type, phone) values ('هند الدوسري', 'individual', '0555000555') returning id into c_hind;

  insert into public.checkins(client_id, lounge_id, flight, checked_in_at) values
    (c_member, l1, 'SV 1023 → LHR', now() - interval '35 minutes'),
    (c_laila, l1, 'SV 117 → CDG', now() - interval '50 minutes'),
    (c_moh, l1, 'SV 552 → DXB', now() - interval '20 minutes'),
    (c_reem, l1, 'SV 552 → DXB', now() - interval '20 minutes'),
    (c_hind, l2, 'SV 301 → CAI', now() - interval '15 minutes');
  insert into public.checkins(client_id, lounge_id, flight, checked_in_at, checked_out_at) values
    (c_khalid, l1, 'SV 035 → JFK', now() - interval '2 hours', now() - interval '12 minutes');

  -- Foodics-era favourites for the member (mapped product ids)
  insert into public.favorites(client_id, menu_item_id, foodics_product_id)
    select c_member, m.new_id, m.foodics_id from public.id_mappings m where m.entity = 'product'
      and m.new_id in (select id from public.menu_items where available order by featured desc, name_en limit 3);
end $$;

-- menu details: calories and preparation time where missing
update public.menu_items m set calories = case
    when c.name_en ilike '%drink%' or c.name_en ilike '%beverage%' then 90 + (abs(hashtext(m.name_en)) % 160)
    when c.name_en ilike '%dessert%' or c.name_en ilike '%sweet%' then 320 + (abs(hashtext(m.name_en)) % 260)
    else 420 + (abs(hashtext(m.name_en)) % 480) end
  from public.menu_categories c where c.id = m.category_id and m.calories is null;
update public.menu_items set calories = 300 where calories is null;
