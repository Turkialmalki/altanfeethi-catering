-- 23: Kitchen (or bar) rings the waiter again for an order that is ready to deliver.
create or replace function public.ping_waiter(p_order uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare o public.orders; n int := 0; w uuid[];
begin
  if not public.has_role(array['chef','manager','admin']::public.app_role[]) then raise exception 'not_allowed'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'not_found'; end if;
  if o.status <> 'ready' then raise exception 'invalid_transition'; end if;
  if coalesce(o.assigned_to, case when o.channel = 'waiter' then o.waiter_id end) is not null then
    w := array[coalesce(o.assigned_to, o.waiter_id)];
  elsif o.zone_id is not null then
    select array_agg(x) into w from public.zone_waiters_on_shift(o.zone_id) x;
  end if;
  foreach p_order in array coalesce(w, '{}') loop
    perform public.notify2(p_order, '🔔 المطبخ يناديك — الطلب جاهز للتسليم', 'الطلب ' || o.number || coalesce(' — طاولة ' || o.table_label, ''),
      '🔔 Kitchen is calling — order ready to deliver', 'Order ' || o.number || coalesce(' — table ' || o.table_label, ''), '/app/waiter', 'ready');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.ping_waiter(uuid) from public, anon;
grant execute on function public.ping_waiter(uuid) to authenticated;
