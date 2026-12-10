-- apply_order_payment: the local "vat" clashed with orders.vat ("column reference vat is ambiguous"), so every lounge order failed.
create or replace function public.apply_order_payment(p_order uuid, p jsonb, p_channel public.order_channel)
returns void language plpgsql security definer set search_path to '' as $function$
declare o public.orders; v_rate numeric; v_amt numeric; v_vat numeric; v_tot numeric; pay public.hp_payments; v_so text;
begin
  select * into o from public.orders where id = p_order;
  select s.vat_rate into v_rate from public.settings s where s.id = 1;
  select coalesce(sum(oi.charge * oi.qty), 0) into v_amt from public.order_items oi where oi.order_id = p_order and oi.status <> 'cancelled';
  v_vat := round(v_amt * v_rate, 2); v_tot := v_amt + v_vat;
  v_so := coalesce(nullif(p->>'serving_order', ''), (select cp.serving_order from public.client_prefs cp where cp.client_id = o.client_id), 'sequential');
  if v_so not in ('sequential','asap') then v_so := 'sequential'; end if;
  update public.orders set amount_due = v_amt, vat_due = v_vat, total_due = v_tot, serving_order = v_so,
    payment_status = case when v_tot = 0 then 'none' else 'pending' end where id = p_order;
  if v_tot > 0 and p_channel = 'customer' then
    select * into pay from public.hp_payments where id = nullif(p->>'payment_id', '')::uuid for update;
    if not found or pay.status <> 'paid' or pay.order_id is not null or pay.amount <> v_tot or pay.client_id is distinct from o.client_id then
      raise exception 'payment_required:%', v_tot;
    end if;
    update public.hp_payments set order_id = p_order where id = pay.id;
    update public.orders set payment_status = 'paid', payment_ref = pay.checkout_id, payment_method = 'hyperpay', paid_at = pay.paid_at where id = p_order;
  end if;
end $function$;
