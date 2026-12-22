/* What the first screen says: the numbers, graphs and one plain sentence for each. */
import { avg, dayTotals, exHistory, metricSeries, rolling, rollingAvg, round1, weightSeries, weightStart } from './calc';
import { addDays, daysBetween, fmtShort, mondayOf, range } from './dates';
import type { DataFiles, HealthDay, Meal, Phase, Session } from './types';

export type RangeKey = '4w' | '3m' | 'all';
export const PHASE_LABEL: Record<Phase, string> = { lean: 'Lean out', hold: 'Hold', build: 'Build' };
export type Verdict = 'on' | 'steady' | 'off';
export const VERDICT_LABEL: Record<Verdict, string> = { on: 'On track', steady: 'No change yet', off: 'Off track' };

type Body = Pick<DataFiles, 'health' | 'body' | 'food'>;
/** Every day of the range up to today. "All" starts at the first logged weigh-in, meal or night. */
export function rangeDays(data: Body, today: string, key: RangeKey): string[] {
  const start = [weightStart(weightSeries(data))?.date, ...data.food.meals.map(m => m.date), ...Object.keys(data.health.days).filter(d => data.health.days[d]!.sleepH != null)]
    .reduce<string | undefined>((a, d) => (d && (!a || d < a) ? d : a), undefined);
  const n = key === '4w' ? 29 : key === '3m' ? 92 : Math.max(29, start ? daysBetween(start, today) + 1 : 29);
  return range(addDays(today, 1 - n), n);
}
const overRange = (key: RangeKey) => (key === '4w' ? 'over the last 4 weeks' : key === '3m' ? 'over the last 3 months' : 'since the start');

/* ---------- weight and waist ---------- */
const MIN_KG = 0.1, MIN_CM = 0.5; // smaller changes are noise and read as "steady"
const move = (d: number, min: number, unit: string, dp = 1) => (Math.abs(d) < min ? 'steady' : `${d < 0 ? 'down' : 'up'} ${+Math.abs(d).toFixed(dp)} ${unit}`);

/** Lean out judges the waist first: steady weight with a shrinking waist is progress. */
export function verdict(phase: Phase, kgPerWeek: number | null, waistCm: number | null): Verdict | null {
  if (kgPerWeek == null && waistCm == null) return null;
  const kg = kgPerWeek ?? 0, cm = waistCm ?? 0;
  if (phase === 'lean') {
    if (cm <= -MIN_CM) return 'on';
    if (cm >= MIN_CM) return 'off';
    return kg <= -MIN_KG ? 'on' : kg >= MIN_KG ? 'off' : 'steady';
  }
  if (phase === 'hold') return Math.abs(kg) < 0.2 && Math.abs(cm) < 1.5 ? 'on' : 'off';
  return kg > 0.4 || cm >= 2 ? 'off' : kg >= MIN_KG ? 'on' : kg <= -MIN_KG ? 'off' : 'steady';
}

export function weightWaist(data: Body, today: string, key: RangeKey, phase: Phase) {
  const days = rangeDays(data, today, key), from = days[0]!;
  const start = weightStart(weightSeries(data));
  const ws = weightSeries(data).filter(p => p.date >= start!.date && p.date <= today);
  const kg = days.map(d => ws.find(p => p.date === d)?.kg ?? null);
  const trend = days.map(d => { const a = rollingAvg(ws, d); return a == null ? null : Math.round(a * 100) / 100; });
  const waists = data.body.measurements.filter(m => m.waist != null && m.date <= today).map(m => ({ date: m.date, cm: +m.waist! })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const waist = days.map(d => waists.find(w => w.date === d)?.cm ?? null);

  // The waist line enters from the last measurement before the range, so the graph shows what the sentence compares.
  const older = waists.findLast(w => w.date < from), next = waists.find(w => w.date >= from);
  const waistBefore = older && next ? older.cm + ((next.cm - older.cm) * daysBetween(older.date, from)) / daysBetween(older.date, next.date) : null;

  // Weight: the 7-day average now against the first full one in the range, as a weekly rate.
  const i1 = trend.length - 1, full = trend.findIndex((v, i) => v != null && days[i]! >= addDays(start!.date, 6));
  const i0 = full >= 0 && i1 - full >= 6 ? full : trend.findIndex(v => v != null);
  // one weigh-in carried along by the average is not a trend
  const used = i0 < 0 ? [] : ws.filter(p => p.date > addDays(days[i0]!, -7));
  const spans = used.length > 1 && daysBetween(used[0]!.date, used[used.length - 1]!.date) >= 6;
  const rate = spans && trend[i1] != null && i1 - i0 >= 6 ? (trend[i1]! - trend[i0]!) / ((i1 - i0) / 7) : null;
  // Waist: the newest against the last one before the range, else the first in it.
  const newest = waists[waists.length - 1];
  const base = [...waists].reverse().find(w => w.date <= from) ?? waists[0];
  const waistCm = newest && base && newest !== base && newest.date >= from ? round1(newest.cm - base.cm) : null;

  const kgText = rate == null ? null : `weight ${move(rate, MIN_KG, 'kg a week')}`;
  const cmText = waistCm == null ? null : `waist ${move(waistCm, MIN_CM, 'cm')} since ${fmtShort(base!.date)}`;
  const parts = (phase === 'build' ? [kgText, cmText] : [cmText, kgText]).filter(Boolean).join(', ');
  const sentence = parts ? parts[0]!.toUpperCase() + parts.slice(1) + (cmText ? '' : ` ${overRange(key)}`) + '.'
    : ws.length ? 'Not enough weigh-ins lately to see a trend.' : 'Log a weigh-in to start the graph.';
  return { days, kg, trend, waist, waistBefore, rate, waistCm, sentence, verdict: verdict(phase, rate, waistCm), lastWeigh: ws[ws.length - 1] ?? null, lastWaist: newest ?? null };
}

/* ---------- food ---------- */
/** Averages of the finished, logged days: today would pull them down until dinner. */
export function foodAverage(meals: Meal[], days: string[], today: string) {
  const ds = days.filter(d => d < today).map(d => dayTotals(meals, d)).filter(t => t.n);
  return { n: ds.length, kcal: avg(ds.map(t => t.kcal)), protein: avg(ds.map(t => t.protein)) };
}
const f0 = (n: number) => Math.round(n).toLocaleString('en-GB');
const versus = (d: number, near: number, unit = '') => (Math.abs(d) < near ? 'on target' : `${f0(Math.abs(d))}${unit} ${d < 0 ? 'under' : 'over'} target`);
export function foodWeeks(meals: Meal[], days: string[], today: string, target: { kcal: number; protein: number }) {
  const weeks = [];
  for (let w = mondayOf(days[0]!); w <= today; w = addDays(w, 7)) weeks.push({ start: w, ...foodAverage(meals, range(w, 7), today) });
  while (weeks.length > 1 && !weeks[weeks.length - 1]!.n) weeks.pop();
  const all = foodAverage(meals, days, today);
  const sentence = all.kcal == null ? 'Log meals for a day or two to see your averages.'
    : `${f0(all.kcal)} kcal a day, ${versus(all.kcal - target.kcal, 25)}. Protein ${f0(all.protein!)} g, ${versus(all.protein! - target.protein, 3, ' g')}.`;
  return { weeks, all, sentence };
}

/** Maintenance from what you ate and what the scale did over 28 days (7,700 kcal per kg). An estimate. */
export function maintenance(data: Body, today: string) {
  const ws = weightSeries(data);
  const food = foodAverage(data.food.meals, range(addDays(today, -28), 28), today);
  const now = rollingAvg(ws, today), then = rollingAvg(ws, addDays(today, -28));
  if (food.n < 14 || food.kcal == null || now == null || then == null) return null;
  const kgChange = now - then;
  return { kcal: Math.round((food.kcal - (kgChange / 28) * 7700) / 50) * 50, intake: Math.round(food.kcal), kgChange: round1(kgChange), days: food.n };
}

/* ---------- sleep and recovery ---------- */
const hm = (h: number) => { const m = Math.round(h * 60); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
/** A night per bar only fits about four months; longer ranges show weekly averages. */
const inWeeks = <T>(a: T[], pick: (week: T[]) => T) => { const out: T[] = []; for (let end = a.length; end > 0; end -= 7) out.unshift(pick(a.slice(Math.max(0, end - 7), end))); return out; };
export function recovery(days: Record<string, HealthDay>, list: string[], goalH: number) {
  const from = list[0]!, to = list[list.length - 1]!;
  const raw = (k: 'sleepH' | 'restingHr' | 'hrv') => metricSeries(days, k, from, to).map(p => p.v);
  const early = (k: 'restingHr' | 'hrv') => metricSeries(days, k, addDays(from, -6), to); // six days more, so the first average is a full one
  const smooth = (k: 'restingHr' | 'hrv') => rolling(early(k), 7).slice(6).map(p => p.v);
  const sleep = raw('sleepH'), restingHr = smooth('restingHr'), hrv = smooth('hrv');
  const mean = avg(sleep);
  // from the first full 7-day average, not from one early reading
  const first = early('restingHr').findIndex(p => p.v != null);
  const ends = restingHr.slice(Math.max(0, first)).filter((v): v is number => v != null);
  const hr = ends.length > 7 ? Math.round(ends[ends.length - 1]! - ends[0]!) : null;
  const diff = mean == null ? 0 : mean - goalH;
  const sentence = mean == null ? 'Sleep and recovery appear after the next Apple Health export.'
    : `${hm(mean)} of sleep a night, ${Math.abs(diff) < 0.1 ? 'on goal' : `${hm(Math.abs(diff))} ${diff < 0 ? 'under' : 'over'} goal`}.${hr == null ? '' : ` Resting heart rate ${hr === 0 ? 'steady' : `${hr < 0 ? 'down' : 'up'} ${Math.abs(hr)} bpm`}.`}`;
  const last = (k: 'sleepH' | 'restingHr' | 'hrv') => { const v = raw(k); const i = v.findLastIndex(x => x != null); return i < 0 ? null : list[i]!; };
  const weekly = list.length > 120;
  const thin = (a: (number | null)[]) => (weekly ? inWeeks(a, w => avg(w)) : a);
  return { days: weekly ? inWeeks(list, w => w[w.length - 1]!) : list, weekly, sleep: thin(sleep), restingHr: thin(restingHr), hrv: thin(hrv), sentence, mean, last: [last('sleepH'), last('restingHr'), last('hrv')] };
}

/* ---------- back to prime ---------- */
/** One lift against its best ever (settings.json `prime`): the best of the last 8 weeks, else the last one logged. */
export function primeRows(sessions: Session[], prime: { exercise: string; best: number }[], today: string) {
  return prime.flatMap(p => {
    const h = exHistory(sessions, p.exercise).filter(x => Number.isFinite(x.m));
    const last = h[h.length - 1];
    if (!last || !(p.best > 0)) return [];
    const recent = h.filter(x => x.date > addDays(today, -56));
    const now = recent.length ? recent.reduce((a, x) => (x.m > a.m ? x : a)) : last;
    return [{ exercise: p.exercise, best: p.best, now: now.m, date: now.date, kind: now.ex.kind }];
  });
}

/** Pull-ups, dips and push-ups first; the rest keep their order. */
const BASICS = [/^(strict )?pull-?ups?$/i, /^dips?$/i, /^push-?ups?$/i];
export function basicsFirst<T>(items: T[], name: (x: T) => string): T[] {
  const rank = (x: T) => { const i = BASICS.findIndex(r => r.test(name(x))); return i < 0 ? BASICS.length : i; };
  return [...items].sort((a, b) => rank(a) - rank(b));
}
