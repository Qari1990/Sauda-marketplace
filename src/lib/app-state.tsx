import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { backend, Session } from './backend';
import { onDemoChange } from './backend/demo';
import type { Badges, Profile } from './types';

interface AppState {
  ready: boolean;
  session: Session | null;
  me: Profile | null;
  saved: Set<string>;
  badges: Badges;
  /** bumps whenever data may have changed; the visible screen re-fetches on change */
  tick: number;
  refresh: () => void;
  reloadMe: () => Promise<void>;
  toggleSaved: (listingId: string) => Promise<void>;
  /** returns true if logged in, otherwise sends the user to login */
  requireLogin: () => boolean;
}

const Ctx = createContext<AppState>(null as unknown as AppState);
const NO_BADGES: Badges = { offers: 0, chats: 0 };
const REFRESH_MS = 30_000;

export function errorText(e: any): string {
  const m = String(e?.message ?? '');
  if (/failed to fetch|fetch failed|network request failed|load failed|networkerror|java\.(net|io)|UnknownHost|Unable to resolve host|timed? ?out/i.test(m)) return 'No internet connection. Please try again.';
  return m || 'Something went wrong. Please try again.';
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [badges, setBadges] = useState<Badges>(NO_BADGES);
  const [tick, setTick] = useState(0);
  const sessionRef = useRef<Session | null>(null);
  const savedRef = useRef(saved);
  savedRef.current = saved;

  const refresh = useCallback(() => setTick(t => t + 1), []);

  const loadFor = useCallback(async (s: Session | null) => {
    const changed = sessionRef.current?.userId !== s?.userId;
    sessionRef.current = s;
    if (changed || !s) setSession(s);
    if (!s) { setMe(null); setSaved(new Set()); setBadges(NO_BADGES); return; }
    try {
      const [p, ids] = await Promise.all([backend.getProfile(s.userId), backend.savedIds()]);
      if (sessionRef.current?.userId !== s.userId) return; // logged out or switched meanwhile
      setMe(p);
      setSaved(new Set(ids));
    } catch { /* offline: the next refresh tries again */ }
  }, []);

  useEffect(() => {
    // Screens wait until we know who is logged in, so nobody sees a flash of "Log in" or "No chats yet".
    const slow = setTimeout(() => setReady(true), 2500);
    backend.getSession().then(s => { loadFor(s); }).catch(() => {}).finally(() => setReady(true));
    const off = backend.onAuthChange(s => {
      // Token refreshes fire this too: only reload when the person really changed.
      if (s?.userId === sessionRef.current?.userId) return;
      loadFor(s).then(refresh);
    });
    const offDemo = backend.mode === 'demo' ? onDemoChange(refresh) : () => {};
    return () => { clearTimeout(slow); off(); offDemo(); };
  }, [loadFor, refresh]);

  // Refresh while the app is on screen, and right away when the person comes back to it.
  useEffect(() => {
    if (backend.mode !== 'supabase') return;
    const t = setInterval(() => { if (RNAppState.currentState === 'active') refresh(); }, REFRESH_MS);
    const sub = RNAppState.addEventListener('change', st => { if (st === 'active') refresh(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [refresh]);

  useEffect(() => {
    if (!session) return;
    let alive = true;
    backend.badges().then(b => {
      if (alive) setBadges(prev => (prev.offers === b.offers && prev.chats === b.chats ? prev : b));
    }).catch(() => {});
    if (!me) loadFor(session);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, session]);

  const reloadMe = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    try { setMe(await backend.getProfile(s.userId)); } catch { /* keep what we have */ }
  }, []);

  const requireLogin = useCallback(() => {
    if (sessionRef.current) return true;
    router.push('/login');
    return false;
  }, []);

  // The heart reacts at once and goes back if the server says no.
  const toggleSaved = useCallback(async (id: string) => {
    if (!requireLogin()) return;
    const set = (on: boolean) => setSaved(prev => {
      const n = new Set(prev);
      on ? n.add(id) : n.delete(id);
      return n;
    });
    const was = savedRef.current.has(id);
    set(!was);
    try { set(await backend.toggleSaved(id)); } catch { set(was); }
  }, [requireLogin]);

  const value = useMemo(
    () => ({ ready, session, me, saved, badges, tick, refresh, reloadMe, toggleSaved, requireLogin }),
    [ready, session, me, saved, badges, tick, refresh, reloadMe, toggleSaved, requireLogin],
  );
  return <Ctx.Provider value={value}>{ready ? children : null}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);

/**
 * Small data hook. Loads on mount and when deps change. On a global refresh only the visible screen
 * re-fetches; hidden screens catch up when they are opened again.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const { tick, session } = useApp();
  const who = session?.userId;
  const [box, setBox] = useState<{ who?: string; data?: T }>({});
  // Data loaded for one person is never shown to another (log in, log out, switch account).
  const data = box.who === who ? box.data : undefined;
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const focused = useRef(true);
  const loadedTick = useRef(tick);
  const tickRef = useRef(tick);
  tickRef.current = tick;

  const run = useCallback(async () => {
    const n = ++seq.current;
    loadedTick.current = tickRef.current;
    try {
      const d = await fn();
      if (n !== seq.current) return; // a newer request is on its way
      setBox({ who, data: d });
      setError(null);
    } catch (e) {
      if (n === seq.current) { setError(errorText(e)); setBox(b => (b.who === who ? b : { who })); }
    } finally {
      if (n === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, who]);

  useEffect(() => { run(); }, [run]);
  useEffect(() => { if (focused.current && loadedTick.current !== tick) run(); }, [tick, run]);
  useEffect(() => () => { seq.current = -1; }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (loadedTick.current !== tickRef.current) run();
    return () => { focused.current = false; };
  }, [run]));
  return { data, error, loading: loading || box.who !== who, reload: run };
}
