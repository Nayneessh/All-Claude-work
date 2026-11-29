import { useMemo, useState } from 'react';
import type { MC } from '../../domain/analytics';
import { bucketsFor, countByBucket, locationStats, locKey, stateMix } from '../../domain/dash';
import type { MandateFilters } from '../../domain/mandateFilters';
import { ChartCard, Columns, Donut, HBars } from '../../ui/viz';
import type { DateStr } from '../../lib/time';

const KEY = 'slate.mandateCharts';
const read = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
/** A compact visual summary above the mandate list. Clicking a slice or bar filters the list below (the same filters as the dropdowns). */
export function MandatesStrip({ rows, today, inactivityDays, filters, onFilter }: { rows: MC[]; today: DateStr; inactivityDays: number; filters: MandateFilters; onFilter: (patch: Partial<MandateFilters>) => void }) {
  const [show, setShow] = useState(read);
  const mix = useMemo(() => stateMix(rows), [rows]);
  const locs = useMemo(() => locationStats(rows, [], inactivityDays).filter((l) => l.open > 0).slice(0, 5), [rows, inactivityDays]);
  const weeks = useMemo(() => { const b = bucketsFor(today, 84); const opened = rows.map(({ m }) => m.received_on ?? m.created_at.slice(0, 10)); return { b, n: countByBucket(opened, b) }; }, [rows, today]);
  const toggle = () => { const n = !show; setShow(n); try { localStorage.setItem(KEY, n ? 'on' : 'off'); } catch { /* storage unavailable: the choice just won't persist */ } };
  if (rows.length === 0) return null;
  return (
    <div className="stack-s">
      <div className="row"><span className="lbl">At a glance</span><button type="button" className="btn sm ghost right" aria-expanded={show} onClick={toggle}>{show ? 'Hide charts' : 'Show charts'}</button></div>
      {show && (
        <div className="viz-grid">
          <div className="c4"><ChartCard title="By status" sub="click a slice to filter the list" table={{ head: ['Status', 'Mandates'], rows: mix.map((s) => [s.label, s.value]) }}>
            <Donut data={mix} centerLabel="mandates" active={filters.view === 'open' || filters.view === 'all' ? null : filters.view} onPick={(k) => onFilter({ view: filters.view === k ? 'open' : (k as MandateFilters['view']) })} ariaLabel="Mandates by status" /></ChartCard></div>
          <div className="c4"><ChartCard title="Open mandates by location" sub="click a bar to filter" empty={locs.length === 0} emptyText="No open mandates with a location." table={{ head: ['Location', 'Open', 'Avg days open'], rows: locs.map((l) => [l.label, l.open, l.avgDays]) }}>
            <HBars labelWidth={92} active={filters.location ? locKey(filters.location) : null} onPick={(k) => { const l = locs.find((x) => x.key === k); onFilter({ location: filters.location && locKey(filters.location) === k ? '' : l?.label ?? '' }); }}
              rows={locs.map((l) => ({ key: l.key, label: l.label, value: l.open, sub: `avg ${l.avgDays} d` }))} /></ChartCard></div>
          <div className="c4"><ChartCard title="New mandates per week" sub="last 12 weeks" table={{ head: ['Week', 'New mandates'], rows: weeks.b.map((b, i) => [b.long, weeks.n[i]]) }} empty={weeks.n.every((x) => x === 0)} emptyText="No mandates received in the last 12 weeks.">
            <Columns ariaLabel="New mandates per week" height={190} series={[{ key: 'n', label: 'New mandates', color: 'var(--viz-1)' }]} cats={weeks.b.map((b, i) => ({ key: b.from, label: i % 3 === 0 ? b.label : '', title: `Week of ${b.long}`, sub: undefined, values: { n: weeks.n[i] } }))} /></ChartCard></div>
        </div>
      )}
    </div>
  );
}
