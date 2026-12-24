-- Fixes found while testing every screen as a real buyer and seller.

-- ---------- open offers end when the ad is sold (they used to stay "Live" on a sold ad) ----------
create or replace function public.close_offers_on_sold() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.offers set status = 'expired' where listing_id = new.id and status in ('pending','countered');
  return null;
end $$;
revoke execute on function public.close_offers_on_sold from public, anon, authenticated;
create trigger listings_sold_closes_offers after update of status on public.listings
  for each row when (new.status = 'sold' and old.status is distinct from new.status)
  execute function public.close_offers_on_sold();
update public.offers o set status = 'expired' from public.listings l
  where l.id = o.listing_id and l.status = 'sold' and o.status in ('pending','countered');

-- ---------- the LIVE strip shows only offers that are really live ----------
create or replace function public.live_offer_feed(p_limit int default 20)
returns table (id uuid, listing_id uuid, title text, category text, amount bigint, asking bigint, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, l.id, l.title, l.category, o.amount, l.price, o.created_at
  from public.offers o join public.listings l on l.id = o.listing_id
  where l.status = 'active' and not l.hidden and o.status in ('pending','countered') and o.expires_at > now()
  order by o.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- ---------- numbers written with gaps (0300 123 4567, 0300-123-4567) are caught too ----------
create or replace function public.has_phone_number(p_text text) returns boolean
language sql immutable set search_path = public as $$
  select t ~ '(\+?92|0)?\s*3[0-9]{2}[ -]?[0-9]{7}' or t ~ '(^|[^0-9])(\+?92|0092|0)[ -]*3([ -]*[0-9]){9}([^0-9]|$)'
  from (select regexp_replace(coalesce(p_text, ''), '[^0-9+ -]', ' ', 'g') as t) x;
$$;

-- ---------- sane limits on ads ----------
alter table public.listings
  add constraint listings_price_max check (price <= 10000000000),
  add constraint listings_area_len check (char_length(area) <= 80),
  add constraint listings_city_len check (char_length(city) between 0 and 60),
  add constraint listings_photo_count check (cardinality(photos) <= 8);
