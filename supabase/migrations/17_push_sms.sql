-- Device notifications (Web Push) and SMS, dispatched by the `dispatch` edge function.
create extension if not exists pg_net;

-- ---------- push subscriptions (staff/members by profile, web-link guests by contact) ----------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  check (profile_id is not null or client_id is not null)
);
alter table public.push_subscriptions enable row level security;
create policy ps_own on public.push_subscriptions for select using (profile_id = (select auth.uid()));

create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  insert into public.push_subscriptions(profile_id, endpoint, p256dh, auth, user_agent) values (auth.uid(), p_endpoint, p_p256dh, p_auth, p_ua)
  on conflict (endpoint) do update set profile_id = excluded.profile_id, client_id = null, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and (profile_id = auth.uid() or profile_id is null)
$$;
create or replace function public.wl_push_subscribe(p_token uuid, p_endpoint text, p_p256dh text, p_auth text, p_ua text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.guest_sessions;
begin
  s := public.session_row(p_token);
  insert into public.push_subscriptions(client_id, endpoint, p256dh, auth, user_agent) values (s.client_id, p_endpoint, p_p256dh, p_auth, p_ua)
  on conflict (endpoint) do update set client_id = excluded.client_id, profile_id = null, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
grant execute on function public.wl_push_subscribe(uuid, text, text, text, text) to anon, authenticated;

-- ---------- outboxes ----------
create table public.push_outbox (
  id bigserial primary key,
  profile_id uuid, client_id uuid,
  title_ar text, body_ar text, title_en text, body_en text, link text, tag text,
  status text not null default 'pending', devices int, error text,
  created_at timestamptz not null default now(), sent_at timestamptz
);
create table public.sms_outbox (
  id bigserial primary key,
  phone text not null,
  body text not null,
  kind text not null,            -- otp | order | waiter_request
  ref text,
  status text not null default 'pending',   -- pending | sent | simulated | failed
  provider text, provider_id text, error text,
  created_at timestamptz not null default now(), sent_at timestamptz
);
alter table public.push_outbox enable row level security;
alter table public.sms_outbox enable row level security;
create policy po_read on public.push_outbox for select using ((select public.is_manager()));
create policy so_read on public.sms_outbox for select using ((select public.is_manager()));
alter publication supabase_realtime add table public.sms_outbox;

-- hand each new row to the dispatcher right away
create or replace function public.trg_dispatch() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://jqolksbjgobfbtstpxtd.supabase.co/functions/v1/dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_2AiqptfZidTB5JblsNX40g_eSV-yrqA'),
    body := jsonb_build_object('table', tg_table_name, 'id', new.id));
  return new;
end $$;
create trigger push_outbox_dispatch after insert on public.push_outbox for each row execute function public.trg_dispatch();
create trigger sms_outbox_dispatch after insert on public.sms_outbox for each row execute function public.trg_dispatch();

-- every in-app notification also goes to the person's devices
create or replace function public.trg_notification_push() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.push_subscriptions where profile_id = new.profile_id) then
    insert into public.push_outbox(profile_id, title_ar, body_ar, title_en, body_en, link, tag)
    values (new.profile_id, new.title, new.body, coalesce(new.title_en, new.title), coalesce(new.body_en, new.body), new.link, new.kind);
  end if;
  return new;
end $$;
create trigger notifications_push after insert on public.notifications for each row execute function public.trg_notification_push();

-- safety net: retry anything still pending after a minute
create or replace function public.redispatch_pending() returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select 'push_outbox' t, id from public.push_outbox where status = 'pending' and created_at < now() - interval '1 minute' and created_at > now() - interval '1 hour'
           union all select 'sms_outbox', id from public.sms_outbox where status = 'pending' and created_at < now() - interval '1 minute' and created_at > now() - interval '1 hour' loop
    perform net.http_post(url := 'https://jqolksbjgobfbtstpxtd.supabase.co/functions/v1/dispatch',
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_2AiqptfZidTB5JblsNX40g_eSV-yrqA'),
      body := jsonb_build_object('table', r.t, 'id', r.id));
    n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('catering-redispatch', '* * * * *', $$select public.redispatch_pending()$$);

-- ---------- SMS: OTP for the web link ----------
create or replace function public.wl_request_otp(p_code text, p_phone text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare ph text := public.norm_phone(p_phone); v_code text; contacts jsonb;
begin
  perform public.table_info(p_code);
  if ph !~ '^05[0-9]{8}$' then raise exception 'INVALID_MOBILE'; end if;
  if (select count(*) from public.guest_otps where phone = ph and created_at > now() - interval '1 day') >= 10 then raise exception 'TOO_MANY_ATTEMPTS'; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'first_name', split_part(name, ' ', 1), 'member', is_member) order by name) into contacts
    from public.clients where public.norm_phone(phone) = ph;
  if contacts is null then raise exception 'GUEST_NOT_FOUND'; end if;
  v_code := lpad((floor(random() * 10000))::int::text, 4, '0');
  insert into public.guest_otps(phone, code, expires_at) values (ph, v_code, now() + interval '30 minutes');
  insert into public.sms_outbox(phone, body, kind, ref)
  values (ph, 'التنفيذي: رمز التحقق ' || v_code || ' صالح لمدة 30 دقيقة. لا تشاركه مع أحد.' || chr(10) || 'Altanfeethi code: ' || v_code, 'otp', p_code);
  return jsonb_build_object('contacts', contacts, 'demo_code', v_code, 'masked', '•••• ' || right(ph, 4));
end $$;

-- ---------- guest updates: members get in-app + push; web-link guests get push + SMS ----------
create or replace function public.guest_notify(p_entity text, p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare cust uuid; cl uuid; ref text; tbl text; ph text; ar text; en text;
  t_ar text := 'تحديث بشأن طلب الطعام الخاص بك'; t_en text := 'Update on your food order';
begin
  if current_setting('app.migrating', true) = 'on' then return; end if;
  if p_entity = 'order' then
    select customer_id, client_id, number into cust, cl, ref from public.orders where id = p_id;
    ar := case p_status when 'created' then 'تم استلام طلبك. رقم الطلب ' || ref when 'in_progress' then 'طلبك قيد التنفيذ.'
      when 'ready' then 'طلبك جاهز وسيصلك النادل قريباً.' when 'cancelled' then 'لقد تم إلغاء طلبك.' end;
    en := case p_status when 'created' then 'Your order was received. Reference ' || ref when 'in_progress' then 'Your order is in progress.'
      when 'ready' then 'Your order is ready — your waiter is bringing it.' when 'cancelled' then 'Your order has been cancelled.' end;
  elsif p_entity = 'waiter_request' then
    select customer_id, client_id, number into cust, cl, ref from public.waiter_requests where id = p_id;
    t_ar := 'طلب النادل'; t_en := 'Waiter request';
    ar := case p_status when 'requested' then 'تم استلام طلبك ' || ref || '. يرجى الانتظار بضع دقائق وسيكون النادل في خدمتك.'
      when 'on_the_way' then 'النادل في الطريق إليك.' when 'completed' then 'تم إكمال طلبك.' end;
    en := case p_status when 'requested' then 'Request ' || ref || ' received. Please wait a few minutes and a waiter will be there for you.'
      when 'on_the_way' then 'Your waiter is on the way.' when 'completed' then 'Your request is completed.' end;
  else return;
  end if;
  if ar is null then return; end if;
  if cust is not null then
    perform public.notify2(cust, t_ar, ar, t_en, en, '/app/customer', 'guest');   -- in-app; device push follows from the notification
    return;
  end if;
  if cl is null then return; end if;
  -- web-link guest: device push if they allowed it, SMS for the moments that matter
  if exists (select 1 from public.push_subscriptions where client_id = cl) then
    insert into public.push_outbox(client_id, title_ar, body_ar, title_en, body_en, tag) values (cl, t_ar, ar, t_en, en, p_entity || ':' || p_id);
  end if;
  if (p_entity = 'order' and p_status in ('created','ready','cancelled')) or (p_entity = 'waiter_request' and p_status = 'on_the_way') then
    select public.norm_phone(phone) into ph from public.clients where id = cl;
    if ph is not null then
      insert into public.sms_outbox(phone, body, kind, ref) values (ph, 'التنفيذي: ' || ar || chr(10) || 'Altanfeethi: ' || en, p_entity, ref);
    end if;
  end if;
end $$;

-- the order 'created' moment for members was the only notification sent outside guest_notify: nothing else to change

-- VAPID key pair for Web Push: generated by the dispatcher on first use and kept in the vault
create or replace function public.dispatch_config() returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('vapid_public', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_public'),
                            'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private'))
$$;
create or replace function public.dispatch_store_vapid(p_public text, p_private text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(4711);
  if exists (select 1 from vault.secrets where name = 'vapid_private') then return; end if;
  perform vault.create_secret(p_public, 'vapid_public');
  perform vault.create_secret(p_private, 'vapid_private');
end $$;
revoke execute on function public.dispatch_config() from public, anon, authenticated;
revoke execute on function public.dispatch_store_vapid(text, text) from public, anon, authenticated;
grant execute on function public.dispatch_config() to service_role;
grant execute on function public.dispatch_store_vapid(text, text) to service_role;
-- the public half is public by design: browsers need it to subscribe
create or replace function public.push_public_key() returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'vapid_public'
$$;
grant execute on function public.push_public_key() to anon, authenticated;
