import { describe, expect, it } from 'vitest';
import { addDays, range } from './dates';
import { basicsFirst, foodWeeks, maintenance, primeRows, rangeDays, recovery, verdict, weightWaist } from './home';
import { defaults } from './ops';
import type { Meal } from './types';

/* Invented values. 2026-03-29 is a Sunday. */
const T = '2026-03-29';
function body(kg: (i: number) => number, waist: [string, number][] = [], n = 40) {
  const d = defaults();
  d.body.weighins = range(addDays(T, 1 - n), n).map((date, i) => ({ id: date, date, kg: kg(i) }));
  d.body.measurements = waist.map(([date, cm]) => ({ id: date, date, waist: cm }));
  return d;
}
const meal = (date: string, kcal: number, protein = 100): Meal => ({ id: date + kcal, date, time: '12:00', meal: 'Lunch', items: '', kcal, protein });

describe('weight and waist', () => {
  it('puts the waist first and gives weight as a weekly rate', () => {
    const w = weightWaist(body(i => 100 - i * 0.1, [['2026-02-20', 95], ['2026-03-25', 92.5]]), T, '4w', 'lean');
    expect(w.sentence).toBe('Waist down 2.5 cm since 20 Feb, weight down 0.7 kg a week.');
    expect(w.waistBefore).toBeCloseTo(94.32, 2); // 20 Feb to 25 Mar, where the line crosses 1 Mar
    expect(w.verdict).toBe('on');
  });
  it('calls steady weight with a smaller waist progress when leaning out', () => {
    const w = weightWaist(body(() => 90, [['2026-02-20', 95], ['2026-03-25', 94]]), T, '4w', 'lean');
    expect(w.sentence).toBe('Waist down 1 cm since 20 Feb, weight steady.');
    expect(w.verdict).toBe('on');
  });
  it('says the range when there is no newer waist, and never compares an old one', () => {
    const w = weightWaist(body(i => 100 - i * 0.1, [['2026-02-01', 95], ['2026-02-10', 94]]), T, '4w', 'lean');
    expect(w.sentence).toBe('Weight down 0.7 kg a week over the last 4 weeks.');
    expect(w.waistCm).toBeNull();
  });
  it('starts the rate at the first full week, not at one early weigh-in', () => {
    const w = weightWaist(body(i => (i === 0 ? 100 : 90), [], 22), T, '4w', 'lean');
    expect(w.sentence).toBe('Weight down 0.7 kg a week over the last 4 weeks.');
  });
  it('works without data and with a weigh-in too old for a trend', () => {
    expect(weightWaist(defaults(), T, '4w', 'lean')).toMatchObject({ verdict: null, sentence: 'Log a weigh-in to start the graph.' });
    for (const date of ['2026-03-02', '2026-03-23']) {
      const d = defaults(); d.body.weighins = [{ id: 'a', date, kg: 90 }];
      expect(weightWaist(d, T, '4w', 'lean')).toMatchObject({ verdict: null, sentence: 'Not enough weigh-ins lately to see a trend.' });
    }
  });
  it('"all" starts at the first logged weigh-in, meal or night, not at older Apple Health weights', () => {
    const d = body(() => 90);
    d.health.days = { '2026-01-01': { weightKg: 70 } };
    expect(rangeDays(d, T, 'all')[0]).toBe(d.body.weighins[0]!.date);
    d.food.meals = [meal('2026-01-20', 2000)];
    expect(rangeDays(d, T, 'all')[0]).toBe('2026-01-20');
    d.health.days['2026-01-10'] = { sleepH: 7 };
    expect(rangeDays(d, T, 'all')[0]).toBe('2026-01-10');
  });
  it('judges each phase by its own aim', () => {
    expect([verdict('lean', 0, 1), verdict('lean', -0.4, null), verdict('lean', 0, 0), verdict('lean', 0.3, -1)]).toEqual(['off', 'on', 'steady', 'on']);
    expect([verdict('hold', 0.05, 0), verdict('hold', -0.5, 0)]).toEqual(['on', 'off']);
    expect([verdict('build', 0.2, 0.5), verdict('build', 0.6, 0), verdict('build', -0.3, 0), verdict('build', 0, 0)]).toEqual(['on', 'off', 'off', 'steady']);
  });
});

describe('food', () => {
  it('averages logged, finished days by week', () => {
    const meals = [meal('2026-03-17', 2000), meal('2026-03-18', 2200), meal('2026-03-24', 2400, 170), meal(T, 300, 10)];
    const f = foodWeeks(meals, range(addDays(T, -28), 29), T, { kcal: 2300, protein: 160 });
    expect(f.weeks.map(w => [w.start, w.n, w.kcal])).toEqual([['2026-02-23', 0, null], ['2026-03-02', 0, null], ['2026-03-09', 0, null], ['2026-03-16', 2, 2100], ['2026-03-23', 1, 2400]]);
    expect(f.sentence).toBe('2,200 kcal a day, 100 under target. Protein 123 g, 37 g under target.');
  });
  it('estimates maintenance from intake and the weight trend', () => {
    const d = body(i => 100 - i * 0.05);
    d.food.meals = range(addDays(T, -28), 28).map(x => meal(x, 2200));
    expect(maintenance(d, T)).toEqual({ kcal: 2600, intake: 2200, kgChange: -1.4, days: 28 });
    d.food.meals = d.food.meals.slice(0, 13);
    expect(maintenance(d, T)).toBeNull();
  });
});

it('recovery: sleep against the goal, resting heart rate as a 7-day average', () => {
  const list = range(addDays(T, -28), 29);
  const days = Object.fromEntries(list.map((d, i) => [d, { sleepH: 6.5, restingHr: i < 7 ? 70 : 64, hrv: 50 }]));
  const r = recovery(days, list, 7);
  expect(r.sentence).toBe('6 h 30 min of sleep a night, 30 min under goal. Resting heart rate down 6 bpm.');
  expect(r.last).toEqual([T, T, T]);
  // one high reading on the very first day does not become the starting point
  const spike = Object.fromEntries(list.map((d, i) => [d, { sleepH: 7, restingHr: i ? 60 : 95 }]));
  expect(recovery(spike, list, 7).sentence).toBe('7 h of sleep a night, on goal. Resting heart rate down 5 bpm.');
  const year = recovery(days, range(addDays(T, -364), 365), 7);
  expect([year.weekly, year.days.length, year.sleep.length, year.days.at(-1), year.sleep.at(-1)]).toEqual([true, 53, 53, T, 6.5]);
  expect(recovery({}, list, 7).sentence).toMatch(/after the next Apple Health export/);
});

it('back to prime uses the best of the last 8 weeks and ignores sets without reps', () => {
  const s = (date: string, reps?: number) => ({ id: date, date, name: 'Pull', exercises: [{ name: 'Pull-up', kind: 'bw' as const, sets: [reps ? { reps } : { noReps: true }] }] });
  expect(primeRows([s('2025-10-01', 15), s('2026-03-01', 9), s('2026-03-20', 8), s('2026-03-28')], [{ exercise: 'Pull-up', best: 20 }, { exercise: 'Row', best: 5 }], T))
    .toEqual([{ exercise: 'Pull-up', best: 20, now: 9, date: '2026-03-01', kind: 'bw' }]);
  expect(primeRows([], [], T)).toEqual([]);
});

it('pins pull-ups, dips and push-ups, strict ones only', () => {
  expect(basicsFirst(['Archer push-up', 'Bench press', 'Dip', 'Push-up', 'Strict pull-up'], x => x)).toEqual(['Strict pull-up', 'Dip', 'Push-up', 'Archer push-up', 'Bench press']);
});
