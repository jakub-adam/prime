/* App-wide state: the sync engine (data + GitHub), the current day and the theme. */
import { useMemo, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { goals, withStress } from '@/core/calc';
import { todayStr } from '@/core/dates';
import { doubledKeys, mergeLive, partialDays, savedAt, settledDays } from '@/core/live';
import { sampleData, sampleDetails, sampleLive } from '@/core/sample';
import { KEYS, browserKV, readJSON, writeJSON } from '@/core/storage';
import { SyncEngine } from '@/core/sync';
import { setWindowTheme } from './desktop';
import { haptic, setPhoneTheme } from './ios';
import { appKV } from './native';

const kv = __APP__ ? appKV : browserKV();

export const engine = new SyncEngine({
  kv,
  sample: () => sampleData(),
  sampleDetails: () => sampleDetails(),
  sampleLive: () => sampleLive(),
  toast: (msg, kind) => {
    if (__IOS__) haptic(kind === 'error' ? 'error' : 'success');
    if (kind === 'error') toast.error(msg, { id: 'sync-error' }); else toast.success(msg);
  },
});

export function useSnapshot() {
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot);
}
export function useData() {
  return useSnapshot().data;
}
export function useGoals() {
  const settings = useData().settings;
  return useMemo(() => goals(settings), [settings]);
}

/** Apple Health days with today's live Shortcut values laid over them, plus derived metrics
    (stress). Display only; never written back. */
export function useHealthDays() {
  const { data: { health }, live } = useSnapshot();
  const today = useToday();
  return useMemo(() => withStress(mergeLive(health.days, live, live ? savedAt(health, live.date) : undefined, today)), [health, live, today]);
}

/** The same days for averages and best or lowest day: totals of partial days are left out.
    `partial` has those days with the time their totals stop at, `doubled` today's keys that add iPhone and Watch. */
export function useSettledDays() {
  const { data: { health }, live } = useSnapshot();
  const days = useHealthDays();
  const today = useToday();
  return useMemo(() => {
    const partial = partialDays(health, live), doubled = doubledKeys(health, live, today);
    return { partial, doubled, settled: settledDays(days, partial, doubled, today) };
  }, [health, live, days, today]);
}

/* ---- following the Shortcut: it runs as Prime opens and commits a few seconds later, so check
   now and then every 15 s for 2 minutes while the app is in front ---- */
let liveTimer: ReturnType<typeof setInterval> | undefined;
export function followLive() {
  clearInterval(liveTimer);
  void engine.refreshLive();
  let n = 0;
  liveTimer = setInterval(() => {
    if (document.visibilityState !== 'visible' || ++n > 8) { clearInterval(liveTimer); return; }
    void engine.refreshLive();
  }, 15_000);
}

/* ---- today (updates at midnight and when the app is reopened) ---- */
let today = todayStr();
const todayListeners = new Set<() => void>();
function checkToday() {
  const t = todayStr();
  if (t !== today) {
    today = t;
    todayListeners.forEach(fn => fn());
  }
}
if (typeof window !== 'undefined') {
  setInterval(checkToday, 60_000);
  document.addEventListener('visibilitychange', checkToday);
}
export function useToday() {
  return useSyncExternalStore(
    cb => { todayListeners.add(cb); return () => { todayListeners.delete(cb); }; },
    () => today,
  );
}

/* ---- now, ticking once a minute: keeps "14 min ago" honest without re-rendering every second ---- */
let nowMs = Date.now();
const nowListeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  const tick = () => { nowMs = Date.now(); nowListeners.forEach(fn => fn()); };
  setInterval(tick, 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
}
export function useNow() {
  return useSyncExternalStore(cb => { nowListeners.add(cb); return () => { nowListeners.delete(cb); }; }, () => nowMs);
}

/* ---- theme (prime.theme: 'system' | 'light' | 'dark') ---- */
export type ThemePref = 'system' | 'light' | 'dark';
let theme: ThemePref = readJSON<ThemePref>(kv, KEYS.theme) || 'system';
const themeListeners = new Set<() => void>();
const darkQuery = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export function applyTheme() {
  const dark = theme === 'dark' || (theme === 'system' && !!darkQuery?.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#09090b' : '#fafafa');
  if (__DESKTOP__) setWindowTheme(theme);
  if (__IOS__) setPhoneTheme(theme);
}
darkQuery?.addEventListener('change', () => { if (theme === 'system') applyTheme(); themeListeners.forEach(fn => fn()); });
export const themes = {
  get: () => theme,
  set(t: ThemePref) {
    theme = t;
    writeJSON(kv, KEYS.theme, t);
    applyTheme();
    themeListeners.forEach(fn => fn());
  },
};
export function useTheme() {
  return useSyncExternalStore(cb => { themeListeners.add(cb); return () => { themeListeners.delete(cb); }; }, themes.get);
}
export function useResolvedTheme() {
  useTheme();
  return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}
