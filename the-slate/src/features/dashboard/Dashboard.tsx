import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { locationStats, RANGES, STATE_META, hasFilter, normKey, type DashFilter, type RangeKey } from '../../domain/dash';
import { ErrorBox, Loading, Tabs } from '../../ui/kit';
import { CandidatesTab } from './CandidatesTab';
import { clean, DashBar, EmptyHint, SampleBanner } from './common';
import { MandatesTab } from './MandatesTab';
import { useDashData } from './useDash';

/**
 * Master dashboard. The two tabs switch in place. Everything is drawn from your records (or, only when you ask, a labelled sample);
 * clicking any slice, bar or tile focuses every chart on it, and the chips above show what you are focused on.
 */
/** The view's own switches (tab, period, sample preview). On the Dashboard page they live in the URL so a view can be shared or reloaded; in a side panel they are local, so opening a panel never changes the URL of the page underneath. */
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
  // The preview switch answers instantly (local state); the URL (page) mirrors it so the view can be shared or reloaded.
  const urlSample = params.get('sample') === '1'; const [sample, setSample] = useState(urlSample); useEffect(() => setSample(urlSample), [urlSample]);
  const [filter, setFilterRaw] = useState<DashFilter>({});
  const setFilter = useCallback((f: DashFilter | ((p: DashFilter) => DashFilter)) => setFilterRaw((p) => clean(typeof f === 'function' ? f(p) : f)), []);
  const { ctx, loading, error, refetch, realEmpty } = useDashData(sample, range);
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
      <div className="row wrap">{mode === 'page' && <h1>Dashboard</h1>}<span className="muted">{sample ? 'Showing made-up sample records' : 'Everything below is calculated live from your records'}</span>
        <span className="right row dash-pills"><span className={`pill ${sample ? 'sample' : 'live'}`}>{sample ? 'SAMPLE' : <><i className="live-dot" aria-hidden="true" /> LIVE</>}</span><span className="pill">Last {RANGES.find((r) => r.key === range)?.label ?? ''}</span></span></div>
      <Tabs value={tab} onChange={(v) => setParam('tab', v === 'mandates' ? null : v)} tabs={[{ value: 'mandates', label: 'Mandates' }, { value: 'candidates', label: 'Candidates' }]} />
      <DashBar range={range} onRange={(r) => setParam('range', r === '30d' ? null : r)} sample={sample} onSample={(on) => { setSample(on); setFilter({}); setParam('sample', on ? '1' : null); }} filter={filter} labelFor={labelFor}
        onClear={() => setFilter({})} onRemove={(k) => setFilter((f) => ({ ...f, [k]: undefined }))}
        extra={hasFilter(filter) && tab === 'mandates' && !sample ? <button type="button" className="btn sm" onClick={() => { const q = new URLSearchParams({ view: filter.state ? (filter.state === 'closed' ? 'closed' : filter.state) : 'all' }); if (filter.urgency) q.set('urgency', filter.urgency); if (filter.location) q.set('location', labels.get(`location|${filter.location}`) ?? filter.location); if (filter.company) q.set('company', labels.get(`company|${filter.company}`) ?? filter.company); if (filter.level) q.set('level', labels.get(`level|${filter.level}`) ?? filter.level); nav(`/mandates?${q}`); }}>Open this list →</button> : undefined} />
      {sample && <SampleBanner onExit={() => { setSample(false); setFilter({}); setParam('sample', null); }} />}
      {!sample && realEmpty && <EmptyHint onSample={() => { setSample(true); setParam('sample', '1'); }} />}
      {loading ? <Loading text="Drawing your dashboard…" /> : error ? <ErrorBox error={error} retry={refetch} /> : ctx && (tab === 'mandates' ? <MandatesTab ctx={ctx} filter={filter} setFilter={setFilter} /> : <CandidatesTab ctx={ctx} filter={filter} setFilter={setFilter} />)}
    </div>
  );
}

/** The Dashboard page. */
export default function Dashboard() { return <DashboardView mode="page" />; }
