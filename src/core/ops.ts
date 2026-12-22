import type { DataFiles, FileName, HealthDay, HealthWorkout, Op, ShortcutDay } from './types';
import { mergeWorkouts } from './workout';

export const FILES: FileName[] = ['food', 'training', 'body', 'activities', 'health', 'settings'];

export const DEFAULT_SETTINGS = { targets: { kcal: 2350, protein: 160 }, goalWeight: 79 };
export const DEFAULT_STEPS_GOAL = 8000;
export const DEFAULT_SLEEP_GOAL_H = 7;

export function defaults(): DataFiles {
  return {
    food: { meals: [] },
    training: { sessions: [] },
    body: { weighins: [], measurements: [] },
    activities: { activities: [] },
    health: { days: {}, workouts: [] },
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}

export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** Applies edit operations to one file's data, in place, and returns it. */
export function applyOps<T extends Record<string, unknown>>(data: T, ops: Op[]): T {
  const d = data as Record<string, unknown>;
  for (const op of ops) {
    if (op.t === 'upsert') {
      const arr = (d[op.c] as { id: string }[] | undefined) ?? (d[op.c] = []) as { id: string }[];
      const i = arr.findIndex(r => r.id === op.r.id);
      if (i >= 0) arr[i] = op.r; else arr.push(op.r);
    } else if (op.t === 'remove') {
      d[op.c] = ((d[op.c] as { id: string }[] | undefined) ?? []).filter(r => r.id !== op.id);
    } else if (op.t === 'set') {
      d[op.k] = op.v;
    } else if (op.t === 'health') {
      const days = (d.days as Record<string, HealthDay> | undefined) ?? {};
      const shortcut = (d.shortcut as Record<string, ShortcutDay> | undefined) ?? {};
      for (const [date, day] of Object.entries(op.days)) {
        // The import wins; what only the Shortcut had (say, a night) stays until an import brings it.
        const left = (shortcut[date]?.keys ?? []).filter(k => day[k] == null && days[date]?.[k] != null && !(k.startsWith('sleep') && day.sleepH != null));
        days[date] = { ...Object.fromEntries(left.map(k => [k, days[date]![k]])), ...day };
        if (left.length) shortcut[date] = { ...shortcut[date], keys: left }; else delete shortcut[date];
      }
      if (d.shortcut) d.shortcut = shortcut;
      d.days = Object.fromEntries(Object.entries(days).sort());
      // Matched by id (type + start in UTC), so the same run exported with another UTC offset is one row.
      d.workouts = mergeWorkouts((d.workouts as HealthWorkout[] | undefined) ?? [], op.workouts);
      d.importedAt = op.at;
    }
  }
  return data;
}

/** File body exactly as the app has always written it (1-space indent, trailing newline). */
export const serialize = (data: unknown) => JSON.stringify(data, null, 1) + '\n';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
