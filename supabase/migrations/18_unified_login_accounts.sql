-- One sign-in for every staff role; guests never create accounts (they use the table web link).
-- Adds the Caterer back-office role from WI 50471 and an account for each kind of user.

create or replace function public.is_caterer() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'caterer' from public.profiles where id = auth.uid() and active), false)
$$;

-- caterer back office: menu (categories, products, modifiers) and per-lounge stock
drop policy if exists cat_write on public.menu_categories;
create policy cat_write on public.menu_categories for all using ((select public.is_manager()) or (select public.is_caterer())) with check ((select public.is_manager()) or (select public.is_caterer()));
drop policy if exists mi_write on public.menu_items;
create policy mi_write on public.menu_items for all using ((select public.is_manager()) or (select public.is_caterer())) with check ((select public.is_manager()) or (select public.is_caterer()));
drop policy if exists mod_write on public.modifiers;
create policy mod_write on public.modifiers for all using ((select public.is_manager()) or (select public.is_caterer())) with check ((select public.is_manager()) or (select public.is_caterer()));
drop policy if exists lm_write on public.lounge_menu;
create policy lm_write on public.lounge_menu for all
  using ((select public.can_manage_terminal(public.terminal_of_lounge(lounge_id))) or (select public.is_caterer()))
  with check ((select public.can_manage_terminal(public.terminal_of_lounge(lounge_id))) or (select public.is_caterer()));

-- no self sign-up: accounts are created by an administrator (or a terminal manager for their own terminal)
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if session_user = 'supabase_auth_admin' and coalesce(new.raw_user_meta_data->>'invited_by', '') = '' then
    raise exception 'signup_disabled';
  end if;
  insert into public.profiles(id, full_name, phone, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)), new.raw_user_meta_data->>'phone', 'staff');
  return new;
end $$;

-- create an account for any staff role
create or replace function public.admin_create_user(p_name text, p_email text, p_phone text, p_password text, p_role public.app_role, p_terminal uuid, p_job text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid := gen_random_uuid(); me public.app_role := public.my_role();
begin
  if p_role = 'customer' then raise exception 'guests_have_no_accounts'; end if;
  if me = 'admin' then null;
  elsif me = 'manager' and p_role in ('waiter','chef','staff') and p_terminal is not null and public.can_manage_terminal(p_terminal) then null;
  else raise exception 'not_allowed'; end if;
  if p_role in ('manager','waiter') and p_terminal is null then raise exception 'terminal_required'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'weak_password'; end if;
  if coalesce(trim(p_email),'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if exists (select 1 from auth.users where lower(email) = lower(trim(p_email))) then raise exception 'email_taken'; end if;
  insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', lower(trim(p_email)), extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name, 'phone', p_phone, 'invited_by', auth.uid()), now(), now(), '', '', '', '');
  insert into auth.identities(id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v, v::text, jsonb_build_object('sub', v::text, 'email', lower(trim(p_email)), 'email_verified', true), 'email', now(), now(), now());
  update public.profiles set role = p_role, full_name = p_name, phone = p_phone, job_title = nullif(p_job, ''), terminal_id = p_terminal where id = v;
  if p_role = 'manager' then insert into public.terminal_admins(profile_id, terminal_id) values (v, p_terminal) on conflict do nothing; end if;
  insert into public.audit_log(actor, action, entity, entity_id, details) values (auth.uid(), 'create', 'account', v, jsonb_build_object('role', p_role, 'email', lower(trim(p_email))));
  return v;
end $$;

-- change an account's role / terminal / active flag (admin only; a manager may (de)activate staff of their own terminal)
create or replace function public.admin_update_user(p_id uuid, p_role public.app_role, p_terminal uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.app_role := public.my_role(); cur public.profiles;
begin
  select * into cur from public.profiles where id = p_id;
  if not found then raise exception 'not_found'; end if;
  if p_id = auth.uid() and (p_active = false or p_role <> cur.role) then raise exception 'cannot_change_self'; end if;
  if p_role = 'customer' and cur.role <> 'customer' then raise exception 'guests_have_no_accounts'; end if;
  if me = 'admin' then null;
  elsif me = 'manager' and cur.role in ('waiter','chef','staff') and p_role = cur.role and cur.terminal_id is not null and public.can_manage_terminal(cur.terminal_id)
        and p_terminal is not distinct from cur.terminal_id then null;
  else raise exception 'not_allowed'; end if;
  update public.profiles set role = p_role, terminal_id = p_terminal, active = p_active where id = p_id;
  delete from public.terminal_admins where profile_id = p_id and (p_role <> 'manager' or terminal_id is distinct from p_terminal);
  if p_role = 'manager' and p_terminal is not null then insert into public.terminal_admins(profile_id, terminal_id) values (p_id, p_terminal) on conflict do nothing; end if;
  insert into public.audit_log(actor, action, entity, entity_id, details) values (auth.uid(), 'update', 'account', p_id,
    jsonb_build_object('role', p_role, 'terminal', p_terminal, 'active', p_active, 'was', jsonb_build_object('role', cur.role, 'active', cur.active)));
end $$;

-- ---------- one demo account for every kind of user (password Demo@2026) ----------
do $$
declare ruh uuid := (select id from public.terminals where code = 'RUH-T1'); jed uuid := (select id from public.terminals where code = 'JED-T1');
  r record; v uuid;
begin
  for r in select * from (values
      ('caterer@altanfeethi.demo', 'لمى العتيبي', 'caterer'::public.app_role, null::uuid, 'مديرة المكتب الخلفي للمتعهد', '0551000101'),
      ('manager.jed@altanfeethi.demo', 'هيفاء المالكي', 'manager', jed, 'مديرة صالة جدة', '0551000102'),
      ('chef.jed@altanfeethi.demo', 'الشيف سلطان القرني', 'chef', jed, 'طاهٍ — جدة', '0551000103')) x(email, name, role, term, job, phone)
  loop
    if exists (select 1 from auth.users where email = r.email) then continue; end if;
    v := gen_random_uuid();
    insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', r.email, extensions.crypt('Demo@2026', extensions.gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', r.name, 'phone', r.phone, 'invited_by', 'seed'), now(), now(), '', '', '', '');
    insert into auth.identities(id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v, v::text, jsonb_build_object('sub', v::text, 'email', r.email, 'email_verified', true), 'email', now(), now(), now());
    update public.profiles set role = r.role, full_name = r.name, job_title = r.job, terminal_id = r.term, phone = r.phone where id = v;
    if r.role = 'manager' then insert into public.terminal_admins(profile_id, terminal_id) values (v, r.term) on conflict do nothing; end if;
  end loop;
  update public.profiles set terminal_id = ruh where id in (select id from auth.users where email in ('chef@altanfeethi.demo','chef2@altanfeethi.demo','manager@altanfeethi.demo'));
  update public.profiles set job_title = 'مديرة صالة الرياض' where id = (select id from auth.users where email = 'manager@altanfeethi.demo');
end $$;
