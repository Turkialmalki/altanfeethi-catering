-- 21. Foodics facade: also record the webhook's reply for an update that a newer step replaced after it was sent,
-- so the monitor shows its real result instead of "waiting". Superseded updates are still never re-sent.
create or replace function public.fx_webhook_reconcile() returns int language plpgsql security definer set search_path = '' as $$
declare r record; resp record; n int := 0;
begin
  for r in select * from public.fx_webhook_outbox
           where sent_at is null and (not superseded or request_id is not null) and created_at > now() - interval '1 day' order by id loop
    if r.request_id is not null then
      select h.status_code, h.error_msg, h.timed_out into resp from net._http_response h where h.id = r.request_id;
      if found then
        if resp.status_code between 200 and 299 then
          update public.fx_webhook_outbox set sent_at = now(), last_status = resp.status_code, last_error = null where id = r.id;
          continue;
        end if;
        update public.fx_webhook_outbox set last_status = resp.status_code,
          last_error = left(coalesce(resp.error_msg, case when resp.timed_out then 'timed out' end, 'HTTP ' || resp.status_code), 500)
          where id = r.id;
      elsif r.last_attempt_at > now() - interval '2 minutes' then
        continue;
      end if;
    end if;
    if r.superseded then continue; end if;
    if r.attempts < 6 then
      perform public.fx_webhook_post(r.id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.fx_webhook_reconcile() from public, anon, authenticated;
