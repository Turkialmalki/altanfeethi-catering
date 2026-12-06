-- Two lounges: RUH on the new system (Foodics branch fdx-branch-77310), JED still on Foodics.
insert into public.terminals(id, code, name_ar, name_en) values ('11111111-1111-4111-8111-111111111111', 'T1', 'الصالة 1', 'Terminal 1');
insert into public.lounges(id, terminal_id, code, name_ar, name_en, provider) values
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111111', 'RUH-INTL', 'الرياض الدولي', 'Riyadh International', 'new'),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111111', 'JED-DOM', 'جدة الداخلي', 'Jeddah Domestic', 'foodics');
insert into public.zones(id, lounge_id, name_ar, name_en) values
  ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', 'المنطقة أ', 'Zone A'),
  ('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222202', 'المنطقة ب', 'Zone B');
insert into public.dining_tables(id, zone_id, label, seats, code, foodics_id) values
  ('44444444-4444-4444-8444-444444444401', '33333333-3333-4333-8333-333333333301', 'A1', 4, 'ruh-a1', '8f2e4b10-a7c1-4f0e-9d33-19aa5d0c71a2'),
  ('44444444-4444-4444-8444-444444444402', '33333333-3333-4333-8333-333333333301', 'A2', 2, 'ruh-a2', null),
  ('44444444-4444-4444-8444-444444444403', '33333333-3333-4333-8333-333333333302', 'B1', 4, 'jed-b1', null);

insert into public.menu_categories(id, name_ar, name_en, icon, sort, active) values
  ('55555555-5555-4555-8555-555555555501', 'مشروبات', 'Drinks', 'cup', 1, true),
  ('55555555-5555-4555-8555-555555555502', 'فطور', 'Breakfast', 'egg', 2, true),
  ('55555555-5555-4555-8555-555555555503', 'حلويات', 'Desserts', 'cake', 3, false);
insert into public.menu_items(id, category_id, name_ar, name_en, desc_ar, desc_en, price, image_url, tags, station, prep_minutes, calories, featured, available) values
  ('66666666-6666-4666-8666-666666666601', '55555555-5555-4555-8555-555555555501', 'لاتيه', 'Latte', 'قهوة بالحليب', 'Coffee with milk', 18, 'https://img/latte.png', '{hot,coffee}', 'bar', 5, 120, true, true),
  ('66666666-6666-4666-8666-666666666602', '55555555-5555-4555-8555-555555555501', 'شاي', 'Tea', null, null, 10, null, null, 'bar', 3, 5, false, true),
  ('66666666-6666-4666-8666-666666666603', '55555555-5555-4555-8555-555555555502', 'بيض', 'Eggs', null, null, 25, null, '{}', 'kitchen', 12, 300, false, true),
  ('66666666-6666-4666-8666-666666666604', '55555555-5555-4555-8555-555555555502', 'بان كيك', 'Pancake', null, null, 22, null, null, 'kitchen', 10, 450, false, false),
  ('66666666-6666-4666-8666-666666666605', '55555555-5555-4555-8555-555555555503', 'كيك', 'Cake', null, null, 20, null, null, 'kitchen', 2, 500, false, true),
  ('66666666-6666-4666-8666-666666666606', '55555555-5555-4555-8555-555555555501', 'ماء', 'Water', null, null, 5, null, null, 'bar', 1, 0, false, true);
insert into public.modifiers(id, menu_item_id, name_ar, name_en, price_delta, active) values
  ('77777777-7777-4777-8777-777777777701', '66666666-6666-4666-8666-666666666601', 'شوت إضافي', 'Extra shot', 3, true),
  ('77777777-7777-4777-8777-777777777702', '66666666-6666-4666-8666-666666666601', 'حليب الشوفان', 'Oat milk', 2, false),
  ('77777777-7777-4777-8777-777777777703', '66666666-6666-4666-8666-666666666601', 'سكر', 'Sugar', 0, true);
-- Eggs: none left in RUH; Water: recipes say 0 portions left everywhere
insert into public.lounge_menu(lounge_id, menu_item_id, active, stock_qty) values
  ('22222222-2222-4222-8222-222222222201', '66666666-6666-4666-8666-666666666603', true, 0),
  ('22222222-2222-4222-8222-222222222201', '66666666-6666-4666-8666-666666666602', true, 50);
insert into public.test_availability values ('66666666-6666-4666-8666-666666666606', 0);

insert into public.id_mappings(entity, foodics_id, new_id) values
  ('lounge', 'fdx-branch-77310', '22222222-2222-4222-8222-222222222201'),
  ('lounge', 'fdx-branch-77320', '22222222-2222-4222-8222-222222222202'),
  ('product', 'fdx-prod-latte', '66666666-6666-4666-8666-666666666601'),
  ('modifier', 'fdx-opt-shot', '77777777-7777-4777-8777-777777777701'),
  ('category', 'fdx-cat-drinks', '55555555-5555-4555-8555-555555555501');
update public.fx_settings set waiter_product_id = 'a312bc11-879f-453d-b543-dbe0f43f875b' where id = 1;
