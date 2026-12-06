-- 20. Foodics facade: the UAT Aeo.Foodics.Webhook requires "entity" {type, id} besides "order"
-- (in the integration repo that property is commented out, but the deployed UAT build still validates it).
-- Send both so either version accepts the update. Verified against UAT on 6 Dec 2026: HTTP 200.
create or replace function public.fx_webhook_payload(o public.orders) returns jsonb language sql stable as $$
  select case when x.st is null then null else jsonb_build_object(
      'event', 'application.order.updated',
      'business', jsonb_build_object('name', 'Altanfeethi Catering', 'reference', 0),
      'entity', jsonb_build_object('type', 'order', 'id', o.id::text),
      'order', jsonb_build_object('id', o.id::text, 'status', x.st, 'delivery_status', x.ds, 'reference', public.fx_ref(o.number),
        'updated_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS'))) end
  from (select
          case o.status when 'confirmed' then 2 when 'preparing' then 2 when 'ready' then 2 when 'served' then 2
            when 'completed' then 4 when 'cancelled' then case when o.decline_reason is not null then 3 else 7 end end st,
          case o.status when 'confirmed' then 1 when 'preparing' then 1 when 'ready' then 2 when 'served' then 5
            when 'completed' then 6 end ds) x
$$;
revoke execute on function public.fx_webhook_payload(public.orders) from public, anon, authenticated;
