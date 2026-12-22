import { useMemo } from 'react';
import { useData } from '@/app/store';
import { byDateDesc } from '@/core/calc';
import { LIBRARY, MUSCLE_LABEL, type Muscle } from '@/core/exercises';

/** Every exercise you've logged plus the library, recently used first. */
export function useExerciseList() {
  const sessions = useData().training.sessions;
  return useMemo(() => {
    const recent: string[] = [];
    for (const s of [...sessions].sort(byDateDesc)) for (const e of s.exercises) if (!recent.some(r => r.toLowerCase() === e.name.toLowerCase())) recent.push(e.name);
    const lib = LIBRARY.map(e => e.name).filter(n => !recent.some(r => r.toLowerCase() === n.toLowerCase()));
    const count = (n: string) => sessions.filter(s => s.exercises.some(e => e.name.toLowerCase() === n.toLowerCase())).length;
    return { recent, all: [...recent, ...lib.sort((a, b) => a.localeCompare(b))], count };
  }, [sessions]);
}

const MUSCLES = Object.keys(MUSCLE_LABEL) as Muscle[];

export function MuscleFilter({ value, onChange }: { value: Muscle | 'all'; onChange: (m: Muscle | 'all') => void }) {
  return (
    <div role="group" aria-label="Muscle group" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-none">
      {(['all', ...MUSCLES] as const).map(m => (
        <button key={m} type="button" aria-pressed={value === m} onClick={() => onChange(m)}
          className="h-9 shrink-0 rounded-full border border-line px-3.5 text-[13px] font-semibold text-muted transition-colors hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg">
          {m === 'all' ? 'All' : MUSCLE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}
