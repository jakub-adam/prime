/* Graphs for the first screen: plain SVG, so it opens at once without the charting library.
   A stack of panels shares one timeline, because different units never share an axis.
   Point or drag sideways to read a day; a tap opens the full page. */
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { fmtShort } from '@/core/dates';
import { cn } from '@/lib/utils';
import { COLOR, type ChartColor } from './spark';

export type Mark = {
  /** line breaks where values are missing; points are few, joined and labelled */
  kind: 'line' | 'dots' | 'points' | 'bars';
  values: (number | null)[];
  color: ChartColor;
  /** points only: where the line stands as the range begins */
  before?: number | null;
};
export type Reading = { value: string; unit?: string; note?: string };
export type Panel = {
  id: string;
  title: string;
  hint?: string;
  height: number;
  marks: Mark[];
  goal?: number;
  /** bars start at zero; lines show at least this much, so noise does not look like change */
  minSpan?: number;
  big?: boolean;
  /** what the panel says for one day, or for now */
  read: (i: number | null) => Reading;
};

const GUTTER = 38;
const compact = (v: number) => (+v.toFixed(1)).toLocaleString('en-GB');

function scaleFor(p: Panel) {
  const v = p.marks.flatMap(m => [...m.values, m.before]).filter((x): x is number => x != null);
  if (p.goal != null) v.push(p.goal);
  if (!v.length) return null;
  const zero = p.marks.some(m => m.kind === 'bars');
  let lo = zero ? 0 : Math.min(...v), hi = Math.max(...v);
  if (!zero) {
    const extra = Math.max(0, (p.minSpan ?? 1) - (hi - lo)) / 2;
    lo -= extra; hi += extra;
  }
  const pad = (hi - lo || 1) * 0.1;
  hi += pad;
  if (!zero) lo -= pad;
  const most = p.height < 100 ? 2 : p.height < 180 ? 3 : 5;
  const mag = Math.pow(10, Math.floor(Math.log10((hi - lo) / most)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => (hi - lo) / s <= most) ?? 10 * mag;
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step - 1e-9) * step; t <= hi; t += step) ticks.push(+t.toFixed(6));
  const H = p.height, top = p.marks.some(m => m.kind === 'points') ? 18 : 1; // room for the labels above the points
  return { ticks, y: (x: number) => H - 1 - ((x - lo) / (hi - lo)) * (H - 1 - top) };
}

function path(values: (number | null)[], x: (i: number) => number, y: (v: number) => number, join: boolean) {
  let d = '', open = false;
  values.forEach((v, i) => {
    if (v == null) { if (!join) open = false; return; }
    const at = `${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    d += open ? `L${at}` : `M${at}L${at}`; // the extra point keeps a lone day visible as a dot
    open = true;
  });
  return d;
}

export function PlotStack({ days, panels, rules, onOpen, picks, className }: {
  days: string[];
  panels: Panel[];
  /** days marked through every panel, so the eye can carry one across */
  rules?: number[];
  onOpen?: () => void;
  /** one button per day instead of opening a page */
  picks?: { label: (i: number) => string; picked: number | null; onPick: (i: number) => void };
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const down = useRef<number | null>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = days.length, W = Math.max(0, width - GUTTER), band = W / n;
  const x = (i: number) => (i + 0.5) * band;
  const index = at != null && at < n ? at : null;
  const track = (e: PointerEvent) => {
    const px = e.clientX - root.current!.getBoundingClientRect().left;
    setAt(px < 0 || px > W ? null : Math.min(n - 1, Math.floor(px / band)));
  };
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(W / 76))));
  const bar = Math.max(1.5, Math.min(picks ? 42 : 26, band - Math.min(picks ? 6 : 2, band * 0.3)));

  return (
    <div ref={root} className={cn('relative touch-pan-y select-none', onOpen && 'cursor-pointer', className)}
      onPointerDown={e => { down.current = e.clientX; if (e.pointerType !== 'mouse') track(e); }}
      onPointerMove={track} onPointerLeave={() => setAt(null)} onPointerCancel={() => setAt(null)}
      onPointerUp={e => { if (e.pointerType !== 'mouse') setAt(null); }}
      onClick={e => { if (onOpen && Math.abs(e.clientX - (down.current ?? e.clientX)) < 8) onOpen(); }}>
      {panels.map((p, pi) => {
        const s = scaleFor(p), now = p.read(null), r = index == null ? now : p.read(index);
        return (
          <div key={p.id} className={pi ? 'mt-4' : undefined}>
            <div className={cn('mb-2 flex items-baseline justify-between gap-3', p.big && 'items-end')}>
              <div className="min-w-0 truncate text-[13px] leading-snug"><span className="font-medium">{p.title}</span>{p.hint ? <span className={cn('text-[12px] text-muted', p.big ? 'block' : 'ml-1.5')}>{p.hint}</span> : null}</div>
              <div className="num shrink-0 text-right leading-none">
                <span className={cn('font-semibold', p.big ? 'text-[34px]' : 'text-[18px]')}>{r.value}</span>
                {r.unit ? <span className="text-[12px] text-muted"> {r.unit}</span> : null}
                {r.note ? <span className={cn('text-[12px] text-muted', p.big ? 'mt-1 block' : 'ml-1.5')}>{r.note}</span> : null}
              </div>
            </div>
            <svg width={width} height={p.height} className="block overflow-visible" role="img" aria-label={`${p.title}: ${now.value}${now.unit ? ` ${now.unit}` : ''}${now.note ? `, ${now.note}` : ''}`}>
              {s && W > 0 ? (
                <>
                  {s.ticks.filter(t => p.goal == null || Math.abs(s.y(t) - s.y(p.goal)) > 13).map(t => (
                    <g key={t}><line x2={W} y1={s.y(t)} y2={s.y(t)} stroke="var(--chart-grid)" /><text x={W + 8} y={s.y(t) + 4} className="fill-muted text-[11px]">{compact(t)}</text></g>
                  ))}
                  {rules?.map(i => <line key={i} x1={x(i)} x2={x(i)} y2={p.height} stroke="var(--line-strong)" strokeDasharray="1 4" strokeLinecap="round" />)}
                  <g className="plot-draw" key={`${days[0]}${n}`}>
                    {p.marks.map((m, mi) => {
                      const c = COLOR[m.color];
                      if (m.kind === 'bars') return m.values.map((v, i) => {
                        if (v == null) return null;
                        const top = s.y(v), rr = Math.min(4, bar / 2), l = x(i) - bar / 2, b = p.height;
                        const quiet = picks?.picked != null ? picks.picked !== i : !picks && p.goal != null && v < p.goal;
                        return (
                          <g key={`${mi}-${i}`}>
                            <path d={`M${l},${b}V${top + rr}q0,${-rr} ${rr},${-rr}h${bar - 2 * rr}q${rr},0 ${rr},${rr}V${b}z`} fill={c} opacity={quiet ? (picks ? 0.28 : 0.42) : 1} />
                            {picks && bar >= 36 ? <text x={x(i)} y={b - 8} textAnchor="middle" className={cn('num text-[11px] font-medium', quiet ? 'fill-ink' : 'fill-surface')}>{compact(Math.round(v))}</text> : null}
                          </g>
                        );
                      });
                      if (m.kind === 'dots') return m.values.map((v, i) => (v == null ? null : <circle key={`${mi}-${i}`} cx={x(i)} cy={s.y(v)} r={n > 60 ? 2 : 3} fill={c} opacity={0.4} />));
                      const last = m.values.findLastIndex(v => v != null);
                      const spots = m.kind === 'points' ? m.values.flatMap((v, i) => (v == null ? [] : [i])) : last < 0 ? [] : [last];
                      let edge = Infinity; // labels are kept from the newest back, where they fit
                      const named = new Set(m.kind === 'points' ? [...spots].reverse().filter(i => { if (edge - x(i) < 34) return false; edge = x(i); return true; }) : []);
                      return (
                        <g key={mi}>
                          <path className="plot-line" pathLength={1} d={(m.before != null ? `M0,${s.y(m.before).toFixed(1)}` : '') + path(m.values, x, s.y, m.kind === 'points').replace(/^M/, m.before != null ? 'L' : 'M')} fill="none" stroke={c} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
                          {spots.map(i => <circle key={i} cx={x(i)} cy={s.y(m.values[i]!)} r={4.5} fill={c} stroke="var(--surface)" strokeWidth={2} />)}
                          {[...named].map(i => <text key={i} x={x(i)} y={s.y(m.values[i]!) - 10} textAnchor="middle" className="num fill-ink text-[11px] font-medium">{compact(m.values[i]!)}</text>)}
                        </g>
                      );
                    })}
                  </g>
                  {p.goal != null ? <g><line x2={W} y1={s.y(p.goal)} y2={s.y(p.goal)} stroke="var(--muted)" strokeDasharray="4 4" /><text x={W + 8} y={s.y(p.goal) + 4} className="fill-ink text-[11px] font-medium">{compact(p.goal)}</text></g> : null}
                  {index != null && !picks ? <line x1={x(index)} x2={x(index)} y2={p.height} stroke="var(--muted)" /> : null}
                </>
              ) : null}
            </svg>
          </div>
        );
      })}
      <svg width={width} height={22} aria-hidden className="block overflow-visible">
        {W > 0 ? days.map((d, i) => {
          if ((n - 1 - i) % every) return null;
          const cx = x(i), side = cx < 20 ? 'start' : cx > W - 10 ? 'end' : 'middle';
          return <text key={d} x={side === 'start' ? 0 : side === 'end' ? W : cx} y={17} textAnchor={side} className="fill-muted text-[11px]">{fmtShort(d)}</text>;
        }) : null}
      </svg>
      {picks ? (
        <div className="absolute inset-y-0 left-0 flex" style={{ width: W }}>
          {days.map((d, i) => <button key={d} type="button" aria-pressed={picks.picked === i} aria-label={picks.label(i)} onClick={() => picks.onPick(i)} className="min-w-0 flex-1 rounded-md" />)}
        </div>
      ) : null}
    </div>
  );
}
