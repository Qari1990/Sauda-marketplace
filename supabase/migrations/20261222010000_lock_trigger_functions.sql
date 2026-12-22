-- Trigger functions are not meant to be called by users.
alter function public.guard_profile_update() set search_path = public;
alter function public.guard_listing_update() set search_path = public;
revoke execute on function public.handle_new_user, public.touch_conversation, public.check_new_listing,
  public.check_new_offer, public.check_new_message from public, anon, authenticated;
