-- Order tracking in the guest app: who is serving, the dishes' photos (for the rating screen and "order again"), and an estimate before the kitchen accepts.
create or replace function public.cx_state(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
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
          'prep_max', coalesce((select max(m.prep_max_minutes) from public.order_items oi join public.menu_items m on m.id = oi.menu_item_id where oi.order_id = o.id and oi.status <> 'cancelled'), 15),
          'prep_min', coalesce((select max(m.prep_min_minutes) from public.order_items oi join public.menu_items m on m.id = oi.menu_item_id where oi.order_id = o.id and oi.status <> 'cancelled'), 5),
          'eta_at', case when o.kitchen_accepted_at is not null then o.kitchen_accepted_at + make_interval(mins => coalesce((select max(m.prep_max_minutes) from public.order_items oi join public.menu_items m on m.id = oi.menu_item_id where oi.order_id = o.id and oi.status <> 'cancelled'), 15)) end,
          'waiter', (select split_part(p.full_name, ' ', 1) from public.profiles p where p.id = o.assigned_to),
          'total_due', o.total_due, 'payment_status', o.payment_status,
          'feedback_token', (select f.id from public.feedback_requests f where f.order_id = o.id limit 1),
          'items', (select jsonb_agg(jsonb_build_object('menu_item_id', oi.menu_item_id, 'image_url', m.image_url, 'name_ar', oi.name_ar, 'name_en', oi.name_en, 'qty', oi.qty, 'status', oi.status,
                     'course', oi.course, 'notes', oi.notes, 'for_id', oi.for_client_id,
                     'for', (select split_part(name, ' ', 1) from public.clients where id = oi.for_client_id), 'charge', oi.charge) order by oi.course nulls first)
                    from public.order_items oi left join public.menu_items m on m.id = oi.menu_item_id where oi.order_id = o.id)) x
        from public.orders o
        where (o.client_id = s.client_id) and o.lounge_id is not null and o.created_at > now() - interval '1 day'
        order by o.created_at desc limit 10) q), '[]'::jsonb));
end $function$;
