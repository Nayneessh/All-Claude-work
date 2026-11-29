import { useMemo, useState, type ReactNode } from 'react';
import { donutArcs, fmtCompact, nearestIndex, niceTicks, areaPath, linePath, pct } from './scale';
import { Legend, Tip, TipRow, useSize, useTip, type LegendItem } from './parts';

// ================================================================================================ Donut
export interface Slice { key: string; label: string; value: number; color: string }
/** Part-to-whole for ≤ 7 parts. The legend carries every name, count and share (colour is never the only channel); hovering either side links them. */
export function Donut({ data, centerLabel, active, onPick, ariaLabel }: { data: Slice[]; centerLabel: string; active?: string | null; onPick?: (key: string) => void; ariaLabel: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = data.reduce((s, d) => s + d.value, 0); const arcs = useMemo(() => donutArcs(data.map((d) => ({ key: d.key, value: d.value })), 100, 100, 94, 62, 2.5), [data]);
  const focus = hover ?? active ?? null; const f = data.find((d) => d.key === focus);
  return (
    <div className="donut">
      <svg viewBox="0 0 200 200" className="donut-svg" role="img" aria-label={`${ariaLabel}: ${data.filter((d) => d.value > 0).map((d) => `${d.label} ${d.value}`).join(', ') || 'no data'}`}>
        {total === 0 ? <circle cx="100" cy="100" r="78" fill="none" stroke="var(--line)" strokeWidth="32" /> : arcs.map((a) => {
          const d = data.find((x) => x.key === a.key)!; const dim = focus !== null && focus !== a.key; const lift = focus === a.key ? 4 : 0;
          return <path key={a.key} d={a.path} fill={d.color} opacity={dim ? 0.3 : 1} className={`dn-arc ${onPick ? 'click' : ''}`} style={{ transform: `translate(${Math.sin(a.mid) * lift}px, ${-Math.cos(a.mid) * lift}px)` }}
            onPointerEnter={() => setHover(a.key)} onPointerLeave={() => setHover(null)} onClick={() => onPick?.(a.key)}><title>{`${d.label}: ${d.value} (${pct(d.value, total)}%)`}</title></path>;
        })}
        <text x="100" y="98" textAnchor="middle" className="dn-big">{f ? f.value : total}</text>
        <text x="100" y="118" textAnchor="middle" className="dn-small">{f ? `${f.label.length > 16 ? f.label.slice(0, 15) + '…' : f.label} · ${pct(f.value, total)}%` : centerLabel}</text>
      </svg>
      <div className="dn-legend" role={onPick ? 'group' : 'list'} aria-label={`${ariaLabel} — legend`}>
        {data.map((d) => (
          <button type="button" role={onPick ? undefined : 'listitem'} key={d.key} className={`dn-row ${active === d.key ? 'on' : ''} ${d.value === 0 ? 'zero' : ''}`} aria-pressed={onPick ? active === d.key : undefined} disabled={!onPick}
            onPointerEnter={() => setHover(d.key)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(d.key)} onBlur={() => setHover(null)} onClick={() => onPick?.(d.key)}>
            <i className="lg-box" style={{ background: d.color }} aria-hidden="true" /><span className="trunc">{d.label}</span><b>{d.value}</b><em>{pct(d.value, total)}%</em>
          </button>
        ))}
      </div>
    </div>
  );
}

// ================================================================================================ Horizontal bars
export interface BarRow { key: string; label: string; value: number; sub?: ReactNode; color?: string; stack?: { key: string; label: string; value: number; color: string }[] }
/**
 * Ranked horizontal bars (one hue) or stacked bars (categorical). ≤ 22px thick, 4px rounded data end, square at the baseline,
 * 2px gaps between segments, the value at the tip. Rows are buttons: click or Enter picks the row.
 */
export function HBars({ rows, onPick, active, fmt = fmtCompact, max, color = 'var(--viz-1)', legend, labelWidth, emptyText }: {
  rows: BarRow[]; onPick?: (key: string) => void; active?: string | null; fmt?: (n: number) => string; max?: number; color?: string; legend?: LegendItem[]; labelWidth?: number; emptyText?: string;
}) {
  const { tip, show, hide, wrap } = useTip(); const [ref, w] = useSize<HTMLDivElement>(); const total = (r: BarRow) => (r.stack ? r.stack.reduce((s, x) => s + x.value, 0) : r.value);
  const m = max ?? Math.max(1, ...rows.map(total)); const sum = rows.reduce((s, r) => s + total(r), 0);
  if (!rows.length) return <div className="vc-empty small">{emptyText ?? 'Nothing recorded yet.'}</div>;
  return (
    <div className="hbars-wrap" ref={(el) => { wrap.current = el; (ref as { current: HTMLDivElement | null }).current = el; }} onPointerLeave={hide}>
      {legend && <Legend items={legend} />}
      <div className={`hbars ${w > 420 && rows.some((r) => r.sub) ? 'has-sub' : ''}`} role={onPick ? 'group' : 'list'} style={labelWidth ? ({ ['--hb-label' as string]: `${labelWidth}px` } as React.CSSProperties) : undefined}>
        {rows.map((r) => {
          const t = total(r); const wd = (t / m) * 100; const on = active === r.key; const dim = !!active && !on;
          const content = () => (<><div className="tip-title">{r.label}</div>{r.stack ? <>{r.stack.map((s) => <TipRow key={s.key} color={s.color} value={s.value} label={s.label} />)}<TipRow value={t} label="Total" /></> : <TipRow color={r.color ?? color} value={fmt(t)} label={`${pct(t, sum)}% of ${fmt(sum)}`} />}{r.sub && <div className="tip-sub">{r.sub}</div>}</>);
          const Tag = onPick ? 'button' : 'div';
          return (
            <Tag key={r.key} {...(onPick ? { type: 'button' as const, 'aria-pressed': on, onClick: () => onPick(r.key) } : {})} role={onPick ? undefined : 'listitem'} className={`hb-row ${onPick ? 'click' : ''} ${on ? 'on' : ''} ${dim ? 'dim' : ''}`}
              onPointerMove={(e) => show(e, content())} onPointerLeave={hide} onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); show({ clientX: b.left + b.width * 0.5, clientY: b.top + b.height / 2 }, content()); }} onBlur={hide}>
              <span className="hb-label trunc" title={r.label}>{r.label}</span>
              <span className="hb-track">
                <span className="hb-bar" style={{ width: `${Math.max(t > 0 ? 0.8 : 0, wd)}%`, background: r.stack ? undefined : r.color ?? color, minWidth: t > 0 ? 3 : 0 }}>
                  {r.stack?.map((s) => s.value > 0 && <i key={s.key} style={{ flex: s.value, background: s.color }} />)}
                </span>
                <span className="hb-val" style={{ left: `calc(${wd}% + 8px)` }}>{fmt(t)}{r.sub && w > 420 && <small>{r.sub}</small>}</span>
              </span>
            </Tag>
          );
        })}
      </div>
      <Tip tip={tip} wrapWidth={w} />
    </div>
  );
}

// ================================================================================================ Columns (grouped / single)
export interface ColSeries { key: string; label: string; color: string }
export interface ColCat { key: string; label: string; /** Full name for the tooltip and screen readers when the axis label is shortened or blank */ title?: string; values: Record<string, number>; sub?: string }
/** Vertical columns, one or several series per category (grouped, not dual-axis). Columns ≤ 24px, 4px rounded tops, square at the baseline. */
export function Columns({ cats, series, height = 220, onPick, active, ariaLabel }: { cats: ColCat[]; series: ColSeries[]; height?: number; onPick?: (key: string) => void; active?: string | null; ariaLabel: string }) {
  const { tip, show, hide, wrap } = useTip(); const [ref, w] = useSize<HTMLDivElement>(); const [focus, setFocus] = useState<string | null>(null);
  const m = { t: 16, r: 8, b: 42, l: 34 }; const iw = Math.max(80, w - m.l - m.r); const ih = height - m.t - m.b;
  const maxV = Math.max(0, ...cats.flatMap((c) => series.map((s) => c.values[s.key] ?? 0))); const ticks = niceTicks(maxV, 4); const top = ticks[ticks.length - 1] || 1;
  const band = iw / Math.max(1, cats.length); const bw = Math.max(4, Math.min(24, (band * 0.72) / series.length - 2)); const gw = series.length * (bw + 2) - 2;
  /** A label may borrow the space of blank neighbours (e.g. one label in three), so "7 Sep" is never cut to "7 S…". */
  const roomFor = (i: number) => { let n = 1; while (n < 3 && i + n < cats.length && cats[i + n].label === '') n++; return Math.max(3, Math.floor((band * n) / 6.4)); };
  const y = (v: number) => m.t + ih - (v / top) * ih;
  return (
    <div className="cols-wrap" ref={(el) => { wrap.current = el; (ref as { current: HTMLDivElement | null }).current = el; }}>
      {series.length > 1 && <Legend items={series.map((s) => ({ key: s.key, label: s.label, color: s.color }))} />}
      <svg width="100%" height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={ariaLabel} onPointerLeave={hide}>
        {ticks.map((t) => <g key={t}><line x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'ax-base' : 'ax-grid'} /><text x={m.l - 6} y={y(t) + 4} textAnchor="end" className="ax-tick">{fmtCompact(t)}</text></g>)}
        {cats.map((c, i) => {
          const cx = m.l + band * i + band / 2; const x0 = cx - gw / 2; const dim = !!active && active !== c.key; const maxChars = roomFor(i); const label = c.label.length > maxChars ? `${c.label.slice(0, maxChars - 1)}…` : c.label;
          const content = () => (<><div className="tip-title">{c.title ?? c.label}</div>{series.map((s) => <TipRow key={s.key} color={s.color} value={c.values[s.key] ?? 0} label={s.label} />)}{c.sub && <div className="tip-sub">{c.sub}</div>}</>);
          return (
            <g key={c.key} className={`col-g ${onPick ? 'click' : ''} ${focus === c.key ? 'hot' : ''}`} opacity={dim ? 0.4 : 1} tabIndex={0} role={onPick ? 'button' : 'img'} aria-label={`${c.title ?? c.label}: ${series.map((s) => `${s.label} ${c.values[s.key] ?? 0}`).join(', ')}`}
              onPointerMove={(e) => { setFocus(c.key); show(e, content()); }} onPointerLeave={() => { setFocus(null); hide(); }} onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); setFocus(c.key); show({ clientX: b.left + b.width / 2, clientY: b.top + 8 }, content()); }} onBlur={() => { setFocus(null); hide(); }}
              onClick={() => onPick?.(c.key)} onKeyDown={(e) => { if (onPick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick(c.key); } }}>
              <rect x={cx - band / 2} y={m.t} width={band} height={ih} fill="transparent" />
              {series.map((s, k) => { const v = c.values[s.key] ?? 0; const bh = Math.max(v > 0 ? 2 : 0, (v / top) * ih); const x = x0 + k * (bw + 2); const r = Math.min(4, bw / 2, bh);
                return v > 0 ? <g key={s.key}><path d={`M${x} ${m.t + ih}V${m.t + ih - bh + r}Q${x} ${m.t + ih - bh} ${x + r} ${m.t + ih - bh}H${x + bw - r}Q${x + bw} ${m.t + ih - bh} ${x + bw} ${m.t + ih - bh + r}V${m.t + ih}Z`} fill={s.color} />
                  {series.length === 1 && cats.length <= 10 && <text x={x + bw / 2} y={m.t + ih - bh - 5} textAnchor="middle" className="ax-val">{v}</text>}</g> : null; })}
              <text x={cx} y={height - m.b + 16} textAnchor="middle" className="ax-tick">{label}</text>
              {c.sub && <text x={cx} y={height - m.b + 29} textAnchor="middle" className="ax-sub">{c.sub}</text>}
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} wrapWidth={w} />
    </div>
  );
}

// ================================================================================================ Trend (multi-series line with crosshair)
export interface TrendSeries { key: string; label: string; color: string; values: number[] }
export interface TrendBucket { label: string; long: string }
/**
 * Line chart for change over time. A hairline crosshair snaps to the nearest bucket and one tooltip lists every visible series.
 * Legend entries toggle series; the keyboard can scrub with ← → and leave with Esc.
 */
export function Trend({ buckets, series, height = 250, area = true, ariaLabel, hidden, onToggle }: { buckets: TrendBucket[]; series: TrendSeries[]; height?: number; area?: boolean; ariaLabel: string; hidden: Set<string>; onToggle: (key: string) => void }) {
  const { tip, show, hide, wrap } = useTip(); const [ref, w] = useSize<HTMLDivElement>(); const [idx, setIdx] = useState<number | null>(null);
  const m = { t: 14, r: 18, b: 28, l: 34 }; const iw = Math.max(120, w - m.l - m.r); const ih = height - m.t - m.b; const n = buckets.length;
  const vis = series.filter((s) => !hidden.has(s.key)); const maxV = Math.max(0, ...vis.flatMap((s) => s.values)); const ticks = niceTicks(maxV, 4); const top = ticks[ticks.length - 1] || 1;
  const xs = buckets.map((_, i) => m.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw)); const y = (v: number) => m.t + ih - (v / top) * ih;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 78))));
  const legend: LegendItem[] = series.map((s) => ({ key: s.key, label: s.label, color: s.color, hidden: hidden.has(s.key), value: s.values.reduce((a, b) => a + b, 0) }));
  const readout = (i: number) => (<><div className="tip-title">{buckets[i].long}</div>{vis.map((s) => <TipRow key={s.key} color={s.color} value={s.values[i]} label={s.label} />)}</>);
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); const i = nearestIndex(xs, e.clientX - r.left); if (i >= 0) { setIdx(i); show({ clientX: r.left + xs[i], clientY: e.clientY }, readout(i)); } };
  const clear = () => { setIdx(null); hide(); };
  const key = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'Escape') return clear();
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault();
    const i = Math.min(n - 1, Math.max(0, (idx ?? n - 1) + (e.key === 'ArrowRight' ? 1 : -1))); const r = e.currentTarget.getBoundingClientRect(); setIdx(i); show({ clientX: r.left + xs[i], clientY: r.top + height / 3 }, readout(i));
  };
  return (
    <div className="trend-wrap" ref={(el) => { wrap.current = el; (ref as { current: HTMLDivElement | null }).current = el; }}>
      <Legend items={legend} onToggle={onToggle} line />
      <svg width="100%" height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={ariaLabel} tabIndex={0} onPointerMove={move} onPointerLeave={clear} onKeyDown={key} onBlur={clear} className="trend-svg">
        {ticks.map((t) => <g key={t}><line x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'ax-base' : 'ax-grid'} /><text x={m.l - 6} y={y(t) + 4} textAnchor="end" className="ax-tick">{fmtCompact(t)}</text></g>)}
        {buckets.map((b, i) => i === n - 1 || (i % every === 0 && n - 1 - i >= Math.ceil(every * 0.8)) ? <text key={i} x={xs[i]} y={height - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="ax-tick">{b.label}</text> : null)}
        {area && vis[0] && <path d={areaPath(vis[0].values.map((v, i): [number, number] => [xs[i], y(v)]), y(0))} fill={vis[0].color} opacity=".1" />}
        {vis.map((s) => <path key={s.key} d={linePath(s.values.map((v, i): [number, number] => [xs[i], y(v)]))} fill="none" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />)}
        {idx !== null && <line x1={xs[idx]} x2={xs[idx]} y1={m.t} y2={m.t + ih} className="ax-cross" />}
        {vis.map((s) => { const i = idx ?? n - 1; return <circle key={s.key} cx={xs[i]} cy={y(s.values[i])} r="4.2" fill={s.color} stroke="var(--surface)" strokeWidth="2" />; })}
      </svg>
      <Tip tip={tip} wrapWidth={w} />
    </div>
  );
}
