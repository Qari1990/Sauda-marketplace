-- Speed, moderation, unread badges, ad editing rules and housekeeping.

-- ---------- indexes ----------
create index if not exists deals_buyer on public.deals (buyer_id);
create index if not exists deals_seller on public.deals (seller_id);
create index if not exists deals_listing on public.deals (listing_id);
create index if not exists deals_offer on public.deals (offer_id);
create index if not exists deals_cancelled_by on public.deals (cancelled_by);
create index if not exists reveals_deal on public.phone_reveals (deal_id);
create index if not exists reveals_viewer on public.phone_reveals (viewer_id);
create index if not exists reviews_reviewee on public.reviews (reviewee_id);
create index if not exists reviews_reviewer on public.reviews (reviewer_id);
create index if not exists convos_buyer on public.conversations (buyer_id);
create index if not exists convos_seller on public.conversations (seller_id);
create index if not exists messages_sender on public.messages (sender_id, created_at);
create index if not exists saved_listing on public.saved_listings (listing_id);
create index if not exists reports_reporter on public.reports (reporter_id);
create index if not exists offers_open_expiry on public.offers (expires_at) where status in ('pending','countered');
create index if not exists offers_recent on public.offers (created_at desc);

-- ---------- moderation: an ad reported by 5 different people is hidden until an admin checks it ----------
alter table public.listings add column hidden boolean not null default false;
create unique index reports_one_per_person on public.reports (listing_id, reporter_id);
create or replace function public.hide_reported_listing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.reports where listing_id = new.listing_id) >= 5 then
    update public.listings set hidden = true where id = new.listing_id;
  end if;
  return new;
end $$;
create trigger reports_hide after insert on public.reports
  for each row execute function public.hide_reported_listing();

-- ---------- row rules: same meaning, evaluated once per query instead of once per row ----------
alter policy "edit own profile" on public.profiles using (id = (select auth.uid()));
alter policy "listings are public" on public.listings using (not hidden or seller_id = (select auth.uid()));
alter policy "post own listing" on public.listings with check (seller_id = (select auth.uid()));
alter policy "edit own listing" on public.listings using (seller_id = (select auth.uid()));
alter policy "see own offers" on public.offers using ((select auth.uid()) in (buyer_id, seller_id));
alter policy "see own deals" on public.deals using ((select auth.uid()) in (buyer_id, seller_id));
alter policy "see reveal log of own deals" on public.phone_reveals using (
  exists (select 1 from public.deals d where d.id = deal_id and (select auth.uid()) in (d.buyer_id, d.seller_id)));
alter policy "see own chats" on public.conversations using ((select auth.uid()) in (buyer_id, seller_id));
alter policy "see own messages" on public.messages using (
  exists (select 1 from public.conversations c where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.seller_id)));
alter policy "send in own chats" on public.messages with check (
  sender_id = (select auth.uid()) and exists (select 1 from public.conversations c where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.seller_id)));
alter policy "own saved" on public.saved_listings using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "file reports" on public.reports with check (reporter_id = (select auth.uid()));

-- ---------- ads can be edited only while no deal exists on them ----------
create or replace function public.guard_listing_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' then
    new.seller_id := old.seller_id;
    new.featured_until := old.featured_until;
    new.views := old.views;
    new.created_at := old.created_at;
    new.hidden := old.hidden;
    if old.status in ('reserved','sold') and (new.title, new.description, new.category, new.condition, new.price, new.city, new.area, new.photos)
       is distinct from (old.title, old.description, old.category, old.condition, old.price, old.city, old.area, old.photos) then
      raise exception 'This ad has a deal, so it can no longer be edited';
    end if;
    if new.status is distinct from old.status
       and not (old.status in ('active','paused') and new.status in ('active','paused'))
       and not (old.status in ('active','paused','reserved') and new.status = 'sold' and not exists (
         select 1 from public.deals d where d.listing_id = old.id and d.status = 'agreed')) then
      raise exception 'You cannot change the ad to % right now', new.status;
    end if;
  end if;
  return new;
end $$;

create or replace function public.check_new_offer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.listings where id = new.listing_id and hidden) then
    raise exception 'This ad is not taking offers right now';
  end if;
  if not exists (select 1 from public.private_contacts where user_id = new.buyer_id) then
    raise exception 'Add your mobile number in Account first';
  end if;
  if public.has_phone_number(new.message) then
    raise exception 'Numbers are shared only after a deal is agreed';
  end if;
  return new;
end $$;

-- ---------- unread chats ----------
alter table public.conversations add column last_sender uuid,
  add column buyer_read_at timestamptz not null default 'epoch',
  add column seller_read_at timestamptz not null default 'epoch';
create or replace function public.touch_conversation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.conversations set last_message = left(new.body, 140), last_at = new.created_at, last_sender = new.sender_id
  where id = new.conversation_id;
  return new;
end $$;
create or replace function public.mark_read(p_conversation uuid) returns void
language sql security definer set search_path = public as $$
  update public.conversations set
    buyer_read_at = case when buyer_id = auth.uid() then now() else buyer_read_at end,
    seller_read_at = case when seller_id = auth.uid() then now() else seller_read_at end
  where id = p_conversation and auth.uid() in (buyer_id, seller_id);
$$;
create or replace function public.my_badges() returns table (offers int, chats int)
language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from public.offers o join public.listings l on l.id = o.listing_id
      where l.status = 'active' and o.expires_at > now()
        and ((o.seller_id = auth.uid() and o.status = 'pending') or (o.buyer_id = auth.uid() and o.status = 'countered'))),
    (select count(*)::int from public.conversations c
      where auth.uid() in (c.buyer_id, c.seller_id) and c.last_sender is distinct from auth.uid() and c.last_message is not null
        and c.last_at > case when c.buyer_id = auth.uid() then c.buyer_read_at else c.seller_read_at end);
$$;

-- ---------- home page numbers, "most offers" sort, live ticker without hidden ads ----------
create or replace function public.marketplace_stats() returns table (active_ads int, live_offers int, closing_today int)
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from public.listings where status = 'active' and not hidden),
    count(*)::int, (count(distinct o.listing_id) filter (where o.expires_at < now() + interval '24 hours'))::int
  from public.offers o join public.listings l on l.id = o.listing_id
  where o.status in ('pending','countered') and o.expires_at > now() and l.status = 'active' and not l.hidden;
$$;
create or replace function public.top_offer_listings(p_limit int default 60) returns table (listing_id uuid)
language sql stable security definer set search_path = public as $$
  select o.listing_id from public.offers o join public.listings l on l.id = o.listing_id
  where o.status in ('pending','countered') and o.expires_at > now() and l.status = 'active' and not l.hidden
  group by o.listing_id order by count(*) desc, max(o.created_at) desc limit least(greatest(p_limit, 1), 100);
$$;
create or replace function public.live_offer_feed(p_limit int default 20)
returns table (id uuid, listing_id uuid, title text, category text, amount bigint, asking bigint, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, l.id, l.title, l.category, o.amount, l.price, o.created_at
  from public.offers o join public.listings l on l.id = o.listing_id
  where l.status in ('active','reserved') and not l.hidden
  order by o.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

revoke execute on function public.hide_reported_listing, public.mark_read, public.my_badges from public, anon, authenticated;
grant execute on function public.mark_read, public.my_badges to authenticated;
grant execute on function public.marketplace_stats, public.top_offer_listings to anon, authenticated;

-- ---------- close expired offers every 10 minutes ----------
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expire-offers', '*/10 * * * *', 'select public.expire_offers()');
  end if;
end $$;
