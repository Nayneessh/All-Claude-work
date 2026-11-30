import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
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
// One tooltip layer for the whole app, drawn above everything at the pointer. Anything can show it on hover or keyboard focus (never needs a click).
// Content is React nodes, so names that come from the database are always escaped.
export interface TipState { x: number; y: number; content: ReactNode }
interface TipEntry extends TipState { owner: EventTarget | null }
let current: TipEntry | null = null; const subs = new Set<() => void>();
const publish = (v: TipEntry | null) => { current = v; subs.forEach((f) => f()); };
export type TipPoint = { clientX: number; clientY: number; target?: EventTarget | null };
export const showTip = (e: TipPoint, content: ReactNode): void => publish({ x: e.clientX, y: e.clientY, content, owner: e.target ?? null });
export const hideTip = (): void => { if (current) publish(null); };
/** Mount once (in the shell). Flips to stay on screen, hides on scroll/Escape, and if the element that asked for it disappears. */
export function TipLayer() {
  const t = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => current, () => null); const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el || !t) return; const r = el.getBoundingClientRect(); const pad = 8;
    let left = t.x + 16; if (left + r.width > window.innerWidth - pad) left = Math.max(pad, t.x - r.width - 16);
    const top = Math.min(Math.max(pad, t.y - r.height / 2), Math.max(pad, window.innerHeight - r.height - pad)); el.style.left = `${left}px`; el.style.top = `${top}px`;
  });
  useEffect(() => {
    const off = () => hideTip(); const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') hideTip(); };
    window.addEventListener('scroll', off, true); window.addEventListener('blur', off); window.addEventListener('keydown', esc);
    const iv = window.setInterval(() => { const o = current?.owner as Node | null | undefined; if (o && 'isConnected' in o && !o.isConnected) hideTip(); }, 250);
    return () => { window.removeEventListener('scroll', off, true); window.removeEventListener('blur', off); window.removeEventListener('keydown', esc); window.clearInterval(iv); };
  }, []);
  if (!t) return null;
  return createPortal(<div ref={ref} className="viz-tip" role="tooltip">{t.content}</div>, document.body);
}
/** Kept for the charts' existing calls: show/hide now go to the global layer. */
export function useTip(): { tip: TipState | null; show: (e: TipPoint, content: ReactNode) => void; hide: () => void; wrap: React.RefObject<HTMLDivElement | null> } {
  const wrap = useRef<HTMLDivElement | null>(null); return { tip: null, show: showTip, hide: hideTip, wrap };
}
export function Tip(_: { tip: TipState | null; wrapWidth?: number }) { return null; }
/** Hover/focus props that make any element show `content()` — spread onto a div, row, tile or button. */
export const tipProps = (content: () => ReactNode) => ({
  onPointerMove: (e: RPointerEvent) => showTip(e, content()), onPointerLeave: hideTip,
  onFocus: (e: React.FocusEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); showTip({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, target: e.currentTarget }, content()); }, onBlur: hideTip,
});
/** A tooltip row: value leads, name follows; a short line-key (never a box) carries the colour. `hot` marks the part the pointer is on. */
export const TipRow = ({ color, label, value, sub, hot }: { color?: string; label: ReactNode; value: ReactNode; sub?: ReactNode; hot?: boolean }) => (
  <div className={`tip-row ${hot ? 'hot' : ''}`}>{color && <i className="tip-key" style={{ background: color }} aria-hidden="true" />}<b>{value}</b><span>{label}</span>{sub && <em>{sub}</em>}</div>
);
/** A label-left, value-right line for lists whose labels are long (e.g. mandate names). */
export const TipLine = ({ label, value }: { label: ReactNode; value: ReactNode }) => <div className="tip-line"><span>{label}</span><b>{value}</b></div>;
/** One line of a names list in a tooltip: just the name (a role title, a task, a candidate), plus an optional muted note (e.g. the company). */
export interface TipItem { text: string; sub?: string }
/** The names behind a bar, slice or tile — "just the titles", capped so a tooltip never becomes a page. */
export const TIP_LIST_MAX = 10;
export const TipList = ({ items, heading, max = TIP_LIST_MAX }: { items?: TipItem[]; heading?: ReactNode; max?: number }) => {
  if (!items || items.length === 0) return null;
  const shown = items.slice(0, max);
  return (
    <div className="tip-list" aria-label={typeof heading === 'string' ? heading : undefined}>
      {heading && <div className="tip-list-h">{heading}</div>}
      <ul>{shown.map((i, n) => <li key={`${i.text}-${n}`}><span>{i.text}</span>{i.sub && <em>{i.sub}</em>}</li>)}</ul>
      {items.length > shown.length && <div className="tip-more">and {items.length - shown.length} more</div>}
    </div>
  );
};
/** Heading + optional definition line + rows: the standard shape of a tooltip. */
export const TipBody = ({ title, def, children, foot }: { title: ReactNode; def?: ReactNode; children?: ReactNode; foot?: ReactNode }) => (
  <><div className="tip-title">{title}</div>{def && <div className="tip-def">{def}</div>}{children}{foot && <div className="tip-sub">{foot}</div>}</>
);

// ------------------------------------------------------------------------------------------------ delta, sparkline, stat tile
const ARROW = { up: '▲', down: '▼', flat: '▬' } as const;
/** Change vs the previous period. Colour = direction × whether up is good; the arrow and the words carry it without colour. */
export function Delta({ c, upIsGood = true, neutral, vs, unit = '' }: { c: Compare; upIsGood?: boolean; neutral?: boolean; vs: string; unit?: string }) {
  if (c.pct === null || (c.cur === 0 && c.prev === 0)) return null; // nothing to compare (no earlier value, or nothing at all): a "New" or "No change" pill adds nothing — the tile's own text gives the earlier value
  const d = c.delta === 0 ? 'flat' : c.delta > 0 ? 'up' : 'down'; const good = d === 'flat' || neutral ? null : (d === 'up') === upIsGood;
  const text = d === 'flat' ? 'No change' : `${Math.abs(c.pct)}%`;
  return <span className={`delta ${good === null ? 'flat' : good ? 'good' : 'bad'}`} aria-label={`${d === 'flat' ? 'unchanged' : d} ${text}, ${c.cur}${unit} now vs ${c.prev}${unit} in the ${vs} before`}>
    <span aria-hidden="true">{ARROW[d]}</span> {text}</span>;
}
/** Tiny trend line: earlier periods in muted ink, the current period in the accent. Hover shows the value of the nearest period. */
export function Spark({ values, split, labels, unit = '', w = 96, h = 28, color = 'var(--viz-1)' }: { values: number[]; split?: number; labels?: string[]; unit?: string; w?: number; h?: number; color?: string }) {
  const [hot, setHot] = useState<number | null>(null);
  if (values.length < 2) return <svg width={w} height={h} aria-hidden="true" />;
  const max = Math.max(1, ...values); const pad = 4; const pts = values.map((v, i): [number, number] => [pad + (i / (values.length - 1)) * (w - pad * 2), h - pad - (v / max) * (h - pad * 2)]);
  const s = split === undefined ? 0 : Math.min(Math.max(split, 1), values.length - 1); const last = pts[pts.length - 1]; const at = hot ?? values.length - 1;
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); const i = Math.min(values.length - 1, Math.max(0, Math.round(((e.clientX - r.left - pad) / (w - pad * 2)) * (values.length - 1)))); setHot(i);
    showTip(e, <TipBody title={labels?.[i] ?? `Point ${i + 1}`}><TipRow value={values[i]} label={unit || 'in this period'} sub={split !== undefined ? (i >= s ? 'this period' : 'before') : undefined} /></TipBody>);
  };
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="spark-svg" role="img" aria-label={`Trend, latest ${values[values.length - 1]}`} onPointerMove={move} onPointerLeave={() => { setHot(null); hideTip(); }}>
      {s > 0 && <path d={linePath(pts.slice(0, s + 1))} fill="none" stroke="var(--text-3)" strokeOpacity=".55" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      <path d={linePath(pts.slice(s))} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={hot === null ? last[0] : pts[at][0]} cy={hot === null ? last[1] : pts[at][1]} r={hot === null ? 3.2 : 4} fill={color} stroke="var(--surface)" strokeWidth="2" />
      <rect x="0" y="0" width={w} height={h} fill="transparent" />
    </svg>
  );
}
export interface TileProps { label: string; value: ReactNode; delta?: ReactNode; spark?: number[]; split?: number; sparkLabels?: string[]; sub?: ReactNode; onClick?: () => void; active?: boolean; tone?: 'gold' | 'green' | 'red' | 'blue' | 'amber'; /** what the number is made of — shown on hover */ tip?: ReactNode }
/** Headline figure + change vs the previous period + 12-ish-point trend. */
export function StatTile({ label, value, delta, spark, split, sparkLabels, sub, onClick, active, tone, tip }: TileProps) {
  const inner = (<>
    <div className="st-top"><span className="st-label">{label}</span>{delta}</div>
    <div className="st-main"><span className="st-value">{value}</span>{spark && spark.length > 1 && <Spark values={spark} split={split} labels={sparkLabels} />}</div>
    {sub && <div className="st-sub">{sub}</div>}
  </>);
  const cls = `stat-tile ${tone ? `t-${tone}` : ''} ${active ? 'on' : ''}`; const hover = tip ? tipProps(() => tip) : {};
  return onClick ? <button type="button" className={cls} onClick={onClick} aria-pressed={active} {...hover}>{inner}</button> : <div className={cls} tabIndex={tip ? 0 : undefined} {...hover}>{inner}</div>;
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
export interface LegendItem { key: string; label: string; color: string; value?: ReactNode; hidden?: boolean; tip?: ReactNode }
export function Legend({ items, onToggle, line }: { items: LegendItem[]; onToggle?: (key: string) => void; line?: boolean }) {
  return (
    <div className="viz-legend" role="group" aria-label="Legend">
      {items.map((i) => {
        const key = <i className={line ? 'lg-line' : 'lg-box'} style={{ background: i.color }} aria-hidden="true" />;
        return onToggle
          ? <button type="button" key={i.key} className={`lg ${i.hidden ? 'off' : ''}`} aria-pressed={!i.hidden} onClick={() => onToggle(i.key)} {...(i.tip ? tipProps(() => i.tip) : {})}>{key}<span>{i.label}</span>{i.value !== undefined && <b>{i.value}</b>}</button>
          : <span key={i.key} className="lg" {...(i.tip ? tipProps(() => i.tip) : {})}>{key}<span>{i.label}</span>{i.value !== undefined && <b>{i.value}</b>}</span>;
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
        const hover = tipProps(() => <TipBody title={i.title} def="The numbers behind this finding">{(i.evidence ?? []).map((x) => <TipLine key={x.label} label={x.label} value={x.value} />)}{!i.evidence?.length && <div className="tip-sub">{i.detail}</div>}</TipBody>);
        return <div role="listitem" key={i.id} className="insight-wrap">{actionable ? <button type="button" className={`insight ${i.tone}`} onClick={() => onOpen(i)} {...hover}>{body}</button> : <div className={`insight ${i.tone}`} tabIndex={0} {...hover}>{body}</div>}</div>;
      })}
    </div>
  );
}

export const useEscape = (fn: () => void) => { useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') fn(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [fn]); };
