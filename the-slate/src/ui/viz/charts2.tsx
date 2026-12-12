import { useMemo, type ReactNode } from 'react';
import type { FunnelLeak, HeatWeek } from '../../domain/dash';
import type { FunnelStep } from '../../domain/analytics';
import { fmtDateShort } from '../../lib/time';
import { mix, pct, readableFill, squarify } from './scale';
import { Tip, TipList, TipRow, tipProps, useSize, useTip, type TipItem } from './parts';
import { useTheme } from '../../lib/theme';

// ================================================================================================ Treemap
export interface TreeItem { key: string; label: string; value: number; /** 0..1 position on the colour ramp */ intensity: number; detail?: ReactNode; badge?: string; /** names behind this tile (role titles, people) — listed on hover */ items?: TipItem[] }
const RAMP_LO = '#1B3563'; const RAMP_HI = '#D4AF37'; const RAMP_LO_DAY = '#CFE3C4'; const RAMP_HI_DAY = '#B98A12'; // night: dark blue → gold; day: soft green → deep gold
/** Area = how much (e.g. open mandates); colour = how old / how heavy (one-hue ramp, dark → gold). Tiles are buttons: click focuses the dashboard on that place. */
export function Treemap({ items, onPick, active, height = 270, valueLabel, rampLabels, rampTip, ariaLabel, itemsLabel = 'Names' }: { items: TreeItem[]; onPick?: (key: string) => void; active?: string | null; height?: number; valueLabel: string; rampLabels: [string, string]; rampTip?: ReactNode; ariaLabel: string; itemsLabel?: string }) {
  const [ref, w] = useSize<HTMLDivElement>(); const { tip, show, hide, wrap } = useTip(); const [theme] = useTheme(); const RAMP_LO_ = theme === 'light' ? RAMP_LO_DAY : RAMP_LO; const RAMP_HI_ = theme === 'light' ? RAMP_HI_DAY : RAMP_HI;
  const rects = useMemo(() => squarify(items.map((i) => ({ key: i.key, value: i.value })), Math.max(120, w), height), [items, w, height]);
  const by = new Map(items.map((i) => [i.key, i])); const total = items.reduce((s, i) => s + i.value, 0); const Tile = onPick ? 'button' : 'div';
  return (
    <div ref={(el) => { wrap.current = el; (ref as { current: HTMLDivElement | null }).current = el; }} className="tm-wrap">
      <div className="treemap" style={{ height }} role={onPick ? 'group' : 'list'} aria-label={ariaLabel} onPointerLeave={hide}>
        {rects.map((r) => {
          const it = by.get(r.key)!; const { fill, ink } = readableFill(mix(RAMP_LO_, RAMP_HI_, 0.12 + it.intensity * 0.88)); const dim = !!active && active !== it.key;
          const content = () => (<><div className="tip-title">{it.label}</div><TipRow value={it.value} label={valueLabel} sub={`${pct(it.value, total)}%`} />{it.detail}<TipList heading={it.items?.length ? `${itemsLabel} (${it.items.length})` : undefined} items={it.items} /></>);
          const big = r.w >= 74 && r.h >= 44;
          return (
            <Tile key={it.key} {...(onPick ? { type: 'button' as const, 'aria-pressed': active === it.key } : { tabIndex: 0 })} role={onPick ? undefined : 'listitem'} className={`tm-tile ${active === it.key ? 'on' : ''}`}
              style={{ left: r.x + 1, top: r.y + 1, width: Math.max(0, r.w - 2), height: Math.max(0, r.h - 2), background: fill, color: ink, opacity: dim ? 0.45 : 1 }}
              onClick={() => onPick?.(it.key)} onPointerMove={(e) => show(e, content())} onPointerLeave={hide}
              onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); show({ clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }, content()); }} onBlur={hide}>
              {big ? <><span className="tm-name trunc">{it.label}</span><span className="tm-num">{it.value}</span>{it.badge && r.h >= 66 && <span className="tm-badge">{it.badge}</span>}</> : <span className="sr-only">{it.label} {it.value}</span>}
            </Tile>
          );
        })}
      </div>
      <div className="tm-ramp" tabIndex={rampTip ? 0 : undefined} {...(rampTip ? tipProps(() => rampTip) : {})}><span>{rampLabels[0]}</span><i style={{ background: `linear-gradient(90deg, ${mix(RAMP_LO_, RAMP_HI_, 0.12)}, ${RAMP_HI_})` }} /><span>{rampLabels[1]}</span></div>
      <Tip tip={tip} wrapWidth={w} />
    </div>
  );
}

// ================================================================================================ Calendar heatmap
const LEVELS_NIGHT = ['#0E2C1B', '#1B5A45', '#1F8A5F', '#2FB57D', '#6EE0A8'];
const LEVELS_DAY = ['#EDE8D2', '#C4DEB6', '#8CC79A', '#4FA874', '#1F7A48'];
/** Activity by day, weeks as columns (Monday first). Level 0 is the surface tone; five steps of one green ramp. */
export function Heat({ weeks, ariaLabel, unit = 'actions', itemsAt, itemsLabel = 'Names' }: { weeks: HeatWeek[]; ariaLabel: string; unit?: string; /** names behind a day (e.g. the tasks completed that day) */ itemsAt?: (day: string) => TipItem[] | undefined; itemsLabel?: string }) {
  const [ref, w] = useSize<HTMLDivElement>(); const { tip, show, hide, wrap } = useTip(); const [theme] = useTheme(); const LEVELS = theme === 'light' ? LEVELS_DAY : LEVELS_NIGHT;
  const max = Math.max(1, ...weeks.flatMap((x) => x.cells.map((c) => c.n))); const level = (n: number) => (n <= 0 ? 0 : Math.min(4, 1 + Math.floor(((n - 1) / max) * 4)));
  const tipOf = (c: { day: string; n: number }) => { const it = itemsAt?.(c.day); return <><div className="tip-title">{fmtDateShort(c.day)}</div><TipRow value={c.n} label={unit} /><TipList heading={it?.length ? `${itemsLabel} (${it.length})` : undefined} items={it} /></>; };
  const left = 28; const gap = 3; const cell = Math.max(8, Math.min(26, Math.floor((w - left) / weeks.length) - gap)); const total = weeks.reduce((s, x) => s + x.cells.reduce((a, c) => a + c.n, 0), 0);
  return (
    <div ref={(el) => { wrap.current = el; (ref as { current: HTMLDivElement | null }).current = el; }} className="heat-wrap">
      <svg width="100%" height={7 * (cell + gap) + 22} role="img" aria-label={`${ariaLabel}: ${total} ${unit} in ${weeks.length} weeks`} onPointerLeave={hide}>
        {weeks.map((wk, i) => i === 0 || wk.start.slice(5, 7) !== weeks[i - 1].start.slice(5, 7) ? <text key={wk.start} x={left + i * (cell + gap)} y={10} className="ax-tick">{fmtDateShort(wk.start).split(' ')[1]}</text> : null)}
        {['Mon', '', 'Wed', '', 'Fri', '', ''].map((d, i) => d && <text key={i} x={0} y={22 + i * (cell + gap) + cell - 2} className="ax-tick">{d}</text>)}
        {weeks.map((wk, i) => wk.cells.map((c, j) => c.future ? null : (
          <rect key={c.day} x={left + i * (cell + gap)} y={16 + j * (cell + gap)} width={cell} height={cell} rx="3" fill={LEVELS[level(c.n)]} className="heat-cell" tabIndex={c.n > 0 ? 0 : -1}
            role="img" aria-label={`${fmtDateShort(c.day)}: ${c.n} ${unit}`} onPointerMove={(e) => show(e, tipOf(c))} onPointerLeave={hide}
            onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); show({ clientX: b.left + b.width / 2, clientY: b.top }, tipOf(c)); }} onBlur={hide} />
        )))}
      </svg>
      <div className="heat-legend" aria-hidden="true"><span>Less</span>{LEVELS.map((c) => <i key={c} style={{ background: c }} />)}<span>More</span></div>
      <Tip tip={tip} wrapWidth={w} />
    </div>
  );
}

// ================================================================================================ Funnel
/** Stage-to-stage funnel. Bars are proportional to the first stage; the chip is the step conversion; the largest relative drop is flagged. */
export function Funnel({ steps, leak, onPick, ariaLabel }: { steps: FunnelStep[]; leak: FunnelLeak | null; onPick?: (key: string) => void; ariaLabel: string }) {
  const { tip, show, hide, wrap } = useTip(); const [ref, w] = useSize<HTMLDivElement>(); const max = Math.max(1, ...steps.map((s) => s.reached));
  if (!steps.length) return null;
  return (
    <div className="funnel2" ref={(el) => { wrap.current = el; (ref as { current: HTMLDivElement | null }).current = el; }} role={onPick ? 'group' : 'list'} aria-label={ariaLabel} onPointerLeave={hide}>
      {steps.map((s, i) => {
        const isLeak = leak?.to.stage_key === s.stage_key; const wd = (s.reached / max) * 100;
        const content = () => (<><div className="tip-title">{s.label}</div><TipRow value={s.reached} label="ever reached" sub={`${s.pctOfFirst}% of the first stage`} /><TipRow value={s.current_count} label="there now" />{s.pctOfPrev !== null && <TipRow value={`${s.pctOfPrev}%`} label="moved on from the previous stage" />}</>);
        const Tag = onPick ? 'button' : 'div';
        return (
          <Tag key={s.stage_key} {...(onPick ? { type: 'button' as const, onClick: () => onPick(s.stage_key) } : {})} role={onPick ? undefined : 'listitem'} className={`fn-row ${onPick ? 'click' : ''} ${isLeak ? 'leak' : ''}`}
            onPointerMove={(e) => show(e, content())} onPointerLeave={hide} onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); show({ clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }, content()); }} onBlur={hide}>
            <span className="fn-label trunc">{s.label}</span>
            <span className="fn-track"><span className="fn-bar" style={{ width: `${Math.max(s.reached > 0 ? 1 : 0, wd)}%`, opacity: 0.55 + 0.45 * (1 - i / Math.max(1, steps.length)) }} /><span className="fn-val" style={{ left: `calc(${wd}% + 8px)` }}>{s.reached}</span></span>
            <span className="fn-chip">{s.pctOfPrev === null ? '' : <>{isLeak && <span aria-label="biggest leak">⚠ </span>}{s.pctOfPrev}%</>}</span>
          </Tag>
        );
      })}
      <Tip tip={tip} wrapWidth={w} />
    </div>
  );
}
