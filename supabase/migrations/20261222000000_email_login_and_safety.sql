-- Email login, contact numbers, account deletion and launch hardening.

-- ---------- sign-up ----------
-- Login is by email code. The phone number is given by the user (set_my_phone) and is NOT verified,
-- so phone_verified stays false until SMS verification is added.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;

create or replace function public.set_my_phone(p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  if p_phone is null or p_phone !~ '^\+923[0-9]{9}$' then raise exception 'Enter a valid Pakistani mobile number'; end if;
  insert into public.private_contacts (user_id, phone) values (auth.uid(), p_phone)
  on conflict (user_id) do update set phone = excluded.phone;
end $$;

create or replace function public.my_phone() returns text
language sql stable security definer set search_path = public as $$
  select phone from public.private_contacts where user_id = auth.uid();
$$;

-- ---------- server-side checks ----------
create or replace function public.has_phone_number(p_text text) returns boolean
language sql immutable set search_path = public as $$
  select regexp_replace(coalesce(p_text, ''), '[^0-9+ -]', ' ', 'g') ~ '(\+?92|0)?\s*3[0-9]{2}[ -]?[0-9]{7}';
$$;

create or replace function public.check_new_listing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.private_contacts where user_id = new.seller_id) then
    raise exception 'Add your mobile number in Account first';
  end if;
  if (select count(*) from public.listings where seller_id = new.seller_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You can post up to 20 ads a day';
  end if;
  return new;
end $$;
create trigger listings_check_new before insert on public.listings
  for each row execute function public.check_new_listing();

create or replace function public.check_listing_text() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.has_phone_number(new.title) or public.has_phone_number(new.description) or public.has_phone_number(new.area) then
    raise exception 'Please remove the phone number from your ad. It is shared only after a deal';
  end if;
  return new;
end $$;
create trigger listings_check_text before insert or update of title, description, area on public.listings
  for each row execute function public.check_listing_text();

create or replace function public.check_new_offer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.private_contacts where user_id = new.buyer_id) then
    raise exception 'Add your mobile number in Account first';
  end if;
  if public.has_phone_number(new.message) then
    raise exception 'Numbers are shared only after a deal is agreed';
  end if;
  return new;
end $$;
create trigger offers_check_new before insert on public.offers
  for each row execute function public.check_new_offer();

create or replace function public.check_new_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.has_phone_number(new.body) then
    raise exception 'Numbers are shared only after a deal is agreed';
  end if;
  if (select count(*) from public.messages where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Too many messages, please wait a bit';
  end if;
  return new;
end $$;
create trigger messages_check_new before insert on public.messages
  for each row execute function public.check_new_message();

-- FIX: after a counter, the seller could "accept" and create a deal at the counter price the buyer never agreed to.
-- The seller can only accept what the buyer actually offered.
create or replace function public.respond_offer(p_offer uuid, p_action text, p_counter bigint default null)
returns public.deals
language plpgsql security definer set search_path = public as $$
declare o public.offers; l public.listings; d public.deals; v_price bigint;
begin
  perform public.expire_offers();
  select * into o from public.offers where id = p_offer for update;
  if not found then raise exception 'Offer not found'; end if;
  if o.status not in ('pending','countered') then raise exception 'This offer has expired or is already closed'; end if;
  select * into l from public.listings where id = o.listing_id for update;
  if l.status <> 'active' then raise exception 'This ad already has a deal in progress'; end if;

  if p_action = 'accept_counter' then
    if o.buyer_id <> auth.uid() or o.status <> 'countered' then raise exception 'Nothing to accept'; end if;
    v_price := o.counter_amount;
  elsif o.seller_id <> auth.uid() then
    raise exception 'Only the seller can respond';
  elsif p_action = 'reject' then
    update public.offers set status = 'rejected' where id = o.id; return null;
  elsif p_action = 'counter' then
    if p_counter is null or p_counter <= o.amount then raise exception 'Counter must be higher than the offer'; end if;
    update public.offers set status = 'countered', counter_amount = p_counter where id = o.id; return null;
  elsif p_action = 'accept' then
    v_price := o.amount;
  else
    raise exception 'Unknown action';
  end if;

  update public.offers set status = 'accepted' where id = o.id;
  update public.listings set status = 'reserved' where id = l.id;
  insert into public.deals (listing_id, offer_id, seller_id, buyer_id, price)
  values (l.id, o.id, o.seller_id, o.buyer_id, v_price) returning * into d;
  return d;
end $$;

-- FIX: deleting an ad also deleted its deals and reviews, which let a seller erase bad ratings.
drop policy "delete own listing" on public.listings;

-- ---------- delete my account ----------
-- Past deals stay for the other person, but show "Deleted user" and carry no personal details.
alter table public.profiles drop constraint profiles_id_fkey;
alter table public.profiles add column deleted_at timestamptz;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please log in first'; end if;
  if exists (select 1 from public.deals where status = 'agreed' and me in (buyer_id, seller_id)) then
    raise exception 'You have a deal in progress. Complete or cancel it first';
  end if;
  delete from public.private_contacts where user_id = me;
  delete from public.saved_listings where user_id = me;
  delete from public.reports where reporter_id = me;
  delete from public.conversations where me in (buyer_id, seller_id);
  delete from public.offers o where o.buyer_id = me and not exists (select 1 from public.deals d where d.offer_id = o.id);
  update public.offers set message = '' where buyer_id = me;
  delete from public.listings l where l.seller_id = me and not exists (select 1 from public.deals d where d.listing_id = l.id);
  update public.listings set title = 'Removed ad', description = '', area = '', photos = '{}',
    status = case when status = 'sold' then status else 'paused' end where seller_id = me;
  update public.offers set status = 'expired' where seller_id = me and status in ('pending','countered');
  update public.reviews set text = '' where reviewer_id = me;
  update public.profiles set name = 'Deleted user', city = '', avatar_url = null, last_seen_at = null,
    phone_verified = false, cnic_verified = false, deleted_at = now() where id = me;
  delete from auth.users where id = me;
end $$;

-- ---------- permissions: grant only what the app uses ----------
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.listings, public.reviews to anon, authenticated;
grant select on public.offers, public.deals, public.phone_reveals, public.conversations, public.messages, public.saved_listings to authenticated;
grant update (name, city, avatar_url, show_last_seen) on public.profiles to authenticated;
-- featured_until, views and status cannot be set when posting
grant insert (title, description, category, condition, price, city, area, photos) on public.listings to authenticated;
grant update (title, description, category, condition, price, city, area, photos, status) on public.listings to authenticated;
grant insert (conversation_id, body) on public.messages to authenticated;
grant insert (listing_id) on public.saved_listings to authenticated;
grant delete on public.saved_listings to authenticated;
grant insert (listing_id, reason) on public.reports to authenticated;

revoke execute on function public.set_my_phone, public.my_phone, public.delete_my_account from anon, public;
grant execute on function public.set_my_phone, public.my_phone, public.delete_my_account to authenticated;
grant execute on function public.public_offer_board, public.listing_offer_summary, public.live_offer_feed, public.record_view to anon, authenticated;

-- ---------- photos ----------
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp']
where id = 'listing-photos';
create policy "list own photos" on storage.objects for select to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
