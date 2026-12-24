-- When a deal is called off, its offer no longer says "Accepted".
create or replace function public.close_offer_on_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.offers set status = 'withdrawn' where id = new.offer_id and status = 'accepted';
  return null;
end $$;
revoke execute on function public.close_offer_on_cancel from public, anon, authenticated;
create trigger deals_cancel_closes_offer after update of status on public.deals
  for each row when (new.status = 'cancelled' and old.status is distinct from new.status)
  execute function public.close_offer_on_cancel();
update public.offers o set status = 'withdrawn' from public.deals d
  where d.offer_id = o.id and d.status = 'cancelled' and o.status = 'accepted';
