import { describe, expect, it } from 'vitest';
import {
  doubledKeys, durationSec, foldExport, latestInboxFile, mergeLive, numbers, parseSamples, parseShortcutExport, partialDays, savedAt, settledDays, shortcutDate, sleepNights,
  type ShortcutExport,
} from './live';
import type { DataFiles } from './types';

/* Same shape as the Shortcut writes to inbox/ (invented values). */
const EXPORT: ShortcutExport = {
  exported_at: '2026-03-10T13:20:00+01:00',
  vo2max: '41',
  weight_kg: '90',
  workouts: '8.5\n2.5',
  today: {
    date: '2026-03-10',
    steps: '100\n500\n200\n50',
    distance_km: '0.1000000000000006\n0.4\n0.25',
    flights: '1\n1\n3',
    active_kcal: '',
    resting_kcal: '',
    exercise_min: '',
    heart_rate: '62\n71\n95',
    resting_hr_bpm: '',
    hrv_ms: '41',
    walking_hr_avg: '',
    respiratory_rate: '',
    blood_oxygen: '0.97\n0.99',
    sleep: 'Core\nDeep\nCore\nAwake\nREM\nIn Bed',
    sleep_duration: '20:00\n45\n1:00:00\n2:30\n25:00\n8:00:00',
  },
};

describe('Shortcut inbox', () => {
  it('picks the newest export and ignores other files', () => {
    expect(latestInboxFile(['health_test.json', 'health_2026-03-10.json', 'health_2026-03-10_131537.json', 'health_2026-03-09_235959.json', 'notes.md']))
      .toBe('health_2026-03-10_131537.json');
    expect(latestInboxFile(['health_test.json'])).toBeNull();
    expect(latestInboxFile(['health_2026-03-10_131537.json', 'latest.json'])).toBe('latest.json');
  });

  it('reads newline lists and durations', () => {
    expect(numbers('1\n2,5\n\nx')).toEqual([1, 2.5]);
    expect(durationSec('30')).toBe(30);
    expect(durationSec('28:02')).toBe(28 * 60 + 2);
    expect(durationSec('1:05:05')).toBe(3905);
    expect(durationSec('1 hr 5 min')).toBe(3900);
    expect(durationSec('')).toBeNull();
  });

  it('turns an export into a health day', () => {
    const live = parseShortcutExport(EXPORT, 'health_2026-03-10_132552.json')!;
    expect(live.date).toBe('2026-03-10');
    expect(live.at).toBe('2026-03-10T13:20:00+01:00');
    const d = live.day;
    expect(d.steps).toBe(850);
    expect(d.distanceKm).toBe(0.75);
    expect(d.flights).toBe(5);
    expect(d.hrAvg).toBe(76);
    expect(d.hrMin).toBe(62);
    expect(d.hrMax).toBe(95);
    expect(d.hrv).toBe(41);
    expect(d.spo2).toBe(98);
    expect(d.vo2max).toBeUndefined(); // undated readings of the last weeks, not today's
    expect(d.weightKg).toBeUndefined();
    // empty lists stay out instead of becoming 0
    expect(d.activeKcal).toBeUndefined();
    expect(d.restingHr).toBeUndefined();
    // sleep: Core 20:00 + 1:00:00, Deep 0:45, REM 25:00, Awake 2:30; In Bed is not sleep
    expect(d.sleepCoreH).toBeCloseTo(1.33, 2);
    expect(d.sleepRemH).toBeCloseTo(0.42, 2);
    expect(d.sleepAwakeH).toBeCloseTo(0.04, 2);
    expect(d.sleepH).toBeCloseTo((20 * 60 + 45 + 3600 + 25 * 60) / 3600, 2);
  });

  it('counts only last night when the export reaches back several nights', () => {
    const live = parseShortcutExport({
      ...EXPORT,
      today: {
        ...EXPORT.today,
        // night 8-9 Nov (1 h Core), then night 9-10 Nov (2 h Core + 30 min REM)
        sleep: 'Core\nCore\nREM',
        sleep_duration: '1:00:00\n2:00:00\n30:00',
        sleep_start: '8 Mar 2026 at 23:00\n9 Mar 2026 at 23:00\n10 Mar 2026 at 01:00',
      },
    }, 'latest.json')!;
    expect(live.day.sleepCoreH).toBe(2);
    expect(live.day.sleepRemH).toBe(0.5);
    expect(live.day.sleepH).toBe(2.5);
  });

  it('reads Shortcut dates and falls back when start times are missing', () => {
    expect(new Date(shortcutDate('9 Mar 2026 at 22:48')!).getHours()).toBe(22);
    expect(new Date(shortcutDate('Mar 9, 2026 at 10:48 PM')!).getHours()).toBe(22);
    expect(shortcutDate('Core')).toBeNull();
    expect(sleepNights(['Core', 'Deep'], ['x', 'y'], ['1:00', '2:00'])).toBeNull();
  });

  it('takes the date from the export when the file is latest.json', () => {
    expect(parseShortcutExport(EXPORT, 'latest.json')?.date).toBe('2026-03-10');
    expect(parseShortcutExport({ ...EXPORT, today: { ...EXPORT.today, date: undefined } }, 'latest.json')).toBeNull();
  });

  it('returns null for the test export', () => {
    expect(parseShortcutExport({ message: 'hi', exported_at: 'x' } as ShortcutExport, 'health_test.json')).toBeNull();
  });

  it('lays live values over health.json unless a full import is newer', () => {
    const live = parseShortcutExport(EXPORT, 'health_2026-03-10_132552.json')!;
    const days = { '2026-03-09': { steps: 9000 }, '2026-03-10': { steps: 300, restingHr: 55 } };
    const merged = mergeLive(days, live, '2026-03-09T20:00:00Z');
    expect(merged['2026-03-10']).toMatchObject({ steps: 850, restingHr: 55 });
    expect(merged['2026-03-09']).toEqual({ steps: 9000 });
    expect(days['2026-03-10'].steps).toBe(300); // input untouched
    const newer = mergeLive(days, live, '2026-03-10T20:00:00Z');
    expect(newer['2026-03-10']).toMatchObject({ steps: 300, restingHr: 55, hrv: 41 });
  });
});

describe('latest readings and samples', () => {
  const today = { ...EXPORT.today, heart_rate: '95\n62\n71', heart_rate_at: '10 Mar 2026 at 12:10\n10 Mar 2026 at 02:40\n10 Mar 2026 at 13:20' };

  it('takes the newest timed sample as the latest reading, whatever the list order', () => {
    const live = parseShortcutExport({ ...EXPORT, today }, 'latest.json')!;
    expect(live.latest?.hrAvg?.v).toBe(71);
    expect(new Date(live.latest!.hrAvg!.at!).getHours()).toBe(13);
    expect(live.series?.hrAvg?.map(s => s.v)).toEqual([62, 95, 71]); // sorted by time
  });

  it('claims no latest reading when the samples carry no times', () => {
    const live = parseShortcutExport(EXPORT, 'latest.json')!;
    expect(live.latest?.hrAvg).toBeUndefined();
    expect(live.series?.hrAvg?.map(s => s.v)).toEqual([62, 71, 95]);
    expect(live.series?.hrAvg?.[0]?.t).toBeUndefined();
  });

  it('gives counted things a running total as of the export', () => {
    const live = parseShortcutExport(EXPORT, 'latest.json')!;
    expect(live.latest?.steps).toEqual({ v: 850, at: '2026-03-10T13:20:00+01:00' });
    expect(live.latest?.spo2).toBeUndefined();
    expect(parseSamples({ blood_oxygen: '0.97\n0.99' }, '').series.spo2?.map(s => s.v)).toEqual([97, 99]);
  });
});

/* ---------- saving exports in health.json ---------- */
type Health = DataFiles['health'];
const saved = (days: Health['days'] = {}, more: Partial<Health> = {}): Health => ({ days, workouts: [], ...more });
/** One export; `nights` as [start, "h:mm:ss" asleep in Core]. */
const exp = (at: string, today: Record<string, string> = {}, nights: [string, string][] = []): ShortcutExport => ({
  exported_at: `${at}:00+01:00`,
  today: { date: at.slice(0, 10), ...today, sleep: nights.map(() => 'Core').join('\n'), sleep_duration: nights.map(n => n[1]).join('\n'), sleep_start: nights.map(n => n[0]).join('\n') },
});

describe('folding exports into health.json', () => {
  it('saves every night in the export and keeps all earlier days', () => {
    const h = saved({ '2026-12-10': { sleepH: 7, steps: 5000 } }, { importedAt: '2026-12-10T22:00:00Z' });
    foldExport(h, exp('2026-12-15T07:40', {}, [['12 Dec 2026 at 23:30', '7:00:00'], ['14 Dec 2026 at 00:10', '6:00:00'], ['14 Dec 2026 at 23:00', '5:30:00']]));
    expect(Object.keys(h.days)).toEqual(['2026-12-10', '2026-12-13', '2026-12-14', '2026-12-15']);
    expect(h.days['2026-12-10']).toEqual({ sleepH: 7, steps: 5000 });
    expect(['2026-12-13', '2026-12-14', '2026-12-15'].map(d => h.days[d]!.sleepH)).toEqual([7, 6, 5.5]);
    expect(h.days['2026-12-13']).toMatchObject({ sleepStartMin: -30, sleepEndMin: 390 });
  });

  it('never lets a cut-off night replace a longer one, but takes a longer one', () => {
    const h = saved();
    foldExport(h, exp('2026-12-13T08:00', {}, [['12 Dec 2026 at 23:00', '8:00:00']]));
    foldExport(h, exp('2026-12-15T08:00', {}, [['13 Dec 2026 at 04:00', '3:00:00']]));
    expect(h.days['2026-12-13']!.sleepH).toBe(8);
    foldExport(h, exp('2026-12-15T09:00', {}, [['12 Dec 2026 at 22:30', '8:30:00']]));
    expect(h.days['2026-12-13']!.sleepH).toBe(8.5);
  });

  it('never changes a value from a full import, only fills what it lacks', () => {
    const h = saved({ '2026-12-12': { restingHr: 60, activeKcal: 600, sleepH: 6 } }, { importedAt: '2026-12-12T18:00:00Z' });
    foldExport(h, exp('2026-12-12T22:30', { resting_hr_bpm: '70', active_kcal: '900', hrv_ms: '55' }, [['11 Dec 2026 at 22:00', '9:00:00']]));
    expect(h.days['2026-12-12']).toEqual({ restingHr: 60, activeKcal: 600, sleepH: 6, hrv: 55 });
    expect(h.shortcut!['2026-12-12']!.keys).toEqual(['hrv']);
  });

  it('keeps the largest total and the newest reading of a day, and changes nothing the second time', () => {
    const h = saved(), a = exp('2026-12-15T12:00', { active_kcal: '300', hrv_ms: '50' }), b = exp('2026-12-15T18:00', { active_kcal: '20', hrv_ms: '60' });
    [a, b].forEach(x => foldExport(h, x));
    expect(h.days['2026-12-15']).toEqual({ activeKcal: 300, hrv: 60 });
    const once = JSON.stringify(h);
    [a, b].forEach(x => foldExport(h, x));
    expect(JSON.stringify(h)).toBe(once);
  });

  it('leaves steps, distance and flights out until the samples have sources, then uses the larger one', () => {
    const plain = { steps: '5000\n4000\n1000', distance_km: '3\n2.5\n1', flights: '4\n3\n1', active_kcal: '100' };
    const h = saved();
    foldExport(h, exp('2026-12-15T22:00', plain));
    expect(h.days['2026-12-15']).toEqual({ activeKcal: 100 });
    expect(parseShortcutExport(exp('2026-12-15T22:00', plain))).toMatchObject({ day: { steps: 10000 }, unsourced: ['steps', 'distanceKm', 'flights'] });
    const src = 'Watch\niPhone\nWatch';
    foldExport(h, exp('2026-12-15T22:05', { ...plain, steps_source: src, distance_km_source: src, flights_source: src }));
    expect(h.days['2026-12-15']).toEqual({ activeKcal: 100, steps: 6000, distanceKm: 4, flights: 5 });
    // a list that doesn't line up with the samples can't be trusted
    expect(parseShortcutExport(exp('2026-12-15T22:00', { steps: '1\n2', steps_source: 'Watch' }))!.unsourced).toEqual(['steps']);
  });
});

describe('exports that must not spoil saved data', () => {
  it('never saves sleep without start times: it can be several nights added up', () => {
    const h = saved(), x = exp('2026-12-15T08:00', { sleep: '', hrv_ms: '50' });
    Object.assign(x.today!, { sleep: 'Core\nCore\nCore', sleep_duration: '7:00:00\n7:00:00\n7:00:00', sleep_start: '' });
    expect(parseShortcutExport(x)!.day.sleepH).toBe(21);
    foldExport(h, x);
    expect(h.days['2026-12-15']).toEqual({ hrv: 50 });
  });
  it('replaces a night as a whole', () => {
    const h = saved({ '2026-12-15': { sleepH: 3, sleepRemH: 1, sleepCoreH: 2 } }, { shortcut: { '2026-12-15': { keys: ['sleepCoreH', 'sleepH', 'sleepRemH'] } } });
    foldExport(h, exp('2026-12-15T09:00', {}, [['14 Dec 2026 at 23:00', '8:00:00']]));
    expect(h.days['2026-12-15']).toEqual({ sleepH: 8, sleepCoreH: 8, sleepStartMin: -60, sleepEndMin: 420 });
  });
  it('an import that is newer than the export clears the warning about both devices', () => {
    const live = parseShortcutExport(exp('2026-12-15T12:00', { steps: '10', flights: '2' }));
    expect(doubledKeys(saved(), live, '2026-12-15')).toEqual(['steps', 'flights']);
    expect(doubledKeys(saved({ '2026-12-15': { steps: 6 } }, { importedAt: '2026-12-15T18:00:00Z' }), live, '2026-12-15')).toEqual(['flights']);
  });
});

describe('partial days', () => {
  it('are days whose totals stop before 21:00', () => {
    const h = saved();
    foldExport(h, exp('2026-12-14T20:59', { active_kcal: '500' }));
    foldExport(h, exp('2026-12-15T21:00', { active_kcal: '500' }));
    // an evening export without totals doesn't complete the day
    foldExport(h, exp('2026-12-16T12:00', { active_kcal: '200' }));
    foldExport(h, exp('2026-12-16T22:00', { hrv_ms: '50' }));
    // nor does one that has only some of the totals
    foldExport(h, exp('2026-12-17T12:00', { active_kcal: '200', exercise_min: '5' }));
    foldExport(h, exp('2026-12-17T22:00', { exercise_min: '9' }));
    // only a night: there are no totals to be partial
    foldExport(h, exp('2026-12-18T08:00', {}, [['16 Dec 2026 at 23:00', '7:00:00']]));
    expect(partialDays(h, null)).toEqual({ '2026-12-14': '20:59', '2026-12-16': '12:00', '2026-12-17': '12:00' });
    // an import of older data doesn't complete them
    expect(partialDays({ ...h, importedAt: '2026-12-22T21:30:00Z' }, null)['2026-12-14']).toBe('20:59');
  });

  it('a full import completes the days before it, and is partial itself when made before 21:00', () => {
    const days = { '2026-12-11': { steps: 1 }, '2026-12-12': { steps: 1 } };
    const at = (h: number) => new Date(2026, 11, 12, h, 5).toISOString();
    const shortcut = { '2026-12-11': { keys: ['hrv'], at: '2026-12-11T10:00:00+01:00' } };
    expect(partialDays(saved(days, { importedAt: at(19), shortcut }), null)).toEqual({ '2026-12-12': '19:05' });
    expect(partialDays(saved(days, { importedAt: at(22), shortcut }), null)).toEqual({});
  });

  it('leave averages without their totals, but keep sleep, resting heart rate and HRV', () => {
    const live = parseShortcutExport(exp('2026-12-16T22:00', { steps: '9000\n9000', active_kcal: '700' }));
    const days = { '2026-12-15': { activeKcal: 80, sleepH: 6, restingHr: 70, hrv: 50 }, '2026-12-16': live!.day };
    const out = settledDays(days, { '2026-12-15': '07:39' }, doubledKeys(saved(days), live, '2026-12-16'), '2026-12-16');
    expect(out['2026-12-15']).toEqual({ sleepH: 6, restingHr: 70, hrv: 50 });
    expect(out['2026-12-16']).toEqual({ activeKcal: 700 }); // today's steps add both devices
    expect(days['2026-12-15'].activeKcal).toBe(80);
  });

  it('shows totals of both devices for today only', () => {
    const live = parseShortcutExport(exp('2026-12-15T22:00', { steps: '10', active_kcal: '5' }));
    expect(mergeLive({}, live, undefined, '2026-12-15')['2026-12-15']).toEqual({ steps: 10, activeKcal: 5 });
    expect(mergeLive({}, live, undefined, '2026-12-16')['2026-12-15']).toEqual({ activeKcal: 5 });
  });

  it('knows when a day was last saved', () => {
    const h = saved({}, { importedAt: '2026-12-12T18:00:00Z', shortcut: { '2026-12-15': { keys: [], at: '2026-12-15T07:39:00+01:00' } } });
    expect(savedAt(h, '2026-12-15')).toBe('2026-12-15T07:39:00+01:00');
    expect(savedAt(h, '2026-12-12')).toBe('2026-12-12T18:00:00Z');
  });
});
