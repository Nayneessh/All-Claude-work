import type { ReactNode } from 'react';
import { bucketsFor, compareWindows, countByBucket, hasFilter, RANGES, type Compare, type DashFilter, type RangeKey } from '../../domain/dash';
import { addDays, fmtDateShort, type DateStr } from '../../lib/time';
import { Seg } from '../../ui/kit';
import { TipBody, TipRow } from '../../ui/viz';

/** Entity → colour, fixed across every chart and both tabs (colour follows the thing, never its rank). */
export const ENTITY = { opened: 'var(--viz-1)', candidates: 'var(--viz-2)', joined: 'var(--viz-3)', offered: 'var(--viz-4)', rejected: 'var(--viz-5)', selected: 'var(--viz-6)' } as const;

/** Headline number for a stat tile: this window vs the previous one, plus a two-window trend line (previous muted, current in the accent). */
export function metric(list: DateStr[], today: DateStr, days: number) {
  const cmp = compareWindows(list, today, days); const sb = bucketsFor(today, days * 2);
  return { cmp, spark: countByBucket(list, sb), split: Math.floor(sb.length / 2), labels: sb.map((b) => b.long) };
}
/** "30 Oct – 29 Nov" for this period and the one before it (the same two windows every ▲/▼ compares). */
export function periodDates(today: DateStr, days: number): { cur: string; prev: string } {
  const range = (from: DateStr, to: DateStr) => (days === 1 ? fmtDateShort(to) : `${fmtDateShort(from)} – ${fmtDateShort(to)}`);
  return { cur: range(addDays(today, -(days - 1)), today), prev: range(addDays(today, -(2 * days - 1)), addDays(today, -days)) };
}
/** Hover content for a ▲/▼ tile: what it counts, the exact dates compared, both values and the change. */
export function PeriodTip({ title, def, cmp, today, days, unit = '', rows, foot }: { title: string; def: string; cmp: Compare; today: DateStr; days: number; unit?: string; rows?: ReactNode; foot?: ReactNode }) {
  const d = periodDates(today, days); const ch = cmp.delta === 0 ? 'No change' : `${cmp.delta > 0 ? '+' : ''}${cmp.delta}${unit}${cmp.pct === null ? '' : ` (${cmp.pct > 0 ? '+' : ''}${cmp.pct}%)`}`;
  return (
    <TipBody title={title} def={def} foot={foot}>
      <TipRow value={`${cmp.cur}${unit}`} label={`this period · ${d.cur}`} /><TipRow value={`${cmp.prev}${unit}`} label={`previous period · ${d.prev}`} /><TipRow value={ch} label="change" />{rows}
    </TipBody>
  );
}

export const FILTER_NAMES: Record<keyof DashFilter, string> = { state: 'Status', urgency: 'Priority', location: 'Location', company: 'Company', level: 'Level', status: 'Candidate status', source: 'Source' };
/** The single row above the charts: period, sample preview, and the chips for whatever the charts are currently focused on. */
export function DashBar({ range, onRange, sample, onSample, filter, labelFor, onClear, onRemove, extra }: {
  range: RangeKey; onRange: (r: RangeKey) => void; sample: boolean; onSample: (on: boolean) => void; filter: DashFilter; labelFor: (k: keyof DashFilter, v: string) => string; onClear: () => void; onRemove: (k: keyof DashFilter) => void; extra?: ReactNode;
}) {
  const active = (Object.keys(filter) as (keyof DashFilter)[]).filter((k) => filter[k]);
  return (
    <div className="dash-bar" role="toolbar" aria-label="Dashboard controls">
      <span className="lbl">Period</span>
      <Seg value={range} onChange={onRange} options={RANGES.map((r) => ({ value: r.key, label: r.label }))} />
      {active.length > 0 && <div className="fchips" aria-label="Charts are focused on">
        {active.map((k) => <span className="fchip" key={k}>{FILTER_NAMES[k]}: {labelFor(k, String(filter[k]))}<button type="button" aria-label={`Remove ${FILTER_NAMES[k]} focus`} onClick={() => onRemove(k)}>×</button></span>)}
        {active.length > 1 && <button type="button" className="btn sm ghost" onClick={onClear}>Clear all</button>}
      </div>}
      <div className="right row">
        {extra}
        <label className="switch" title="Draws the charts from made-up example records so you can see how they look. Nothing is saved."><input type="checkbox" checked={sample} onChange={(e) => onSample(e.target.checked)} /> Preview with sample data</label>
      </div>
    </div>
  );
}
export const toggleDim = (f: DashFilter, k: keyof DashFilter, v: string): DashFilter => (f[k] === v ? { ...f, [k]: undefined } : { ...f, [k]: v });
export const clean = (f: DashFilter): DashFilter => Object.fromEntries(Object.entries(f).filter(([, v]) => v)) as DashFilter;
export { hasFilter };

export function SampleBanner({ onExit }: { onExit: () => void }) {
  return <div className="sample-banner" role="note"><b>SAMPLE</b><span>These charts show made-up example records so you can see how the dashboard will look. They are not your data and nothing is saved.</span><button type="button" className="btn sm" onClick={onExit}>Back to my data</button></div>;
}
export function EmptyHint({ onSample }: { onSample: () => void }) {
  return <div className="sample-banner" role="note" style={{ borderStyle: 'solid' }}><span><b style={{ background: 'var(--green-2)' }}>EMPTY</b> &nbsp;You haven't added any mandates or candidates yet, so there is nothing to draw. Charts fill in as you add records.</span><button type="button" className="btn sm primary" onClick={onSample}>Preview with sample data</button></div>;
}
export const GroupTitle = ({ title, sub }: { title: string; sub?: string }) => <div className="dash-group"><h2>{title}</h2>{sub && <span>{sub}</span>}</div>;
