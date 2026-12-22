-- Used only by the "signup" edge function to slow down fake sign-ups. No address is stored, only a hash.
create table public.signup_log (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index signup_log_recent on public.signup_log (created_at, ip_hash);
alter table public.signup_log enable row level security;
revoke all on public.signup_log from anon, authenticated;

create or replace function public.signup_allowed(p_ip_hash text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(7391);
  delete from public.signup_log where created_at < now() - interval '2 days';
  if (select count(*) from public.signup_log where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 15
     or (select count(*) from public.signup_log where created_at > now() - interval '1 day') >= 500 then
    return false;
  end if;
  insert into public.signup_log (ip_hash) values (p_ip_hash);
  return true;
end $$;
revoke execute on function public.signup_allowed from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.signup_allowed to service_role;
  end if;
end $$;
