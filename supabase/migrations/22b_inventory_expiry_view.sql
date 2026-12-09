-- 22b: stock expiry in the inventory view; the caterer back office may edit stock items.
create or replace view public.v_inventory_status with (security_invoker = true) as
 SELECT i.id, i.sku, i.name_ar, i.name_en, i.category, i.unit, i.qty_on_hand, i.reorder_level, i.par_level, i.unit_cost, i.supplier_id, i.location_id,
    i.shelf_life_days, i.active, i.created_at, i.updated_at, s.name AS supplier_name, l.name_ar AS location_ar, l.name_en AS location_en,
    round((i.qty_on_hand * i.unit_cost), 2) AS stock_value,
    CASE WHEN (i.qty_on_hand <= (0)::numeric) THEN 'out'::text WHEN (i.qty_on_hand <= i.reorder_level) THEN 'low'::text ELSE 'ok'::text END AS stock_state,
    i.expiry_date,
    (i.expiry_date - (now() at time zone 'Asia/Riyadh')::date) AS expiry_days_left
   FROM inventory_items i
     LEFT JOIN suppliers s ON s.id = i.supplier_id
     LEFT JOIN stock_locations l ON l.id = i.location_id;

drop policy if exists inv_write on public.inventory_items;
create policy inv_write on public.inventory_items for all
  using ((select public.has_role(array['admin','manager','storekeeper','caterer']::public.app_role[])))
  with check ((select public.has_role(array['admin','manager','storekeeper','caterer']::public.app_role[])));
