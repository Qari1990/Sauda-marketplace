import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Backend, Session } from './types';
import type { Conversation, Deal, Listing, Message, Offer, Profile, PublicOffer } from '../types';
import { PAGE_SIZE } from '../types';
import { computeInsight } from '../rules';

function fail(error: { message: string } | null): asserts error is null {
  if (!error) return;
  const code = (error as any).code as string | undefined;
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') throw new Error('Too many tries. Please wait a minute and try again.');
  if (code === 'otp_expired') throw new Error('That code is wrong or has expired. Please check it or ask for a new one.');
  if (code === '42501') throw new Error('Please log in to continue.');
  if (code === 'PGRST301' || code === 'PGRST303') throw new Error('Your login has expired. Please log out and log in again.');
  throw new Error(error.message.replace(/^TypeError:\s*/, ''));
}

/** Links can carry anything; a wrong id is simply "not found". */
const isId = (id: unknown) => typeof id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

const LISTING_SELECT = '*, seller:profiles!listings_seller_id_fkey(*)';

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  });

  let cachedUid: string | null = null;
  const toSession = (s: { user: { id: string; email?: string } } | null): Session | null => {
    cachedUid = s?.user.id ?? null;
    return s ? { userId: s.user.id, email: s.user.email ?? '' } : null;
  };
  const uid = () => {
    if (!cachedUid) throw new Error('Please log in first.');
    return cachedUid;
  };

  async function withSummaries(ls: Listing[]): Promise<Listing[]> {
    if (!ls.length) return ls;
    const { data, error } = await sb.rpc('listing_offer_summary', { p_ids: ls.map(l => l.id) });
    fail(error);
    const m = new Map<string, { offer_count: number; top_offer: number; next_expiry: string }>((data ?? []).map((r: any) => [r.listing_id, r]));
    return ls.map(l => ({ ...l, offer_count: m.get(l.id)?.offer_count ?? 0, top_offer: m.get(l.id)?.top_offer ?? null, next_expiry: m.get(l.id)?.next_expiry ?? null }));
  }

  async function uploadPhoto(uri: string, i: number): Promise<string> {
    if (/^https?:\/\//.test(uri)) return uri;
    const res = await fetch(uri);
    const blob = await res.arrayBuffer();
    const path = `${uid()}/${Date.now()}_${i}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await sb.storage.from('listing-photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    fail(error);
    return sb.storage.from('listing-photos').getPublicUrl(path).data.publicUrl;
  }

  const dropPhotos = async (urls: string[]) => {
    const paths = urls.map(p => decodeURIComponent(p.split('/listing-photos/')[1] ?? '')).filter(p => cachedUid && p.startsWith(`${cachedUid}/`));
    if (paths.length) await sb.storage.from('listing-photos').remove(paths).catch(() => {});
  };
  /** Uploads all photos; if one fails the others are removed again. */
  async function uploadAll(uris: string[]): Promise<string[]> {
    const done = await Promise.allSettled(uris.map(uploadPhoto));
    const bad = done.find(r => r.status === 'rejected');
    if (bad) {
      await dropPhotos(done.flatMap((r, i) => (r.status === 'fulfilled' && r.value !== uris[i] ? [r.value] : [])));
      throw (bad as PromiseRejectedResult).reason;
    }
    return done.map(r => (r as PromiseFulfilledResult<string>).value);
  }

  const dealSelect = '*, listing:listings(*), seller:profiles!deals_seller_id_fkey(*), buyer:profiles!deals_buyer_id_fkey(*)';

  return {
    mode: 'supabase',

    async getSession() {
      const { data } = await sb.auth.getSession();
      return toSession(data.session);
    },
    login: process.env.EXPO_PUBLIC_LOGIN === 'code' ? 'code' : 'password',
    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error?.code === 'invalid_credentials') throw new Error('Wrong email or password.');
      fail(error);
      return toSession(data.session)!;
    },
    async signUp(email, password) {
      const res = await fetch(`${url}/functions/v1/signup`, {
        method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok) throw new Error(out?.error ?? 'Could not create the account. Please try again.');
      return this.signIn(email, password);
    },
    async sendOtp(email) {
      const { error } = await sb.auth.signInWithOtp({ email });
      fail(error);
    },
    async verifyOtp(email, token) {
      const { data, error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
      fail(error);
      return toSession(data.session)!;
    },
    async signOut() {
      await sb.auth.signOut();
      cachedUid = null;
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => {
        const next = toSession(s);
        // Calling Supabase inside this callback can lock up its session handling, so step out of it first.
        setTimeout(() => cb(next), 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async getMyPhone() {
      const { data, error } = await sb.rpc('my_phone');
      fail(error);
      return (data as string) ?? null;
    },
    async setMyPhone(phone) {
      const { error } = await sb.rpc('set_my_phone', { p_phone: phone });
      fail(error);
    },
    async deleteAccount() {
      const me = uid();
      const { data: open, error: e1 } = await sb.from('deals').select('id').eq('status', 'agreed').limit(1);
      fail(e1);
      if (open?.length) throw new Error('You have a deal in progress. Complete or cancel it first.');
      for (;;) {
        const { data: files, error: e2 } = await sb.storage.from('listing-photos').list(me, { limit: 100 });
        fail(e2);
        if (!files?.length) break;
        const { data: gone, error: e3 } = await sb.storage.from('listing-photos').remove(files.map(f => `${me}/${f.name}`));
        fail(e3);
        if (!gone?.length) throw new Error('Could not remove your photos. Please try again.');
      }
      const { error } = await sb.rpc('delete_my_account');
      fail(error);
      await sb.auth.signOut({ scope: 'local' });
      cachedUid = null;
    },

    async getProfile(id) {
      if (!isId(id)) return null;
      const { data, error } = await sb.from('profiles').select('*').eq('id', id).maybeSingle();
      fail(error);
      return data as Profile | null;
    },
    async updateMyProfile(patch) {
      const { data, error } = await sb.from('profiles').update(patch).eq('id', uid()).select().single();
      fail(error);
      return data as Profile;
    },
    async getReviews(userId) {
      const { data, error } = await sb.from('reviews')
        .select('*, reviewer:profiles!reviews_reviewer_id_fkey(*)')
        .eq('reviewee_id', userId).order('created_at', { ascending: false });
      fail(error);
      return data ?? [];
    },

    async listListings(f) {
      let q = sb.from('listings').select(LISTING_SELECT);
      const limit = f.limit ?? PAGE_SIZE;
      let rank: string[] | null = null;
      if (f.sort === 'most_offers') {
        const { data: top, error: e } = await sb.rpc('top_offer_listings', { p_limit: 60 });
        fail(e);
        rank = (top ?? []).map((r: any) => r.listing_id as string);
        if (!rank!.length || f.offset) return [];
        q = q.in('id', rank!);
      } else {
        q = q.range(f.offset ?? 0, (f.offset ?? 0) + limit - 1);
      }
      if (!f.includeInactive) q = q.in('status', ['active', 'reserved']);
      if (f.sellerId) q = q.eq('seller_id', f.sellerId);
      if (f.category) q = q.eq('category', f.category);
      if (f.city) q = q.eq('city', f.city);
      if (f.condition) q = q.eq('condition', f.condition);
      if (f.minPrice != null) q = q.gte('price', f.minPrice);
      if (f.maxPrice != null) q = q.lte('price', f.maxPrice);
      if (f.q?.trim()) {
        // every word must appear somewhere, so "iphone lahore" and "pta iphone" both work
        const words = f.q.replace(/[%_*,()"\\:]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6);
        for (const w of words) q = q.or(['title', 'description', 'area', 'city'].map(k => `${k}.ilike."%${w}%"`).join(','));
      }
      if (f.sort === 'price_asc') q = q.order('price', { ascending: true });
      else if (f.sort === 'price_desc') q = q.order('price', { ascending: false });
      else q = q.order('featured_until', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
      q = q.order('id');
      const { data, error } = await q;
      fail(error);
      let out = await withSummaries((data ?? []) as Listing[]);
      const nowIso = new Date().toISOString();
      if (!f.sort || f.sort === 'newest') {
        const ft = (l: Listing) => (l.featured_until && l.featured_until > nowIso ? 1 : 0);
        out = out.sort((a, b) => ft(b) - ft(a) || b.created_at.localeCompare(a.created_at));
      }
      if (rank) out = out.sort((a, b) => rank!.indexOf(a.id) - rank!.indexOf(b.id));
      return out;
    },
    async getListing(id) {
      if (!isId(id)) return null;
      const { data, error } = await sb.from('listings').select(LISTING_SELECT).eq('id', id).maybeSingle();
      fail(error);
      return data ? (await withSummaries([data as Listing]))[0] : null;
    },
    async createListing(nl) {
      const photos = await uploadAll(nl.photos);
      const { data, error } = await sb.from('listings').insert({ ...nl, photos }).select(LISTING_SELECT).single();
      if (error && photos.length) {
        await dropPhotos(photos); // don't leave orphan photos behind
      }
      fail(error);
      return data as Listing;
    },
    async updateListing(id, patch, before = []) {
      const photos = patch.photos ? await uploadAll(patch.photos) : undefined;
      const { error } = await sb.from('listings').update(photos ? { ...patch, photos } : patch).eq('id', id);
      if (error && photos) await dropPhotos(photos.filter(p => !before.includes(p)));
      fail(error);
      if (photos) await dropPhotos(before.filter(p => !photos.includes(p)));
    },
    async updateListingStatus(id, status) {
      const { error } = await sb.from('listings').update({ status }).eq('id', id);
      fail(error);
    },
    async recordView(id) {
      if (!isId(id)) return;
      await sb.rpc('record_view', { p_listing: id });
    },
    async priceInsight(category, title, excludeId) {
      const { data, error } = await sb.from('listings').select('id,title,category,price')
        .eq('category', category).neq('id', excludeId ?? '00000000-0000-0000-0000-000000000000').limit(300);
      fail(error);
      return computeInsight({ category, title }, (data ?? []) as Listing[]);
    },
    async reportListing(id, reason) {
      const { error } = await sb.from('reports').insert({ listing_id: id, reason });
      if ((error as any)?.code === '23505') throw new Error('You already reported this ad. Thank you.');
      fail(error);
    },

    async liveFeed(limit = 20) {
      const { data, error } = await sb.rpc('live_offer_feed', { p_limit: limit });
      fail(error);
      return (data ?? []) as any;
    },

    async stats() {
      const { data, error } = await sb.rpc('marketplace_stats').single();
      fail(error);
      return data as any;
    },
    async badges() {
      if (!cachedUid) return { offers: 0, chats: 0 };
      const { data, error } = await sb.rpc('my_badges').single();
      fail(error);
      return data as any;
    },

    async listSaved() {
      const { data, error } = await sb.from('saved_listings').select(`listing:listings(${LISTING_SELECT})`)
        .order('created_at', { ascending: false });
      fail(error);
      return withSummaries((data ?? []).map((r: any) => r.listing).filter(Boolean));
    },
    async savedIds() {
      if (!cachedUid) return [];
      const { data } = await sb.from('saved_listings').select('listing_id');
      return (data ?? []).map((r: any) => r.listing_id);
    },
    async toggleSaved(listingId) {
      const { data } = await sb.from('saved_listings').select('listing_id').eq('listing_id', listingId).maybeSingle();
      if (data) {
        const { error } = await sb.from('saved_listings').delete().eq('listing_id', listingId).eq('user_id', uid());
        fail(error);
        return false;
      }
      const { error } = await sb.from('saved_listings').insert({ listing_id: listingId });
      fail(error);
      return true;
    },

    async getOfferBoard(listingId) {
      if (!isId(listingId)) return [];
      const { data, error } = await sb.rpc('public_offer_board', { p_listing: listingId });
      fail(error);
      return (data ?? []) as PublicOffer[];
    },
    async makeOffer(listingId, amount, hours, message) {
      const { data, error } = await sb.rpc('make_offer', { p_listing: listingId, p_amount: amount, p_hours: hours, p_message: message });
      fail(error);
      return data as Offer;
    },
    async withdrawOffer(offerId) {
      const { error } = await sb.rpc('withdraw_offer', { p_offer: offerId });
      fail(error);
    },
    async respondOffer(offerId, action, counter) {
      const { data, error } = await sb.rpc('respond_offer', { p_offer: offerId, p_action: action, p_counter: counter ?? null });
      fail(error);
      return (data && (data as Deal).id ? data : null) as Deal | null;
    },
    async myOffersSent() {
      const { data, error } = await sb.from('offers').select(`*, listing:listings(${LISTING_SELECT})`)
        .eq('buyer_id', uid()).order('created_at', { ascending: false });
      fail(error);
      return (data ?? []) as Offer[];
    },
    async myOffersReceived() {
      const { data, error } = await sb.from('offers')
        .select(`*, listing:listings(${LISTING_SELECT}), buyer:profiles!offers_buyer_id_fkey(*)`)
        .eq('seller_id', uid()).order('created_at', { ascending: false });
      fail(error);
      return (data ?? []) as Offer[];
    },

    async myDeals() {
      const me = uid();
      const [{ data, error }, { data: revs }] = await Promise.all([
        sb.from('deals').select(dealSelect).or(`buyer_id.eq.${me},seller_id.eq.${me}`).order('created_at', { ascending: false }),
        sb.from('reviews').select('deal_id').eq('reviewer_id', me),
      ]);
      fail(error);
      const done = new Set((revs ?? []).map((r: any) => r.deal_id));
      return ((data ?? []) as Deal[]).map(d => ({ ...d, my_review_done: done.has(d.id) }));
    },
    async getDeal(id) {
      if (!isId(id)) return null;
      const { data, error } = await sb.from('deals').select(dealSelect).eq('id', id).maybeSingle();
      fail(error);
      if (!data) return null;
      const { data: r } = await sb.from('reviews').select('id').eq('deal_id', id).eq('reviewer_id', uid()).maybeSingle();
      return { ...(data as Deal), my_review_done: !!r };
    },
    async revealPhone(dealId) {
      const { data, error } = await sb.rpc('reveal_phone', { p_deal: dealId });
      fail(error);
      return data as string;
    },
    async getRevealLog(dealId) {
      if (!isId(dealId)) return [];
      const { data, error } = await sb.from('phone_reveals').select('*, viewer:profiles(name)')
        .eq('deal_id', dealId).order('created_at', { ascending: false });
      fail(error);
      return (data ?? []).map((r: any) => ({ ...r, viewer_name: r.viewer?.name || 'User' }));
    },
    async confirmDeal(dealId) {
      const { error } = await sb.rpc('confirm_deal', { p_deal: dealId });
      fail(error);
    },
    async cancelDeal(dealId) {
      const { error } = await sb.rpc('cancel_deal', { p_deal: dealId });
      fail(error);
    },
    async leaveReview(dealId, stars, text) {
      const { error } = await sb.rpc('leave_review', { p_deal: dealId, p_stars: stars, p_text: text });
      fail(error);
    },

    async openConversation(listingId) {
      const { data, error } = await sb.rpc('open_conversation', { p_listing: listingId });
      fail(error);
      return data as Conversation;
    },
    async listConversations() {
      const me = uid();
      const { data, error } = await sb.from('conversations')
        .select('*, listing:listings(*), buyer:profiles!conversations_buyer_id_fkey(*), seller:profiles!conversations_seller_id_fkey(*)')
        .or(`buyer_id.eq.${me},seller_id.eq.${me}`).order('last_at', { ascending: false });
      fail(error);
      return (data ?? [])
        .filter((c: any) => c.last_message || c.buyer_id === me)
        .map((c: any) => ({
          ...c, other: c.buyer_id === me ? c.seller : c.buyer,
          unread: c.last_sender !== me && !!c.last_message && new Date(c.last_at) > new Date((c.buyer_id === me ? c.buyer_read_at : c.seller_read_at) ?? 0),
        }));
    },
    async getConversation(id) {
      const me = uid();
      if (!isId(id)) return null;
      const { data, error } = await sb.from('conversations')
        .select('*, listing:listings(*), buyer:profiles!conversations_buyer_id_fkey(*), seller:profiles!conversations_seller_id_fkey(*)')
        .eq('id', id).maybeSingle();
      fail(error);
      return data ? { ...(data as any), other: data.buyer_id === me ? data.seller : data.buyer } : null;
    },
    async listMessages(conversationId) {
      const { data, error } = await sb.from('messages').select('*').eq('conversation_id', conversationId)
        .order('created_at', { ascending: false }).limit(300);
      fail(error);
      return ((data ?? []) as Message[]).reverse();
    },
    async sendMessage(conversationId, body) {
      const { data, error } = await sb.from('messages').insert({ conversation_id: conversationId, body: body.trim() }).select().single();
      fail(error);
      return data as Message;
    },
    async markRead(conversationId) {
      const { error } = await sb.rpc('mark_read', { p_conversation: conversationId });
      fail(error);
    },
    subscribeMessages(conversationId, cb) {
      const ch = sb.channel(`chat:${conversationId}:${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
          p => cb(p.new as Message))
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },
  };
}
