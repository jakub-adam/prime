import { describe, expect, it } from 'vitest';
import {
  allActivities, dayTotals, draftToSession, e1rm, fmtDur, goals, newDraft, parseDur, prFlags, recentSessionNames,
  rollingAvg, weekStrip, weightSeries, presentMetrics,
} from './calc';
import { CSV_DATASETS, toCsv } from './csv';
import {
  bests, draftFromSession, exerciseRecords, fmtSet, readinessCaption, sessionSets, sessionVolume, stressFor, stressLevel, weightStart, withStress,
} from './calc';
import { mondayOf } from './dates';
import { defaults } from './ops';
import type { Session } from './types';

const sess = (id: string, date: string, name: string, kg: number, reps: number): Session =>
  ({ id, date, name, exercises: [{ name: 'Bench press', kind: 'weight', sets: [{ kg, reps }] }] });

describe('formulas', () => {
  it('Epley e1RM', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 5)).toBeCloseTo(116.667, 3);
  });
  it('durations', () => {
    expect(parseDur('25:30')).toBe(1530);
    expect(parseDur('1:02:03')).toBe(3723);
    expect(parseDur('30')).toBe(1800);
    expect(parseDur('x')).toBeNull();
    expect(fmtDur(3723)).toBe('1:02:03');
  });
  it('7-day weight average uses the last 7 calendar days', () => {
    const s = [{ date: '2026-10-10', kg: 90 }, { date: '2026-10-18', kg: 86 }, { date: '2026-10-25', kg: 85 }];
    expect(rollingAvg(s, '2026-10-25')).toBe(85);
    expect(rollingAvg(s, '2026-10-24')).toBe(86);
  });
  it('goal defaults', () => {
    expect(goals(defaults().settings)).toEqual({ kcal: 2350, protein: 160, goalWeight: 79, stepsGoal: 8000, sleepGoalH: 7, maxHr: 202, easyPaceSec: 390, importRoutes: true, routePrivacyM: 200 });
  });
});

describe('data helpers', () => {
  it('logged weigh-ins win over Apple Health on the same day', () => {
    const d = defaults();
    d.health.days = { '2026-10-01': { weightKg: 88 }, '2026-10-02': { weightKg: 87.5 } };
    d.body.weighins = [{ id: 'w', date: '2026-10-02', kg: 87 }];
    expect(weightSeries(d)).toEqual([
      { date: '2026-10-01', kg: 88, src: 'Apple Health' },
      { date: '2026-10-02', kg: 87, src: 'Logged', id: 'w' },
    ]);
  });
  it('counts "since start" from the first logged weigh-in, not from older Apple Health entries', () => {
    const d = defaults();
    d.health.days = { '2026-03-01': { weightKg: 90 } };
    d.body.weighins = [{ id: 'a', date: '2026-03-10', kg: 95 }, { id: 'b', date: '2026-03-11', kg: 94 }];
    expect(weightStart(weightSeries(d))).toMatchObject({ date: '2026-03-10', kg: 95 });
    d.body.weighins = [];
    expect(weightStart(weightSeries(d))).toMatchObject({ kg: 90 });
  });
  it('claims last night and this morning only when every value is from today', () => {
    const today = '2026-12-22', old = '2026-12-12';
    expect(readinessCaption([today, today, null], today)).toBe('Last night and this morning');
    expect(readinessCaption([old, old], today)).toBe('Last data Sat 12 Dec');
    expect(readinessCaption([today, old], today)).toBe('Some values are older');
    expect(readinessCaption([null], today)).toBe('');
  });
  it('day totals', () => {
    const meals = [{ id: 'a', date: 'd', meal: 'x', kcal: 500, protein: 40 }, { id: 'b', date: 'd', meal: 'y', kcal: 250, protein: 20.5 }];
    expect(dayTotals(meals, 'd')).toMatchObject({ kcal: 750, protein: 60.5, n: 2, carbs: null, fat: null });
    const withMacros = [{ id: 'a', date: 'd', meal: 'x', kcal: 500, protein: 40, carbs: 50, fat: 10.5 }, { id: 'b', date: 'd', meal: 'y', kcal: 250, protein: 20, carbs: 20 }];
    expect(dayTotals(withMacros, 'd')).toMatchObject({ carbs: 70, fat: 10.5, sugar: null });
  });
  it('PR flags mark sessions that beat the previous best', () => {
    const s = [sess('1', '2026-10-01', 'Upper A', 80, 8), sess('2', '2026-10-08', 'Upper A', 82.5, 8), sess('3', '2026-10-15', 'Upper A', 80, 8)];
    expect([...prFlags(s)]).toEqual(['2|bench press']);
  });
  it('workout picker lists recent names first; drafts prefill from the last session of that name', () => {
    const s = [sess('1', '2026-10-01', 'Upper A', 80, 8), sess('2', '2026-10-08', 'Lower A', 100, 5)];
    expect(recentSessionNames(s)).toEqual(['Lower A', 'Upper A']);
    const d = newDraft(s, 'Upper A', '2026-10-25');
    expect(d.exercises.map(e => [e.name, e.sets.length])).toEqual([['Bench press', 1]]);
    expect(newDraft(s, '', '2026-10-25').exercises).toEqual([]);
  });
  it('draftToSession drops empty sets and validates', () => {
    const d = newDraft([], 'X', '2026-10-25');
    expect(draftToSession(d, () => 'id')).toBe('Fill in at least one set.');
    d.exercises.push({ name: 'Dips', kind: 'bw', sets: [{ reps: '10', kg: '', sec: '' }, { reps: '', kg: '', sec: '' }] });
    expect(draftToSession(d, () => 'abc')).toEqual({ id: '2026-10-25_abc', date: '2026-10-25', name: 'X', notes: '', exercises: [{ name: 'Dips', kind: 'bw', sets: [{ reps: 10 }] }] });
  });
});

describe('set tags', () => {
  const s: Session = { id: 's', date: '2026-03-02', name: 'Push', exercises: [
    { name: 'Dip', kind: 'bw', sets: [{ noReps: true, toFailure: true }, { noReps: true, toFailure: true }] },
    { name: 'Bench press', kind: 'weight', sets: [{ kg: 80, reps: 8, toFailure: true }, { kg: 100, noReps: true }] },
  ] };
  it('are written next to the set', () => {
    expect(fmtSet('bw', { noReps: true, toFailure: true })).toBe('x F');
    expect(fmtSet('bw', { reps: 12, toFailure: true })).toBe('12 reps F');
    expect(fmtSet('weight', { kg: 80, noReps: true })).toBe('80 kg × x');
    expect(fmtSet('weight', { kg: 80, reps: 8 })).toBe('80 kg × 8');
    expect(fmtSet('hold', { noReps: true, kg: 5 })).toBe('x +5 kg');
  });
  it('leave sets without reps out of every stat', () => {
    expect(sessionSets(s)).toBe(1);
    expect(sessionVolume(s)).toBe(640);
    expect(bests([s]).map(b => b.name)).toEqual(['Bench press']);
    expect(exerciseRecords([s], 'Dip')).toBeNull();
    expect(exerciseRecords([s], 'Bench press')!.heaviest!.kg).toBe(80);
  });
  it('survive editing the workout', () => {
    expect((draftToSession(draftFromSession(s), () => 'x') as Session).exercises).toEqual(s.exercises);
    const d = draftFromSession(s);
    d.exercises[0]!.sets[0]!.reps = '12'; // the count turns up later
    expect((draftToSession(d, () => 'x') as Session).exercises[0]!.sets[0]).toEqual({ reps: 12, toFailure: true });
  });
});

describe('activities and the week strip', () => {
  const d = defaults();
  d.activities.activities = [{ id: 'r1', date: '2026-10-21', type: 'Run', distanceKm: 5.2, durationSec: 1900 }];
  d.health.workouts = [
    { type: 'Running', start: '2026-10-21 07:00:00 +0200', durationMin: 31.5, distanceKm: 5.18, activeKcal: 400, avgHr: 158 },
    { type: 'Walking', start: '2026-10-22 18:00:00 +0200', durationMin: 40, distanceKm: 3.1, activeKcal: 150, avgHr: 100 },
    { type: 'Running', start: '2026-10-22 07:00:00 +0200', durationMin: 25, distanceKm: 4, activeKcal: 300, avgHr: 150 },
  ];
  d.training.sessions = [sess('s1', '2026-10-20', 'Lower A', 100, 5)];

  it('merges the same run from both sources', () => {
    const acts = allActivities(d);
    expect(acts.map(a => a.id)).toEqual(['Walking_20261022T160000Z', 'Running_20261022T050000Z', 'r1']);
    const r1 = acts.find(a => a.id === 'r1')!;
    expect(r1.merged).toBe(true);
    expect(r1.avgHr).toBe(158);
  });
  it('builds Monday–Sunday from real data only', () => {
    const today = '2026-10-23';
    const wk = weekStrip(d, mondayOf(today), today);
    expect(wk.map(x => x.date)).toEqual(['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25']);
    expect(wk.map(x => x.state)).toEqual(['rest', 'logged', 'logged', 'logged', 'empty', 'empty', 'empty']);
    expect(wk[1]!.items.map(i => i.label)).toEqual(['Lower A']);
    expect(wk[2]!.items.map(i => i.label)).toEqual(['Run 5.2 km']);
    expect(wk[3]!.items.map(i => i.label)).toEqual(['Walk 3.1 km', 'Run 4.0 km']);
    expect(wk[4]!.isToday).toBe(true);
  });
  it('lists only health metrics that have data', () => {
    expect(presentMetrics({ a: { steps: 1, hrv: 50 }, b: { vo2max: 40 } })).toEqual(['steps', 'hrv', 'vo2max']);
  });
});

describe('csv', () => {
  it('escapes cells', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"'], [null, 3]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n,3\r\n');
  });
  it('flattens training sets', () => {
    const d = defaults();
    d.training.sessions = [sess('s', '2026-10-01', 'U', 80, 8)];
    expect(CSV_DATASETS.find(x => x.key === 'sets')!.build(d)).toContain('s,2026-10-01,U,Bench press,weight,1,8,80,,,');
  });
});

describe('stress estimate', () => {
  const days: Record<string, { hrv?: number; restingHr?: number }> = {};
  for (let i = 1; i <= 14; i++) days[`2026-10-${String(i).padStart(2, '0')}`] = { hrv: i % 2 ? 50 : 60, restingHr: i % 2 ? 60 : 64 };
  it('is 50 on a normal day and rises with low HRV and high resting HR', () => {
    expect(stressFor({ ...days, '2026-10-15': { hrv: 55, restingHr: 62 } }, '2026-10-15')!.score).toBe(50);
    const bad = stressFor({ ...days, '2026-10-15': { hrv: 40, restingHr: 70 } }, '2026-10-15')!;
    expect(bad.score).toBeGreaterThan(80);
    expect(bad.hrv!.z).toBeLessThan(0);
    expect(stressLevel(bad.score)).toBe('high');
    const good = stressFor({ ...days, '2026-10-15': { hrv: 70, restingHr: 56 } }, '2026-10-15')!;
    expect(good.score).toBeLessThan(20);
  });
  it('needs a baseline of 5 earlier days and works with one signal', () => {
    expect(stressFor(days, '2026-10-03')).toBeNull();
    expect(stressFor({ ...days, '2026-10-15': { restingHr: 62 } }, '2026-10-15')!.hrv).toBeNull();
  });
  it('adds stress without changing the input', () => {
    const copy = JSON.parse(JSON.stringify(days));
    const out = withStress(days);
    expect(days).toEqual(copy);
    expect(out['2026-10-14']!.stress).toBeTypeOf('number');
    expect(out['2026-10-02']!.stress).toBeUndefined();
  });
});
