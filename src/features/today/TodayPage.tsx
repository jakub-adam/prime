import { ChevronRight, Plus, Scale, UtensilsCrossed } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useData, useGoals, useHealthDays, useToday } from '@/app/store';
import { dayTotals, weightSeries } from '@/core/calc';
import { fmtDay, fmtDom, fmtDow, fmtLong, fmtRelative, fmtShort, range } from '@/core/dates';
import { foodWeeks, PHASE_LABEL, primeRows, rangeDays, recovery, VERDICT_LABEL, weightWaist, type RangeKey, type Verdict } from '@/core/home';
import { PageHeader } from '@/components/common';
import { PlotStack } from '@/components/plot';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, Segmented } from '@/components/ui/misc';
import { useIsDesktop } from '@/components/ui/sheet';
import { WeighinSheet } from '@/features/body/sheets';
import { MealSheet } from '@/features/food/MealSheet';
import { cn, fmt } from '@/lib/utils';

/* The first screen answers "how am I doing?": what is left of today, then weight and waist, food,
   and recovery. Each graph is headed by the one sentence it adds up to, which links to its page. */

const RANGES: [RangeKey, string][] = [['4w', '4 weeks'], ['3m', '3 months'], ['all', 'All']];
const TONE: Record<Verdict, 'good' | 'neutral' | 'warn'> = { on: 'good', steady: 'neutral', off: 'warn' };
const hours = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

/** The Windows app is a dashboard: in a wide window the graphs take the height there is, so all three show at once.
    Returns graph heights for a design of `base` px plus `rest` px of text around them. */
const onResize = (fn: () => void) => { window.addEventListener('resize', fn); return () => window.removeEventListener('resize', fn); };
function useFit(base: number, rest: number) {
  const height = useSyncExternalStore(onResize, () => window.innerHeight, () => 0);
  const wide = useIsDesktop();
  const k = __DESKTOP__ && wide ? Math.min(2, Math.max(0.6, (height - rest) / base)) : 1;
  return (h: number) => Math.round(h * k);
}

/* ---------- today ---------- */
function Strip() {
  const data = useData();
  const g = useGoals();
  const today = useToday();
  const t = dayTotals(data.food.meals, today);
  const w = useMemo(() => weightSeries(data).findLast(p => p.date <= today), [data, today]);
  const left = (target: number, v: number) => (v > target ? 'over' : 'left');
  const cell = (to: string, label: string, value: string, unit: string, sub: string) => (
    <Link to={to} className="min-w-0 px-3 py-3 transition-colors first:pl-0 last:pr-0 hover:bg-surface-2 sm:px-5">
      <span className="block truncate text-[12px] text-muted">{label}</span>
      <span className="mt-1 block leading-none whitespace-nowrap"><span className="num text-[24px] font-semibold sm:text-[28px]">{value}</span><span className="text-[12px] text-muted"> {unit}</span></span>
      <span className="num mt-1.5 block truncate text-[12px] text-muted">{sub}</span>
    </Link>
  );
  return (
    <section aria-label="Today so far" className="grid grid-cols-3 divide-x divide-line border-y border-line">
      {cell('/food', `Calories ${left(g.kcal, t.kcal)}`, fmt(Math.abs(g.kcal - t.kcal)), 'kcal', `of ${fmt(g.kcal)}`)}
      {cell('/food', `Protein ${left(g.protein, t.protein)}`, fmt(Math.abs(g.protein - t.protein)), 'g', `of ${fmt(g.protein)}`)}
      {cell('/health/weight', 'Weight', w ? fmt(w.kg, 1) : '–', 'kg', w ? fmtRelative(w.date, today) : 'No weigh-in yet')}
    </section>
  );
}

function AddMenu() {
  const today = useToday();
  const [sheet, setSheet] = useState<'meal' | 'weight' | null>(null);
  const item = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-[15px] font-medium outline-none data-[highlighted]:bg-surface-2 [&_svg]:size-[18px] [&_svg]:text-muted';
  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild><Button variant="primary" size="icon" className="rounded-full" aria-label="Add a meal or weigh-in"><Plus /></Button></DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={6} className="z-50 min-w-40 rounded-xl bg-surface p-1 shadow-pop">
            <DropdownMenu.Item className={item} onSelect={() => setSheet('meal')}><UtensilsCrossed aria-hidden /> Meal</DropdownMenu.Item>
            <DropdownMenu.Item className={item} onSelect={() => setSheet('weight')}><Scale aria-hidden /> Weight</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <MealSheet open={sheet === 'meal'} onOpenChange={o => setSheet(o ? 'meal' : null)} date={today} />
      <WeighinSheet open={sheet === 'weight'} onOpenChange={o => setSheet(o ? 'weight' : null)} />
    </>
  );
}

/* ---------- graphs ---------- */
function Graph({ to, id, sentence, lead, aside, children, className }: { to: string; id: string; sentence: string; lead?: boolean; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card aria-labelledby={id} className={cn('flex flex-col px-4 pt-1.5 pb-2.5 sm:px-5', className)}>
      <Link to={to} className="group mb-2 flex min-h-11 items-start gap-2 pt-2">
        <h2 id={id} className={cn('min-w-0 flex-1 leading-snug font-semibold tracking-tight text-balance', lead ? 'text-[20px] lg:text-[24px]' : 'text-[16px]')}>{sentence.replace(/(\d) (?=\S)/g, '$1\u00a0')}</h2>
        <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
      </Link>
      {aside}
      {children}
    </Card>
  );
}

function WeightGraph({ view, className }: { view: RangeKey; className?: string }) {
  const data = useData();
  const today = useToday();
  const { phase } = useGoals();
  const nav = useNavigate();
  const desktop = useIsDesktop();
  const fit = useFit(390, 610);
  const w = useMemo(() => weightWaist(data, today, view, phase), [data, today, view, phase]);
  const last = (a: (number | null)[], i: number) => a.slice(0, i + 1).findLast(v => v != null) ?? null;
  return (
    <Graph to="/health/weight" id="weight-h" sentence={w.sentence} lead className={className}
      aside={w.verdict ? <div className="-mt-1 mb-4"><Badge tone={TONE[w.verdict]}>{PHASE_LABEL[phase]}: {VERDICT_LABEL[w.verdict].toLowerCase()}</Badge></div> : null}>
      <PlotStack days={w.days} onOpen={() => nav('/health/weight')} rules={w.waist.flatMap((v, i) => (v == null ? [] : [i]))}
        panels={[
          { id: 'weight', title: 'Weight', hint: '7-day average, dots are weigh-ins', height: fit(desktop ? 280 : 190), minSpan: 2, big: true,
            marks: [{ kind: 'dots', values: w.kg, color: 'lane' }, { kind: 'line', values: w.trend, color: 'lane' }],
            read: i => {
              const v = i == null ? w.trend[w.trend.length - 1] : w.trend[i], kg = i == null ? null : w.kg[i];
              return { value: v == null ? '–' : fmt(v, 1), unit: 'kg', note: i == null ? 'now' : `${fmtDay(w.days[i]!)}${kg == null ? '' : `, weighed ${fmt(kg, 1)}`}` };
            } },
          { id: 'waist', title: 'Waist', height: fit(desktop ? 110 : 84), minSpan: 2,
            marks: [{ kind: 'points', values: w.waist, color: 'body', before: w.waistBefore }],
            read: i => {
              const v = i == null ? w.lastWaist?.cm : last(w.waist, i);
              return { value: v == null ? '–' : fmt(v, v % 1 ? 1 : 0), unit: 'cm', note: i != null ? fmtDay(w.days[i]!) : w.lastWaist ? fmtShort(w.lastWaist.date) : 'Not measured yet' };
            } },
        ]} />
    </Graph>
  );
}

function FoodGraph({ view, className }: { view: RangeKey; className?: string }) {
  const data = useData();
  const today = useToday();
  const g = useGoals();
  const [open, setOpen] = useState<string | null>(null);
  const f = useMemo(() => foodWeeks(data.food.meals, rangeDays(data, today, view), today, g), [data, today, view, g]);
  const fit = useFit(336, 645);
  const week = f.weeks.find(w => w.start === open);
  const read = (k: 'kcal' | 'protein', unit: string) => (i: number | null) => {
    const w = i == null ? week : f.weeks[i];
    const v = w ? w[k] : f.all[k];
    return { value: v == null ? '–' : fmt(v), unit, note: w ? `week of ${fmtShort(w.start)}` : 'a day' };
  };
  return (
    <Graph to="/food/trends" id="food-h" sentence={f.sentence} className={className}>
      <PlotStack days={f.weeks.map(w => w.start)}
        picks={{
          picked: week ? f.weeks.indexOf(week) : null,
          onPick: i => setOpen(o => (o === f.weeks[i]!.start ? null : f.weeks[i]!.start)),
          label: i => { const w = f.weeks[i]!; return `Week of ${fmtShort(w.start)}: ${w.n ? `${fmt(w.kcal)} kcal and ${fmt(w.protein)} g protein a day` : 'nothing logged'}. Show its days`; },
        }}
        panels={[
          { id: 'kcal', title: 'Calories, by week', height: fit(88), goal: g.kcal, marks: [{ kind: 'bars', values: f.weeks.map(w => w.kcal), color: 'track' }], read: read('kcal', 'kcal') },
          { id: 'protein', title: 'Protein', height: fit(64), goal: g.protein, marks: [{ kind: 'bars', values: f.weeks.map(w => w.protein), color: 'lane' }], read: read('protein', 'g') },
        ]} />
      {week ? <WeekDays start={week.start} /> : null}
    </Graph>
  );
}

/** The seven days behind one bar; each opens that day's meals. */
function WeekDays({ start }: { start: string }) {
  const data = useData();
  const today = useToday();
  return (
    <ul className="mt-3 grid grid-cols-7 border-t border-line pt-2 text-center" aria-label={`Days in the week of ${fmtShort(start)}`}>
      {range(start, 7).map(d => {
        const t = dayTotals(data.food.meals, d);
        const inner = (
          <>
            <span className="text-[11px] text-muted">{fmtDow(d)} {fmtDom(d)}</span>
            <span className="num text-[13px] font-semibold">{t.n ? fmt(t.kcal) : '–'}</span>
            <span className="num text-[12px] text-accent-ink">{t.n ? `${fmt(t.protein)} g` : ''}</span>
          </>
        );
        const cls = 'flex min-h-16 flex-col items-center justify-center rounded-lg';
        return <li key={d}>{d <= today ? <Link to={`/food/${d}`} className={cn(cls, 'transition-colors hover:bg-surface-2')}>{inner}</Link> : <span className={cn(cls, 'opacity-60')}>{inner}</span>}</li>;
      })}
    </ul>
  );
}

function RecoveryGraph({ view, className }: { view: RangeKey; className?: string }) {
  const data = useData();
  const days = useHealthDays();
  const today = useToday();
  const g = useGoals();
  const nav = useNavigate();
  const r = useMemo(() => recovery(days, rangeDays(data, today, view), g.sleepGoalH), [data, days, today, view, g.sleepGoalH]);
  const fit = useFit(336, 645);
  const latest = (a: (number | null)[]) => a.findLast(v => v != null) ?? null;
  const read = (a: (number | null)[], show: (v: number) => string, unit: string, note: string) => (at: number | null) => {
    const i = at ?? (r.weekly ? a.findLastIndex(v => v != null) : -1);
    const v = i < 0 ? latest(a) : a[i];
    return { value: v == null ? '–' : show(v), unit, note: i < 0 ? note : r.weekly ? `week to ${fmtShort(r.days[i]!)}` : fmtDay(r.days[i]!) };
  };
  const when = (d: string | null, now = 'today') => (d === today ? now : d ? fmtRelative(d, today) : 'No data yet');
  return (
    <Graph to="/health/sleep" id="recovery-h" sentence={r.sentence} className={className}>
      <PlotStack days={r.days} onOpen={() => nav('/health/sleep')}
        panels={[
          { id: 'sleep', title: r.weekly ? 'Sleep, weekly average' : 'Sleep, by night', height: fit(88), goal: g.sleepGoalH, marks: [{ kind: 'bars', values: r.sleep, color: 'sleep' }], read: read(r.sleep, hours, 'h', when(r.last[0]!, 'last night')) },
          { id: 'rhr', title: 'Resting heart rate', hint: '7-day avg', height: fit(48), minSpan: 6, marks: [{ kind: 'line', values: r.restingHr, color: 'heart' }], read: read(r.restingHr, v => fmt(v), 'bpm', when(r.last[1]!)) },
          { id: 'hrv', title: 'HRV', hint: '7-day avg', height: fit(48), minSpan: 10, marks: [{ kind: 'line', values: r.hrv, color: 'respiratory' }], read: read(r.hrv, v => fmt(v), 'ms', when(r.last[2]!)) },
        ]} />
    </Graph>
  );
}

/* ---------- back to prime ---------- */
function PrimeRow({ className }: { className?: string }) {
  const sessions = useData().training.sessions;
  const { prime } = useGoals();
  const today = useToday();
  const rows = useMemo(() => primeRows(sessions, prime, today), [sessions, prime, today]);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="prime-h" className={cn('rounded-card bg-surface px-4 py-3 shadow-card sm:px-5', className)}>
      <h2 id="prime-h" className="text-[16px] font-semibold tracking-tight">Back to prime</h2>
      <ul>
        {rows.map(r => (
          <li key={r.exercise}>
            <Link to={`/train/exercise/${encodeURIComponent(r.exercise)}`} className="flex min-h-11 items-center gap-3">
              <span className="min-w-0 truncate text-[14px]">{r.exercise}</span>
              <span aria-hidden className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-surface-3"><span className="block h-full rounded-full bg-lane" style={{ width: `${Math.min(100, (r.now / r.best) * 100)}%` }} /></span>
              <span className="num shrink-0 text-[13px] text-muted"><span className="text-[17px] font-semibold text-ink">{fmt(r.now, r.now % 1 ? 1 : 0)}</span> of {fmt(r.best, r.best % 1 ? 1 : 0)}{r.kind === 'weight' ? ' kg' : r.kind === 'hold' ? ' s' : ''}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TodayPage() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const view = RANGES.find(([k]) => k === params.get('range'))?.[0] ?? '4w';
  return (
    <div className="relative">
      <PageHeader kicker={fmtLong(today)} title="Today" actions={<AddMenu />} className="flex-nowrap lg:mb-4" />
      <Strip />
      {/* On wide screens the switch sits beside the +, which leaves the height to the graphs. */}
      <div className="my-4 lg:absolute lg:top-5 lg:right-15 lg:my-0">
        <Segmented label="Time range for the graphs" value={view} options={RANGES} onChange={v => setParams(v === '4w' ? {} : { range: v }, { replace: true, preventScrollReset: true })} />
      </div>
      <div className="grid grid-cols-1 items-start gap-4 lg:mt-4 lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
        <WeightGraph view={view} className="lg:col-span-7" />
        <div className="contents lg:col-span-5 lg:row-span-2 lg:flex lg:flex-col lg:gap-4">
          <FoodGraph view={view} />
          <RecoveryGraph view={view} />
        </div>
        <PrimeRow className="lg:col-span-7" />
      </div>
    </div>
  );
}
