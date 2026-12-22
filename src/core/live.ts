/* Live Apple Health data from the iPhone Shortcut.
   The Shortcut runs when Prime is opened and writes inbox/latest.json (older versions wrote
   inbox/health_<date>[_HHMMSS].json) to the data repo. Most values are the raw samples of the day joined by newlines (e.g. steps per interval), so
   they are summed or averaged here. The app lays the newest export over that day for display only.
   Saving is done in the data repo: its workflow runs tools/fold-inbox.mjs, which uses foldExport()
   below on every push to inbox/. Keep this file free of runtime imports so plain Node can load it. */
import type { DataFiles, HealthDay } from './types';

export type ShortcutExport = {
  exported_at?: string;
  vo2max?: string | number;
  weight_kg?: string | number;
  today?: Record<string, string | number | null | undefined>;
  [k: string]: unknown;
};

/** One reading and, when the Shortcut sends sample times, when it was taken (ISO). */
export type Reading = { v: number; at?: string };
/** One sample of today's list; `t` (epoch ms) only when the Shortcut sends sample times. */
export type Sample = { v: number; t?: number };

export type LiveDay = {
  /** day the values belong to (YYYY-MM-DD) */
  date: string;
  /** when the Shortcut exported them (ISO) */
  at: string;
  /** inbox file they came from */
  file: string;
  day: HealthDay;
  /** latest value per health.json key: the newest sample for readings (needs sample times), the
      running total as of the export for counted things like steps */
  latest?: Record<string, Reading>;
  /** today's samples per health.json key, for the hourly view */
  series?: Record<string, Sample[]>;
  /** keys whose samples came without a source: iPhone and Watch are added together, so the total can be too high */
  unsourced?: string[];
  /** every night in the export by wake-up day; `day` holds only the one that ended on `date` */
  nights?: Record<string, HealthDay>;
};

/** Totals that keep growing until midnight. They need (nearly) the whole day; readings and sleep don't. */
export const DAY_TOTALS = ['steps', 'distanceKm', 'flights', 'cyclingKm', 'activeKcal', 'basalKcal', 'exerciseMin', 'standMin', 'standHours', 'daylightMin', 'mindfulMin'];
/** iPhone and Watch both count these, so they are only right when the larger source is used. */
const BY_SOURCE: [string, string, number][] = [['steps', 'steps', 0], ['distance_km', 'distanceKm', 2], ['flights', 'flights', 0]];
/** A day whose last export is before this hour is partial. */
const DAY_DONE_HOUR = 21;

/* Sample lists in the export: field, health.json key, how the day value is built, decimals.
   Sample times come as a parallel list in "<field>_at" (same date formats as sleep_start). */
const SAMPLED: [string, string, 'sum' | 'mean', number][] = [
  ['steps', 'steps', 'sum', 0], ['distance_km', 'distanceKm', 'sum', 2], ['flights', 'flights', 'sum', 0],
  ['active_kcal', 'activeKcal', 'sum', 0], ['resting_kcal', 'basalKcal', 'sum', 0], ['exercise_min', 'exerciseMin', 'sum', 0],
  ['heart_rate', 'hrAvg', 'mean', 0], ['resting_hr_bpm', 'restingHr', 'mean', 0], ['walking_hr_avg', 'walkingHr', 'mean', 0],
  ['hrv_ms', 'hrv', 'mean', 0], ['respiratory_rate', 'respiratoryRate', 'mean', 1], ['blood_oxygen', 'spo2', 'mean', 0],
];
const MAX_SAMPLES = 720;

/** Latest readings and today's samples from the export's lists. */
export function parseSamples(t: Record<string, string | number | null | undefined>, exportedAt: string) {
  const latest: Record<string, Reading> = {}, series: Record<string, Sample[]> = {};
  for (const [field, key, mode, dp] of SAMPLED) {
    const vals = numbers(t[field]).map(v => (key === 'spo2' && v <= 1 ? v * 100 : v));
    if (!vals.length) continue;
    const largest = largestSource(t, field);
    const times = String(t[field + '_at'] ?? '').split(/\r?\n/).filter(s => s.trim()).map(shortcutDate);
    const timed = times.length === vals.length && times.every(x => x != null);
    const samples: Sample[] = vals.map((v, i) => (timed ? { v, t: times[i]! } : { v }));
    if (timed) samples.sort((a, b) => a.t! - b.t!);
    series[key] = samples.slice(-MAX_SAMPLES);
    if (mode === 'sum') {
      latest[key] = { v: r(largest ?? total(vals), dp)!, ...(exportedAt ? { at: exportedAt } : {}) };
    } else if (timed) {
      const last = samples[samples.length - 1]!;
      latest[key] = { v: r(last.v, dp)!, at: new Date(last.t!).toISOString() };
    }
    // Readings without sample times have no known order, so no "latest" is claimed for them.
  }
  return { latest, series };
}

export const INBOX_DIR = 'inbox';
const INBOX_FILE = /^health_(\d{4}-\d{2}-\d{2})(?:_(\d{2})(\d{2})(\d{2}))?\.json$/;

/** The Shortcut can also overwrite one file instead of adding a new one each time. */
export const LATEST_FILE = 'latest.json';

/** The newest Shortcut export among inbox file names, or null: latest.json when it exists, else the
    newest dated file. Test and other files are ignored. */
export function latestInboxFile(names: string[]) {
  if (names.includes(LATEST_FILE)) return LATEST_FILE;
  return names.filter(n => INBOX_FILE.test(n)).sort().pop() ?? null;
}

/** Numbers in a Shortcut value: one per line, decimal comma allowed. */
export function numbers(v: unknown): number[] {
  if (typeof v === 'number') return Number.isFinite(v) ? [v] : [];
  return String(v ?? '')
    .split(/\r?\n/)
    .map(s => parseFloat(s.trim().replace(/\s/g, '').replace(',', '.')))
    .filter(Number.isFinite);
}

/** Shortcut durations: "30" (s), "28:02" (min:s), "1:05:05" (h:min:s), or "1 hr 5 min" style. Seconds. */
export function durationSec(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  if (/^\d+(:\d{1,2}){0,2}$/.test(t)) return t.split(':').reduce((n, p) => n * 60 + Number(p), 0);
  let sec = 0, hit = false;
  for (const m of t.matchAll(/([\d.,]+)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/gi)) {
    const n = parseFloat(m[1]!.replace(',', '.'));
    const u = m[2]!.toLowerCase();
    sec += u.startsWith('h') ? n * 3600 : u.startsWith('m') ? n * 60 : n;
    hit = true;
  }
  return hit ? sec : null;
}

const total = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) : null);
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r = (n: number | null, dp = 0) => (n == null ? null : Math.round(n * 10 ** dp) / 10 ** dp);

/** Total of the source that counted most, the way a full import does it. Null when the export has no
    "<field>_source" list that lines up with the samples. */
function largestSource(t: Record<string, string | number | null | undefined>, field: string): number | null {
  const vals = numbers(t[field]);
  const srcs = String(t[field + '_source'] ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!vals.length || srcs.length !== vals.length) return null;
  const per = new Map<string, number>();
  vals.forEach((v, i) => per.set(srcs[i]!, (per.get(srcs[i]!) ?? 0) + v));
  return Math.max(...per.values());
}

/** Sleep stage name from the Shortcut ("Core", "Deep", "REM", "Awake", "Asleep", "In Bed") to a health.json key. */
function stageKey(name: string): 'sleepCoreH' | 'sleepDeepH' | 'sleepRemH' | 'sleepAwakeH' | 'asleep' | null {
  const n = name.trim().toLowerCase();
  if (n.startsWith('core') || n === 'light') return 'sleepCoreH';
  if (n.startsWith('deep')) return 'sleepDeepH';
  if (n.startsWith('rem')) return 'sleepRemH';
  if (n.startsWith('awake')) return 'sleepAwakeH';
  if (n.startsWith('asleep') || n === 'unspecified') return 'asleep';
  return null; // "In Bed" is not sleep
}

const SLEEP_STAGES = ['sleepCoreH', 'sleepDeepH', 'sleepRemH', 'sleepAwakeH'] as const;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Shortcut date text such as "9 Nov 2026 at 22:48", "Nov 9, 2026 at 10:48 PM" or ISO, as local
    epoch milliseconds, or null. */
export function shortcutDate(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) { const v = Date.parse(t); return Number.isFinite(v) ? v : null; }
  const dm = /(\d{1,2})\.?\s+([A-Za-z]{3})[A-Za-z]*\.?,?\s+(\d{4})/.exec(t);
  const md = dm ? null : /([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(t);
  const day = dm ? +dm[1]! : md ? +md[2]! : NaN;
  const mon = MONTHS.indexOf((dm ? dm[2]! : md ? md[1]! : '').toLowerCase());
  const year = dm ? +dm[3]! : md ? +md[3]! : NaN;
  if (!Number.isFinite(day) || mon < 0 || !Number.isFinite(year)) return null;
  const tm = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/.exec(t.slice((dm ?? md)!.index + (dm ?? md)![0].length));
  let hh = tm ? +tm[1]! : 0;
  const ap = tm?.[4]?.toLowerCase();
  if (ap === 'pm' && hh < 12) hh += 12;
  if (ap === 'am' && hh === 12) hh = 0;
  return new Date(year, mon, day, hh, tm ? +tm[2]! : 0, tm?.[3] ? +tm[3] : 0).getTime();
}

const ymd = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const SESSION_GAP = 3 * 3600e3;
const MIN_NIGHT_H = 1;

/** Every night in the export by the day it ended on, with the rules of a full import: gaps under 3 h
    join, sleep under an hour is ignored, two sleeps ending on one day add up. Null when the start
    times are missing or unreadable, so the caller falls back to counting every sample. */
export function sleepNights(stages: string[], starts: string[], durs: string[]): Record<string, HealthDay> | null {
  if (starts.length !== durs.length || stages.length !== durs.length) return null;
  const rows: { k: ReturnType<typeof stageKey>; a: number; b: number }[] = [];
  for (let i = 0; i < starts.length; i++) {
    const a = shortcutDate(starts[i]!), sec = durationSec(durs[i]!);
    if (a == null || sec == null) return null;
    rows.push({ k: stageKey(stages[i]!), a, b: a + sec * 1000 });
  }
  rows.sort((x, y) => x.a - y.a);
  const asleep = (x: (typeof rows)[number]) => x.k && x.k !== 'sleepAwakeH';
  const sessions: (typeof rows)[] = [];
  let end = -Infinity;
  for (const row of rows.filter(asleep)) {
    if (row.a - end >= SESSION_GAP) sessions.push([]);
    sessions[sessions.length - 1]!.push(row);
    end = Math.max(end, row.b);
  }
  const out: Record<string, HealthDay> = {};
  for (const ss of sessions) {
    const from = ss[0]!.a, to = Math.max(...ss.map(x => x.b));
    const h: Record<string, number> = {};
    for (const x of [...ss, ...rows.filter(x => x.k === 'sleepAwakeH' && x.a >= from && x.b <= to)]) h[x.k!] = (h[x.k!] ?? 0) + (x.b - x.a) / 3600e3;
    const hours = (h.sleepCoreH ?? 0) + (h.sleepDeepH ?? 0) + (h.sleepRemH ?? 0) + (h.asleep ?? 0);
    if (hours < MIN_NIGHT_H) continue;
    const day = ymd(to), midnight = new Date(to).setHours(0, 0, 0, 0);
    const d = (out[day] ??= {});
    d.sleepH = r((d.sleepH ?? 0) + hours, 2)!;
    for (const k of SLEEP_STAGES) if (h[k]) d[k] = r((d[k] ?? 0) + h[k]!, 2)!;
    d.sleepStartMin ??= Math.round((from - midnight) / 60000);
    d.sleepEndMin = Math.round((to - midnight) / 60000);
  }
  return out;
}

/** Turns one Shortcut export into a health.json style day. Keys without data are left out. */
export function parseShortcutExport(x: ShortcutExport, file = ''): LiveDay | null {
  const t = x.today ?? {};
  const date = typeof t.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : INBOX_FILE.exec(file)?.[1];
  if (!date) return null;
  const day: HealthDay = {};
  const put = (k: string, v: number | null) => { if (v != null && Number.isFinite(v)) day[k] = v; };

  const unsourced: string[] = [];
  for (const [field, key, dp] of BY_SOURCE) {
    const largest = largestSource(t, field), all = total(numbers(t[field]));
    if (largest == null && all != null) unsourced.push(key);
    put(key, r(largest ?? all, dp));
  }
  put('activeKcal', r(total(numbers(t.active_kcal))));
  put('basalKcal', r(total(numbers(t.resting_kcal))));
  put('exerciseMin', r(total(numbers(t.exercise_min))));

  const hr = numbers(t.heart_rate);
  if (hr.length) {
    put('hrAvg', r(mean(hr)));
    put('hrMin', Math.round(Math.min(...hr)));
    put('hrMax', Math.round(Math.max(...hr)));
  }
  put('restingHr', r(mean(numbers(t.resting_hr_bpm))));
  put('walkingHr', r(mean(numbers(t.walking_hr_avg))));
  put('hrv', r(mean(numbers(t.hrv_ms))));
  put('respiratoryRate', r(mean(numbers(t.respiratory_rate)), 1));
  const spo2 = mean(numbers(t.blood_oxygen));
  put('spo2', spo2 == null ? null : r(spo2 <= 1 ? spo2 * 100 : spo2));
  // vo2max and weight_kg are lists of readings from the last weeks without dates, so they are not
  // credited to today. Both come from full imports (and logged weigh-ins).

  // Sleep: stage names, durations and (optionally) start times come as parallel lists. The export
  // reaches back about three nights; with start times each one is credited to its own day.
  const stages = String(t.sleep ?? '').split(/\r?\n/);
  const durs = String(t.sleep_duration ?? '').split(/\r?\n/);
  let nights: Record<string, HealthDay> = {};
  if (t.sleep_duration && stages.length === durs.length) {
    const found = sleepNights(stages, String(t.sleep_start ?? '').split(/\r?\n/), durs);
    if (found) nights = found;
    else {
      const h: Record<string, number> = {};
      stages.forEach((s, i) => { const k = stageKey(s), sec = durationSec(durs[i]!); if (k && sec != null) h[k] = (h[k] ?? 0) + sec / 3600; });
      const asleep = (h.sleepCoreH ?? 0) + (h.sleepDeepH ?? 0) + (h.sleepRemH ?? 0) + (h.asleep ?? 0);
      // Without start times this can be several nights added up: good enough to show, never saved.
      for (const k of SLEEP_STAGES) if (h[k]) day[k] = r(h[k]!, 2)!;
      if (asleep > 0) day.sleepH = r(asleep, 2)!;
    }
    Object.assign(day, nights[date]);
  }

  if (!Object.keys(day).length && !Object.keys(nights).length) return null;
  const at = typeof x.exported_at === 'string' ? x.exported_at : '';
  return { date, at, file, day, nights, unsourced, ...parseSamples(t, at) };
}

/** health.json days with the live day laid over its date. When what is saved for that day is newer
    (`savedAt`: a full Apple Health import or a later export), the saved values win and the live ones
    only fill gaps. Totals that add iPhone and Watch together are shown for `today` only. */
export function mergeLive(days: Record<string, HealthDay>, live: LiveDay | null, savedAt?: string, today = live?.date): Record<string, HealthDay> {
  if (!live) return days;
  const base = days[live.date] ?? {};
  const day = { ...live.day };
  if (live.date !== today) for (const k of live.unsourced ?? []) delete day[k];
  return { ...days, [live.date]: isNewer(savedAt, live.at) ? { ...day, ...base } : { ...base, ...day } };
}
const isNewer = (a: string | undefined, b: string) => !!a && !!b && Date.parse(a) > Date.parse(b);

type Health = Pick<DataFiles['health'], 'days' | 'importedAt' | 'shortcut'>;

/** When the values shown for the live day were saved, if they were saved at all. */
export function savedAt(health: Health, date: string): string | undefined {
  const a = health.importedAt, b = health.shortcut?.[date]?.at;
  return a && b ? (isNewer(a, b) ? a : b) : a ?? b;
}

/** Days whose totals stop before 21:00, with the time they stop at ("16:25"). */
export function partialDays(health: Health, live: LiveDay | null): Record<string, string> {
  const out: Record<string, string> = {};
  const early = (date: string, hm: string) => { if (+hm.slice(0, 2) < DAY_DONE_HOUR) out[date] = hm; else delete out[date]; };
  // The export's own clock, whatever zone this runs in; one made after midnight covers the whole day.
  const check = (date: string, at: string) => (at.slice(0, 10) > date ? delete out[date] : early(date, at.slice(11, 16)));
  // Totals an import has replaced are off the list, so only days that still hold Shortcut totals are checked.
  for (const [date, s] of Object.entries(health.shortcut ?? {})) if (s.at && s.keys.some(k => DAY_TOTALS.includes(k))) check(date, s.at);
  const imported = health.importedAt ? new Date(health.importedAt) : null;
  if (imported && Number.isFinite(imported.getTime())) {
    const day = ymd(imported.getTime());
    if (health.days[day]) early(day, `${String(imported.getHours()).padStart(2, '0')}:${String(imported.getMinutes()).padStart(2, '0')}`);
  }
  if (live?.at && DAY_TOTALS.some(k => live.day[k] != null) && !isNewer(savedAt(health, live.date), live.at)) {
    // Demo data writes UTC; real exports carry the phone's offset.
    check(live.date, live.at.endsWith('Z') ? localIso(live.at) : live.at);
  }
  return out;
}
const localIso = (iso: string) => { const d = new Date(iso); return `${ymd(d.getTime())}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Today's keys whose shown value adds iPhone and Watch together. */
export function doubledKeys(health: Health, live: LiveDay | null, today: string): string[] {
  if (live?.date !== today) return [];
  const imported = isNewer(savedAt(health, today), live.at) ? health.days[today] : undefined;
  return (live.unsourced ?? []).filter(k => imported?.[k] == null);
}

/** Days as averages and best or lowest day should see them: without totals of partial days, and
    without today's totals that add iPhone and Watch together. Readings and sleep stay. */
export function settledDays(days: Record<string, HealthDay>, partial: Record<string, string>, doubled: string[], today: string): Record<string, HealthDay> {
  const out = { ...days };
  const drop = (date: string, keys: string[]) => {
    if (out[date]) out[date] = Object.fromEntries(Object.entries(out[date]!).filter(([k]) => !keys.includes(k)));
  };
  for (const date of Object.keys(partial)) drop(date, DAY_TOTALS);
  drop(today, doubled);
  return out;
}

/** Folds one Shortcut export into health.json, in place.
    - Values from a full import are never touched; `shortcut[date].keys` lists the ones that may be.
    - A night only replaces a shorter one, because the earliest night in an export can be cut off.
    - Totals only grow during a day, so a smaller one (Watch not synced yet) never replaces a larger one.
    - Totals that add iPhone and Watch together are left out.
    Fold exports oldest first; folding the same ones again changes nothing. */
export function foldExport(health: Health, x: ShortcutExport, file = ''): void {
  const live = parseShortcutExport(x, file);
  if (!live?.at) return;
  const put = (date: string, values: HealthDay, wins: (key: string, value: number, old: number) => boolean) => {
    const day = health.days[date] ?? {}, own = new Set(health.shortcut?.[date]?.keys);
    const next = Object.entries(values).filter(([k, v]) => v != null && (day[k] == null || (own.has(k) && wins(k, v, day[k]!))));
    if (!next.length) return;
    for (const [k] of next) own.add(k);
    health.days[date] = { ...day, ...Object.fromEntries(next) };
    (health.shortcut ??= {})[date] = { ...health.shortcut?.[date], keys: [...own].sort() };
  };

  for (const [date, night] of Object.entries(live.nights ?? {})) {
    const old = health.days[date]?.sleepH, own = !!health.shortcut?.[date]?.keys.includes('sleepH');
    if (old != null && !(own && night.sleepH! > old)) continue;
    // Take the whole night: no stage of the shorter one may stay behind.
    if (own) for (const k of health.shortcut![date]!.keys) if (k.startsWith('sleep')) delete health.days[date]![k];
    put(date, night, () => true);
  }

  const { date, at } = live;
  const day = Object.fromEntries(Object.entries(live.day).filter(([k]) => !k.startsWith('sleep') && !live.unsourced?.includes(k)));
  put(date, day, (k, v, old) => !DAY_TOTALS.includes(k) || v > old);
  // Only an export with all of the day's totals (iPhone unlocked, Watch synced) moves the time they stop at.
  const saved = health.shortcut?.[date], totals = saved?.keys.filter(k => DAY_TOTALS.includes(k)) ?? [];
  if (saved && totals.length && totals.every(k => day[k] != null) && !isNewer(saved.at, at)) saved.at = at;

  health.days = Object.fromEntries(Object.entries(health.days).sort());
  if (health.shortcut) health.shortcut = Object.fromEntries(Object.entries(health.shortcut).sort());
}
