import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { locationStats, RANGES, STATE_META, hasFilter, normKey, type DashFilter, type RangeKey } from '../../domain/dash';
import { ErrorBox, Loading, Tabs } from '../../ui/kit';
import { CandidatesTab } from './CandidatesTab';
import { clean, DashBar, EmptyHint } from './common';
import { MandatesTab } from './MandatesTab';
import { useDashData } from './useDash';
import { AiStrip } from '../ai/AiStrip';
import { DeskRadar } from '../signals/SignalCards';

/**
 * Master dashboard. The two tabs switch in place. Everything is drawn from your own records;
 * clicking any slice, bar or tile focuses every chart on it, and the chips above show what you are focused on.
 */
/** The view's own switches (tab, period). On the Dashboard page they live in the URL so a view can be shared or reloaded; in a side panel they are local, so opening a panel never changes the URL of the page underneath. */
function useDashParams(mode: 'page' | 'panel', initialTab: 'mandates' | 'candidates') {
  const [sp, setSp] = useSearchParams(); const [local, setLocal] = useState<Record<string, string>>(initialTab === 'candidates' ? { tab: 'candidates' } : {});
  const get = (k: string): string | null => (mode === 'page' ? sp.get(k) : local[k] ?? null);
  const set = (k: string, v: string | null) => {
    if (mode === 'page') setSp((p) => { const n = new URLSearchParams(p); if (v === null) n.delete(k); else n.set(k, v); return n; }, { replace: true });
    else setLocal((p) => { const n = { ...p }; if (v === null) delete n[k]; else n[k] = v; return n; });
  };
  return { get, set };
}

export function DashboardView({ mode = 'page', initialTab = 'mandates' }: { mode?: 'page' | 'panel'; initialTab?: 'mandates' | 'candidates' }) {
  const nav = useNavigate(); const params = useDashParams(mode, initialTab); const setParam = params.set;
  const tab = params.get('tab') === 'candidates' ? 'candidates' : 'mandates';
  const range: RangeKey = RANGES.some((r) => r.key === params.get('range')) ? (params.get('range') as RangeKey) : '30d';
  const [filter, setFilterRaw] = useState<DashFilter>({});
  const setFilter = useCallback((f: DashFilter | ((p: DashFilter) => DashFilter)) => setFilterRaw((p) => clean(typeof f === 'function' ? f(p) : f)), []);
  const day = params.get('date') ?? ''; const { ctx, loading, error, refetch, realEmpty } = useDashData(range, day);
  const labels = useMemo(() => {
    if (!ctx) return new Map<string, string>(); const m = new Map<string, string>();
    for (const l of locationStats(ctx.mcs, ctx.data.pipeline, ctx.inactivityDays)) m.set(`location|${l.key}`, l.label);
    for (const { m: r } of ctx.mcs) { m.set(`company|${normKey(r.company_name, '(no company)')}`, r.company_name ?? '(no company)'); m.set(`level|${normKey(r.level, '(no level)')}`, r.level ?? '(no level)'); }
    for (const p of ctx.data.pipeline) m.set(`source|${normKey(p.source, '(not recorded)')}`, p.source ?? '(not recorded)');
    return m;
  }, [ctx]);
  const labelFor = (k: keyof DashFilter, v: string): string => (k === 'state' ? STATE_META.find((s) => s.key === v)?.label ?? v : k === 'status' ? ({ active: 'In process', on_hold: 'On hold', dropped: 'Dropped out' } as Record<string, string>)[v] ?? v[0].toUpperCase() + v.slice(1) : k === 'urgency' ? v : labels.get(`${k}|${v}`) ?? v);

  return (
    <div className="stack dash-skin" style={{ gap: 14 }}>
      <div className="row wrap">{mode === 'page' && <h1>Dashboard</h1>}<span className="muted">Everything below is calculated live from your records</span>
        <span className="right row dash-pills"><span className="pill live"><i className="live-dot" aria-hidden="true" /> LIVE</span><span className="pill">{range === 'day' ? `On ${ctx?.today ?? 'today'}` : `Last ${RANGES.find((r) => r.key === range)?.label ?? ''}`}</span></span></div>
      {mode === 'page' && <AiStrip page="dashboard" />}
      {mode === 'page' && <DeskRadar />}
      <Tabs value={tab} onChange={(v) => setParam('tab', v === 'mandates' ? null : v)} tabs={[{ value: 'mandates', label: 'Mandates' }, { value: 'candidates', label: 'Candidates' }]} />
      <DashBar range={range} date={day} onDate={(d) => setParam('date', d || null)} onRange={(r) => setParam('range', r === '30d' ? null : r)} filter={filter} labelFor={labelFor}
        onClear={() => setFilter({})} onRemove={(k) => setFilter((f) => ({ ...f, [k]: undefined }))}
        extra={hasFilter(filter) && tab === 'mandates' ? <button type="button" className="btn sm" onClick={() => { const q = new URLSearchParams({ view: filter.state ? (filter.state === 'closed' ? 'closed' : filter.state) : 'all' }); if (filter.urgency) q.set('urgency', filter.urgency); if (filter.location) q.set('location', labels.get(`location|${filter.location}`) ?? filter.location); if (filter.company) q.set('company', labels.get(`company|${filter.company}`) ?? filter.company); if (filter.level) q.set('level', labels.get(`level|${filter.level}`) ?? filter.level); nav(`/mandates?${q}`); }}>Open this list →</button> : undefined} />
      {realEmpty && <EmptyHint />}
      {loading ? <Loading text="Drawing your dashboard…" /> : error ? <ErrorBox error={error} retry={refetch} /> : ctx && (tab === 'mandates' ? <MandatesTab ctx={ctx} filter={filter} setFilter={setFilter} /> : <CandidatesTab ctx={ctx} filter={filter} setFilter={setFilter} />)}
    </div>
  );
}

/** The Dashboard page. */
export default function Dashboard() { return <DashboardView mode="page" />; }
