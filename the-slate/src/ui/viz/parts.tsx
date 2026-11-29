import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import type { Compare, Insight } from '../../domain/dash';
import { linePath } from './scale';

/** Width of an element, kept in sync with its layout (charts redraw crisply instead of stretching). */
export function useSize<T extends HTMLElement>(initial = 300): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null); const [w, setW] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return; setW(Math.round(el.getBoundingClientRect().width) || initial);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || initial)); ro.observe(el); return () => ro.disconnect();
  }, [initial]);
  return [ref, w];
}

// ------------------------------------------------------------------------------------------------ tooltip
export interface TipState { x: number; y: number; content: ReactNode }
/** One tooltip per chart. Content is React nodes, so names from the database are always escaped. */
export function useTip(): { tip: TipState | null; show: (e: { clientX: number; clientY: number }, content: ReactNode) => void; hide: () => void; wrap: React.RefObject<HTMLDivElement | null> } {
  const wrap = useRef<HTMLDivElement | null>(null); const [tip, setTip] = useState<TipState | null>(null);
  const show = useCallback((e: { clientX: number; clientY: number }, content: ReactNode) => { const r = wrap.current?.getBoundingClientRect(); if (r) setTip({ x: e.clientX - r.left, y: e.clientY - r.top, content }); }, []);
  const hide = useCallback(() => setTip(null), []);
  return { tip, show, hide, wrap };
}
export function Tip({ tip, wrapWidth }: { tip: TipState | null; wrapWidth?: number }) {
  if (!tip) return null; const flip = wrapWidth ? tip.x > wrapWidth * 0.58 : false;
  return <div className="viz-tip" role="status" style={{ left: tip.x, top: tip.y, transform: `translate(${flip ? 'calc(-100% - 14px)' : '14px'}, -50%)` }}>{tip.content}</div>;
}
/** A tooltip row: value leads, name follows; a short line-key (never a box) carries the colour. */
export const TipRow = ({ color, label, value, sub }: { color?: string; label: ReactNode; value: ReactNode; sub?: ReactNode }) => (
  <div className="tip-row">{color && <i className="tip-key" style={{ background: color }} aria-hidden="true" />}<b>{value}</b><span>{label}</span>{sub && <em>{sub}</em>}</div>
);

// ------------------------------------------------------------------------------------------------ delta, sparkline, stat tile
const ARROW = { up: '▲', down: '▼', flat: '▬' } as const;
/** Change vs the previous period. Colour = direction × whether up is good; the arrow and the words carry it without colour. */
export function Delta({ c, upIsGood = true, neutral, vs, unit = '' }: { c: Compare; upIsGood?: boolean; neutral?: boolean; vs: string; unit?: string }) {
  const d = c.delta === 0 ? 'flat' : c.delta > 0 ? 'up' : 'down'; const good = d === 'flat' || neutral ? null : (d === 'up') === upIsGood;
  const text = d === 'flat' ? 'No change' : c.pct === null ? 'New' : `${Math.abs(c.pct)}%`;
  return <span className={`delta ${good === null ? 'flat' : good ? 'good' : 'bad'}`} title={`${c.cur}${unit} now vs ${c.prev}${unit} in the ${vs} before`} aria-label={`${d === 'flat' ? 'unchanged' : d} ${text}, ${c.cur} now vs ${c.prev} before`}>
    <span aria-hidden="true">{ARROW[d]}</span> {text}</span>;
}
/** Tiny trend line: earlier periods in muted ink, the current period in the accent, end dot ringed in the surface colour. */
export function Spark({ values, split, w = 96, h = 28, color = 'var(--viz-1)' }: { values: number[]; split?: number; w?: number; h?: number; color?: string }) {
  if (values.length < 2) return <svg width={w} height={h} aria-hidden="true" />;
  const max = Math.max(1, ...values); const pad = 4; const pts = values.map((v, i): [number, number] => [pad + (i / (values.length - 1)) * (w - pad * 2), h - pad - (v / max) * (h - pad * 2)]);
  const s = split === undefined ? 0 : Math.min(Math.max(split, 1), values.length - 1); const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="spark-svg" role="img" aria-label={`Trend, latest ${values[values.length - 1]}`}>
      {s > 0 && <path d={linePath(pts.slice(0, s + 1))} fill="none" stroke="var(--text-3)" strokeOpacity=".55" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      <path d={linePath(pts.slice(s))} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="3.2" fill={color} stroke="var(--surface)" strokeWidth="2" />
    </svg>
  );
}
export interface TileProps { label: string; value: ReactNode; delta?: ReactNode; spark?: number[]; split?: number; sub?: ReactNode; onClick?: () => void; active?: boolean; tone?: 'gold' | 'green' | 'red' | 'blue' | 'amber' }
/** Headline figure + change vs the previous period + 12-ish-point trend. */
export function StatTile({ label, value, delta, spark, split, sub, onClick, active, tone }: TileProps) {
  const inner = (<>
    <div className="st-top"><span className="st-label">{label}</span>{delta}</div>
    <div className="st-main"><span className="st-value">{value}</span>{spark && spark.length > 1 && <Spark values={spark} split={split} />}</div>
    {sub && <div className="st-sub">{sub}</div>}
  </>);
  const cls = `stat-tile ${tone ? `t-${tone}` : ''} ${active ? 'on' : ''}`;
  return onClick ? <button type="button" className={cls} onClick={onClick} aria-pressed={active}>{inner}</button> : <div className={cls}>{inner}</div>;
}

// ------------------------------------------------------------------------------------------------ chart card with table view
export interface TableView { head: string[]; rows: (string | number | null)[][] }
/** Frame for one chart: title, optional controls, "view as table" (every value reachable without hovering) and a calm empty state. */
export function ChartCard({ title, sub, actions, children, table, empty, emptyText, wide, loading }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; table?: TableView; empty?: boolean; emptyText?: string; wide?: boolean; loading?: boolean }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`viz-card card pad ${wide ? 'wide' : ''} ${loading ? 'is-loading' : ''}`} aria-label={typeof title === 'string' ? title : undefined}>
      <header className="vc-head">
        <div className="vc-titles"><h3>{title}</h3>{sub && <div className="vc-sub">{sub}</div>}</div>
        <div className="vc-actions">{actions}{table && !empty && <button type="button" className="btn sm ghost" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>{asTable ? 'Chart' : 'Table'}</button>}</div>
      </header>
      {empty ? <div className="vc-empty">{emptyText ?? 'Nothing to show yet.'}</div>
        : asTable && table ? <div className="scroll-x"><table className="t"><thead><tr>{table.head.map((h, i) => <th key={h + i} className={i ? 'num' : ''}>{h}</th>)}</tr></thead><tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c ?? '—'}</td>)}</tr>)}</tbody></table></div>
        : children}
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ legend
export interface LegendItem { key: string; label: string; color: string; value?: ReactNode; hidden?: boolean }
export function Legend({ items, onToggle, line }: { items: LegendItem[]; onToggle?: (key: string) => void; line?: boolean }) {
  return (
    <div className="viz-legend" role="group" aria-label="Legend">
      {items.map((i) => {
        const key = <i className={line ? 'lg-line' : 'lg-box'} style={{ background: i.color }} aria-hidden="true" />;
        return onToggle
          ? <button type="button" key={i.key} className={`lg ${i.hidden ? 'off' : ''}`} aria-pressed={!i.hidden} onClick={() => onToggle(i.key)}>{key}<span>{i.label}</span>{i.value !== undefined && <b>{i.value}</b>}</button>
          : <span key={i.key} className="lg">{key}<span>{i.label}</span>{i.value !== undefined && <b>{i.value}</b>}</span>;
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ insights
const TONE: Record<Insight['tone'], { tag: string; icon: string }> = { bad: { tag: 'Needs action', icon: '⚠' }, warn: { tag: 'Watch', icon: '◐' }, good: { tag: 'Going well', icon: '✓' }, info: { tag: 'Good to know', icon: 'ⓘ' } };
export function InsightCards({ items, onOpen, empty }: { items: Insight[]; onOpen: (i: Insight) => void; empty?: string }) {
  if (!items.length) return <div className="banner good">{empty ?? 'Nothing stands out right now — no stalled work, no sharp changes.'}</div>;
  return (
    <div className="insights" role="list">
      {items.map((i) => {
        const t = TONE[i.tone]; const actionable = !!(i.filter || i.href);
        const body = (<><div className="in-tag"><span aria-hidden="true">{t.icon}</span> {t.tag}</div><div className="in-title">{i.title}</div><div className="in-detail">{i.detail}</div>{actionable && <div className="in-go">{i.href ? 'Open list →' : 'Focus the charts on this →'}</div>}</>);
        return <div role="listitem" key={i.id} className="insight-wrap">{actionable ? <button type="button" className={`insight ${i.tone}`} onClick={() => onOpen(i)}>{body}</button> : <div className={`insight ${i.tone}`}>{body}</div>}</div>;
      })}
    </div>
  );
}

/** Pointer helper: hover on mouse, tap on touch — never both firing a click twice. */
export const hoverProps = (show: (e: { clientX: number; clientY: number }, c: ReactNode) => void, hide: () => void, content: () => ReactNode) => ({
  onPointerMove: (e: RPointerEvent) => show(e, content()), onPointerLeave: hide,
  onFocus: (e: React.FocusEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); show({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, content()); }, onBlur: hide,
});
export const useEscape = (fn: () => void) => { useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') fn(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [fn]); };
