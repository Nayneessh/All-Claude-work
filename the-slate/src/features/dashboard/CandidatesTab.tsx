import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ACTIVITY_GROUPS, candidateStats, funnelSteps, rejectDropStats, summarizeActivity, upcomingJoiners, type ActivityRangeKey } from '../../domain/analytics';
import { activityGrid, candidateInsights, candidateLocationStats, candidateNames, candidateStatusMix, computeFunnel, countBy, countByBucket, eventDays, eventNames, foldTop, locKey, normKey, scoped, sourceStats, without, funnelLeak,
  type DashFilter, type Insight, type NameItem, type RangeKey } from '../../domain/dash';
import { fmtDateShort } from '../../lib/time';
import { Icon, Section } from '../../ui/kit';
import { ChartCard, Columns, Delta, Donut, Funnel, Heat, HBars, InsightCards, StatTile, TipBody, TipRow, tipProps, Trend } from '../../ui/viz';
import { ENTITY, GroupTitle, metric, PeriodTip, toggleDim } from './common';
import { JoinersTable } from './Joiners';
import type { DashCtx } from './useDash';

const ACT_RANGE: Record<RangeKey, ActivityRangeKey> = { '7d': '1w', '30d': '30d', '90d': '3m', '6m': '6m', '1y': '1y' };
const CAND_GROUPS = ['candidates', 'movement', 'interviews', 'comments', 'documents'];
const VIZ = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)', 'var(--viz-4)', 'var(--viz-5)', 'var(--viz-6)'];
const SERIES = [{ key: 'candidates', label: 'Candidates added' }, { key: 'selected', label: 'Selections' }, { key: 'offered', label: 'Offers' }, { key: 'joined', label: 'Joinings' }, { key: 'rejected', label: 'Rejections' }] as const;

export function CandidatesTab({ ctx, filter, setFilter }: { ctx: DashCtx; filter: DashFilter; setFilter: (f: DashFilter | ((p: DashFilter) => DashFilter)) => void }) {
  const nav = useNavigate(); const { data, mcs, today, tz, days, buckets, inactivityDays, stages, range } = ctx; const sample = data.sample;
  const vs = days <= 31 ? `${days} days` : range === '90d' ? '3 months' : range === '6m' ? '6 months' : 'year';
  const drill = (to: string) => { if (!sample) nav(to); };
  const [hidden, setHidden] = useState<Set<string>>(new Set()); const pick = (k: keyof DashFilter, v: string) => setFilter((f) => toggleDim(f, k, v));
  const full = useMemo(() => scoped(data, mcs, filter), [data, mcs, filter]); const ev = useMemo(() => eventDays(full, tz), [full, tz]);
  const view = (dim: keyof DashFilter) => scoped(data, mcs, without(filter, dim));
  const funnelRows = useMemo(() => funnelSteps(computeFunnel(stages, full.pipeline, full.flow)), [stages, full]); const leak = funnelLeak(funnelRows);
  const srcAll = useMemo(() => sourceStats(full.pipeline), [full.pipeline]);
  const joiners = useMemo(() => upcomingJoiners(full.pipeline, today, 30, ctx.joiningAlertDays), [full.pipeline, today, ctx.joiningAlertDays]);
  const joiners7 = joiners.filter((j) => j.daysUntil >= 0 && j.daysUntil <= 7).length; const atRisk = full.pipeline.filter((p) => p.joining_status === 'at_risk' && p.status !== 'joined').length;
  const joinerList = joiners.filter((j) => j.daysUntil >= 0 && j.daysUntil <= 7).slice(0, 5).map((j) => ({ label: `${j.row.name} — ${j.row.mandate_title}`, value: j.daysUntil === 0 ? 'today' : `in ${j.daysUntil} d` }));
  const atRiskList = full.pipeline.filter((p) => p.joining_status === 'at_risk' && p.status !== 'joined').slice(0, 5).map((p) => ({ label: `${p.name} — ${p.mandate_title}`, value: p.joining_date ? fmtDateShort(p.joining_date) : 'no date' }));
  const insights = useMemo(() => candidateInsights({ s: full, days: ev, today, windowDays: days, inactivityDays, locations: [], funnel: funnelRows, sources: srcAll, joiners7, atRisk, joinerList, atRiskList, tz }), [full, ev, today, days, inactivityDays, funnelRows, srcAll, joiners7, atRisk, tz]); // eslint-disable-line react-hooks/exhaustive-deps
  const onInsight = (i: Insight) => { if (i.filter) setFilter((f) => ({ ...f, ...i.filter })); else if (i.href) drill(i.href); };
  const people = new Set(full.pipeline.map((p) => p.candidate_id)).size; const live = full.pipeline.filter((p) => p.status === 'active').length; const hold = full.pipeline.filter((p) => p.status === 'on_hold').length;
  const added = metric(ev.candidates, today, days); const sel = metric(ev.selected, today, days); const off = metric(ev.offered, today, days); const join = metric(ev.joined, today, days); const rej = metric(ev.rejected, today, days); const drp = metric(ev.dropped, today, days);

  const trend = SERIES.map((s) => ({ key: s.key, label: s.label, color: ENTITY[s.key], values: countByBucket(ev[s.key], buckets) })); const trendEmpty = trend.every((s) => s.values.every((v) => v === 0));
  const toggle = (k: string) => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const stv = view('status'); const statusMix = candidateStatusMix(stv.pipeline).map((x) => ({ ...x, items: candidateNames(stv.pipeline.filter((p) => p.status === x.key)) }));
  const terminal = new Set(ctx.cfg.allStages.filter((s) => s.meta?.kind === 'rejected' || s.meta?.kind === 'dropped').map((s) => s.key)); // those two live in the status donut
  const stageRows = candidateStats(full.pipeline, ctx.cfg.allStages).byStage.filter((s) => s.n > 0 && !terminal.has(s.key) && s.key !== 'rejected' && s.key !== 'dropped');

  // ---- what each number is made of (shown on hover)
  const byStatus = candidateStatusMix(full.pipeline);
  const topReasons = (r: { reason: string; count: number }[]) => r.slice(0, 5).map((x) => <TipRow key={x.reason} value={x.count} label={x.reason} />);
  const tipPeople = (<TipBody title="Candidates" def="People attached to at least one mandate. The same person on two mandates counts once here, twice in the pipeline."><TipRow value={people} label="people" /><TipRow value={full.pipeline.length} label="pipeline entries (person × mandate)" />{byStatus.filter((x) => x.value > 0).map((x) => <TipRow key={x.key} color={x.color} value={x.value} label={x.label} />)}</TipBody>);
  const tipLive = (<TipBody title="In process now" def="Candidates who are still moving through a mandate's stages (not selected, offered, joined, rejected, dropped or on hold)."><TipRow value={live} label="in process" />{hold > 0 && <TipRow value={hold} label="on hold" />}{stageRows.filter((x) => x.n > 0).slice(0, 6).map((x) => <TipRow key={x.key} value={x.n} label={x.label} />)}</TipBody>);
  // Colour follows the source: ranked once over everyone, so filtering never repaints the survivors.
  const rank = useMemo(() => new Map(sourceStats(data.pipeline).map((s, i) => [s.source.toLowerCase(), i])), [data.pipeline]);
  const sv2 = view('source'); const srcView = sourceStats(sv2.pipeline); const colorOf = (name: string) => { const i = rank.get(name.toLowerCase()); return i !== undefined && i < 6 ? VIZ[i] : 'var(--viz-other)'; };
  const srcKey = (v: string | null | undefined) => (v ?? '').trim().toLowerCase() || '(not recorded)';
  const srcSlices0 = foldTop(srcView.map((s) => ({ key: s.source.trim().toLowerCase() || '(not recorded)', label: s.source, value: s.candidates })), 6); const srcShown = new Set(srcSlices0.filter((x) => x.key !== '__other').map((x) => x.key));
  const srcPeople = (key: string) => candidateNames(sv2.pipeline.filter((p) => (key === '__other' ? !srcShown.has(srcKey(p.source)) : srcKey(p.source) === key)));
  const srcSlices = srcSlices0.map((s) => ({ ...s, color: s.key === '__other' ? 'var(--viz-other)' : colorOf(s.label), items: srcPeople(s.key) }));
  const quality = srcView.filter((s) => s.candidates > 0).slice(0, 6);
  const locs = (() => {
    const base = candidateLocationStats(full.pipeline).map((l) => ({ key: l.key, label: l.label, value: l.people, adv: l.advanced, joined: l.joined }));
    const all = base.length <= 8 ? base : [...base.slice(0, 7), (() => { const tail = base.slice(7); return { key: '__other', label: `Other (${tail.length})`, value: tail.reduce((s, x) => s + x.value, 0), adv: tail.reduce((s, x) => s + x.adv, 0), joined: tail.reduce((s, x) => s + x.joined, 0) }; })()];
    const named = new Set(all.filter((x) => x.key !== '__other').map((x) => x.key));
    // each person once (a person on two mandates is one person here), listed by name
    const peopleIn = (key: string): NameItem[] => { const seen = new Set<string>(); const rows = full.pipeline.filter((p) => { const k = locKey(p.current_location); if (key === '__other' ? named.has(k) : k !== key) return false; if (seen.has(p.candidate_id)) return false; seen.add(p.candidate_id); return true; }); return candidateNames(rows, false); };
    return all.map((l) => ({ ...l, items: peopleIn(l.key) }));
  })();
  const byMandate = useMemo(() => {
    const m = new Map<string, { id: string; label: string; active: number; adv: number; joined: number; out: number; total: number }>();
    for (const p of full.pipeline) { const e = m.get(p.mandate_id) ?? { id: p.mandate_id, label: `${p.mandate_title}${p.mandate_company ? ` — ${p.mandate_company}` : ''}`, active: 0, adv: 0, joined: 0, out: 0, total: 0 }; e.total++; if (p.status === 'joined') e.joined++; else if (p.status === 'selected' || p.status === 'offered') e.adv++; else if (p.status === 'rejected' || p.status === 'dropped') e.out++; else e.active++; m.set(p.mandate_id, e); }
    return [...m.values()].sort((a, b) => b.total - a.total).slice(0, 10);
  }, [full.pipeline]);
  const outcomeOf = (st: string) => (st === 'joined' ? 'c' : st === 'selected' || st === 'offered' ? 'b' : st === 'rejected' || st === 'dropped' ? 'd' : 'a');
  const cpvPipe = view('company').pipeline; const companies = foldTop(countBy(cpvPipe, (p) => p.mandate_company, '(no company)'), 8); const companyShown = new Set(companies.filter((c) => c.key !== '__other').map((c) => c.key));
  const rd = useMemo(() => rejectDropStats(full.pipeline), [full.pipeline]);
  const actTl = useMemo(() => summarizeActivity(data.activity, today, ACT_RANGE[range]), [data.activity, today, range]);
  const candKinds = new Set(ACTIVITY_GROUPS.filter((g) => CAND_GROUPS.includes(g.key)).flatMap((g) => g.kinds)); const weeks = useMemo(() => activityGrid(data.activity.filter((a) => candKinds.has(a.kind)), today, 26), [data.activity, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const candActs = actTl.byGroup.filter((g) => CAND_GROUPS.includes(g.key) && g.n > 0).sort((a, b) => b.n - a.n);
  const stageLabel = (k: string) => ctx.cfg.allStages.find((s) => s.key === k)?.label ?? k;
  const statusLegend = [{ key: 'a', label: 'In process', color: 'var(--info)' }, { key: 'b', label: 'Selected / offered', color: 'var(--band-selected)' }, { key: 'c', label: 'Joined', color: 'var(--band-joined)' }, { key: 'd', label: 'Rejected / dropped', color: 'var(--viz-other)' }];
  const reasonRows = (r: { reason: string; count: number }[], color: string, status: 'rejected' | 'dropped') => r.slice(0, 6).map((x) => ({ key: x.reason, label: x.reason, value: x.count, color, items: candidateNames(rd.rows.filter((p) => p.status === status && (p.closed_reason ?? '(no reason recorded)') === x.reason)) }));

  return (
    <div className="stack" style={{ gap: 16 }}>
      <Section title={<><Icon n="spark" /> What stands out</>} sub={`plain-English findings from the numbers below · last ${vs}`}><InsightCards items={insights} onOpen={onInsight} /></Section>
      <div className="stat-tiles" aria-label="Headline numbers">
        <StatTile label="Candidates" value={people} tone="gold" sub={`${full.pipeline.length} pipeline entr${full.pipeline.length === 1 ? 'y' : 'ies'}`} tip={tipPeople} />
        <StatTile label="Added" value={added.cmp.cur} tone="blue" delta={<Delta c={added.cmp} vs={vs} />} spark={added.spark} split={added.split} sub={`vs ${added.cmp.prev} in the previous ${vs}`} tip={<PeriodTip title="Candidates added" def="Candidates attached to a mandate in the period." cmp={added.cmp} today={today} days={days} />} sparkLabels={added.labels} />
        <StatTile label="In process now" value={live} tone="blue" sub={hold ? `${hold} on hold` : 'right now'} tip={tipLive} />
        <StatTile label="Selections" value={sel.cmp.cur} tone="green" delta={<Delta c={sel.cmp} vs={vs} />} spark={sel.spark} split={sel.split} sub={`vs ${sel.cmp.prev} in the previous ${vs}`} tip={<PeriodTip title="Selections" def="Candidates moved to Selected in the period." cmp={sel.cmp} today={today} days={days} />} sparkLabels={sel.labels} />
        <StatTile label="Offers" value={off.cmp.cur} tone="gold" delta={<Delta c={off.cmp} vs={vs} />} spark={off.spark} split={off.split} sub={`vs ${off.cmp.prev} in the previous ${vs}`} tip={<PeriodTip title="Offers" def="Candidates moved to Offered in the period." cmp={off.cmp} today={today} days={days} />} sparkLabels={off.labels} />
        <StatTile label="Joinings" value={join.cmp.cur} tone="green" delta={<Delta c={join.cmp} vs={vs} />} spark={join.spark} split={join.split} sub={`vs ${join.cmp.prev} in the previous ${vs}`} tip={<PeriodTip title="Joinings" def="Candidates recorded as joined in the period." cmp={join.cmp} today={today} days={days} />} sparkLabels={join.labels} />
        <StatTile label="Rejections" value={rej.cmp.cur} tone="red" delta={<Delta c={rej.cmp} upIsGood={false} vs={vs} />} spark={rej.spark} split={rej.split} sub={`vs ${rej.cmp.prev} in the previous ${vs}`} tip={<PeriodTip title="Rejections" def="Candidates rejected in the period (a client or recruiter decision). Fewer is better." cmp={rej.cmp} today={today} days={days} rows={topReasons(rd.rejectionReasons)} foot="Reasons below are all-time." />} sparkLabels={rej.labels} />
        <StatTile label="Drop-outs" value={drp.cmp.cur} tone="amber" delta={<Delta c={drp.cmp} upIsGood={false} vs={vs} />} spark={drp.spark} split={drp.split} sub={`vs ${drp.cmp.prev} in the previous ${vs}`} tip={<PeriodTip title="Drop-outs" def="Candidates who withdrew in the period (their own decision). Fewer is better." cmp={drp.cmp} today={today} days={days} rows={topReasons(rd.dropReasons)} foot="Reasons below are all-time." />} sparkLabels={drp.labels} />
      </div>

      <GroupTitle title="Trends" sub="what is going up or down" />
      <ChartCard title="Candidate movement over time" sub={`${days <= 31 ? 'per day' : days <= 182 ? 'per week' : 'per 4 weeks'} · hover or use ← → to read any point · click a name to show or hide it`} wide empty={trendEmpty} emptyText="No candidate added or moved in this period."
        table={{ head: ['Period', ...trend.map((t) => t.label)], rows: buckets.map((b, i) => [b.long, ...trend.map((t) => t.values[i])]) }}>
        <Trend buckets={buckets} series={trend} hidden={hidden} onToggle={toggle} itemsLabel="Candidates" itemsAt={(k, i) => eventNames(full, k as never, buckets[i].from, buckets[i].to, tz)} ariaLabel="Candidates added, selected, offered, joined and rejected over time" />
      </ChartCard>

      <GroupTitle title="Where candidates stand" sub="click any slice or bar to focus every chart on it" />
      <div className="viz-grid">
        <div className="c6"><ChartCard title="Status mix" sub="every candidate-in-a-mandate is in one status" empty={statusMix.every((s) => s.value === 0)} emptyText="No candidates yet." table={{ head: ['Status', 'Candidates'], rows: statusMix.map((s) => [s.label, s.value]) }}>
          <Donut data={statusMix} itemsLabel="Candidates" centerLabel="candidates" active={filter.status ?? null} onPick={(k) => pick('status', k)} ariaLabel="Candidates by status" /></ChartCard></div>
        <div className="c6"><ChartCard title="Source mix" sub="where candidates come from" empty={srcSlices.length === 0} emptyText="No candidates yet." table={{ head: ['Source', 'Candidates', 'Joined', 'Share of candidates'], rows: srcView.map((s) => [s.source, s.candidates, s.joined, `${s.shareOfCandidates}%`]) }}>
          <Donut data={srcSlices} itemsLabel="Candidates" centerLabel="candidates" active={filter.source ?? null} onPick={(k) => k !== '__other' && pick('source', k)} ariaLabel="Candidates by source" /></ChartCard></div>

        <div className="c6"><ChartCard title="Pipeline by stage" sub="where they are right now" empty={stageRows.length === 0} emptyText="No candidates yet." table={{ head: ['Stage', 'Candidates'], rows: stageRows.map((s) => [s.label, s.n]) }}>
          <HBars itemsLabel="Candidates" labelWidth={118} onPick={sample ? undefined : (k) => nav(`/talent?stage=${k}`)} rows={stageRows.map((s) => ({ key: s.key, label: s.label, value: s.n, items: candidateNames(full.pipeline.filter((p) => p.stage === s.key)) }))} /></ChartCard></div>
        <div className="c6"><ChartCard title="Conversion funnel" sub={leak ? `Biggest leak: ${leak.from.label} → ${leak.to.label} (${leak.kept}% move on)` : 'ever reached each stage · % = moved on from the previous stage'} empty={funnelRows.length === 0 || funnelRows[0].reached === 0} emptyText="No candidates in a pipeline yet."
          table={{ head: ['Stage', 'Ever reached', 'There now', '% of previous'], rows: funnelRows.map((s) => [s.label, s.reached, s.current_count, s.pctOfPrev === null ? null : `${s.pctOfPrev}%`]) }}>
          <Funnel steps={funnelRows} leak={leak} onPick={sample ? undefined : (k) => nav(`/talent?stage=${k}`)} ariaLabel="Candidates who reached each stage" /></ChartCard></div>
        <div className="c6"><ChartCard title="Source quality" sub="share of all candidates vs share of those who joined — which source delivers, not just fills" empty={quality.length === 0} emptyText="No candidates yet."
          table={{ head: ['Source', 'Candidates', 'Advanced', 'Joined', 'Join rate'], rows: quality.map((s) => [s.source, s.candidates, s.advanced, s.joined, `${s.joinRate}%`]) }}>
          <Columns ariaLabel="Share of candidates and share of joiners by source" series={[{ key: 'c', label: 'Share of candidates (%)', color: ENTITY.candidates }, { key: 'j', label: 'Share of joiners (%)', color: ENTITY.joined }]}
            itemsLabel="Candidates" cats={quality.map((s) => ({ key: s.source, label: s.source, sub: `${s.joinRate}% join`, items: candidateNames(sv2.pipeline.filter((p) => srcKey(p.source) === srcKey(s.source))), values: { c: s.shareOfCandidates, j: s.shareOfJoiners } }))} /></ChartCard></div>
        <div className="c6"><ChartCard title="Where candidates are based" sub="their own location, each person counted once" empty={locs.length === 0} emptyText="No candidates yet." table={{ head: ['Location', 'People', 'Advanced', 'Joined'], rows: locs.map((l) => [l.label, l.value, l.adv, l.joined]) }}>
          <HBars itemsLabel="People" labelWidth={118} rows={locs.map((l) => ({ key: l.key, label: l.label, value: l.value, items: l.items, sub: `${l.adv} advanced · ${l.joined} joined` }))} /></ChartCard></div>

        <div className="c6"><ChartCard title="Mandate-wise distribution" sub="top 10 mandates by candidates, by outcome" empty={byMandate.length === 0} emptyText="No candidates yet." table={{ head: ['Mandate', 'Total', 'In process', 'Selected / offered', 'Joined', 'Out'], rows: byMandate.map((m) => [m.label, m.total, m.active, m.adv, m.joined, m.out]) }}>
          <HBars legend={statusLegend} itemsLabel="Candidates" labelWidth={200} onPick={sample ? undefined : (k) => nav(`/talent?mandate=${k}`)}
            rows={byMandate.map((m) => { const mine = full.pipeline.filter((p) => p.mandate_id === m.id); const at = (o: string) => candidateNames(mine.filter((p) => outcomeOf(p.status) === o), false); return ({ key: m.id, label: m.label, value: m.total, items: candidateNames(mine, false), stack: [{ key: 'a', label: 'In process', value: m.active, color: 'var(--info)', items: at('a') }, { key: 'b', label: 'Selected / offered', value: m.adv, color: 'var(--band-selected)', items: at('b') }, { key: 'c', label: 'Joined', value: m.joined, color: 'var(--band-joined)', items: at('c') }, { key: 'd', label: 'Rejected / dropped', value: m.out, color: 'var(--viz-other)', items: at('d') }] }); })} /></ChartCard></div>
        <div className="c6"><ChartCard title="Company-wise distribution" sub="candidates by the mandate's company" empty={companies.length === 0} emptyText="No candidates yet." table={{ head: ['Company', 'Candidates'], rows: companies.map((c) => [c.label, c.value]) }}>
          <HBars itemsLabel="Candidates" labelWidth={130} active={filter.company ?? null} onPick={(k) => k !== '__other' && pick('company', k)} rows={companies.map((c) => ({ key: c.key, label: c.label, value: c.value, items: candidateNames(cpvPipe.filter((p) => (c.key === '__other' ? !companyShown.has(normKey(p.mandate_company, '(no company)')) : normKey(p.mandate_company, '(no company)') === c.key))) }))} /></ChartCard></div>

        <div className="c12"><ChartCard title="Rejections & drop-outs" sub="two different events, tracked separately" empty={rd.rejected + rd.dropped === 0} emptyText="Nobody has been rejected or dropped out yet." table={{ head: ['Type', 'Reason', 'Candidates'], rows: [...rd.rejectionReasons.map((r) => ['Rejected', r.reason, r.count]), ...rd.dropReasons.map((r) => ['Dropped out', r.reason, r.count])] }}>
          <div className="split2"><div><Donut itemsLabel="Candidates" data={[{ key: 'rejected', label: 'Rejected', value: rd.rejected, color: 'var(--viz-5)', items: candidateNames(rd.rows.filter((p) => p.status === 'rejected')) }, { key: 'dropped', label: 'Dropped out', value: rd.dropped, color: 'var(--viz-1)', items: candidateNames(rd.rows.filter((p) => p.status === 'dropped')) }]} centerLabel="left the process" active={filter.status === 'rejected' || filter.status === 'dropped' ? filter.status : null} onPick={(k) => pick('status', k)} ariaLabel="Rejected versus dropped out" /></div>
          <div className="grid g2">
            <div><div className="lbl" style={{ marginBottom: 6 }}>Rejection reasons</div><HBars color="var(--viz-5)" labelWidth={110} emptyText="None." itemsLabel="Candidates" rows={reasonRows(rd.rejectionReasons, 'var(--viz-5)', 'rejected')} /></div>
            <div><div className="lbl" style={{ marginBottom: 6 }}>Drop-out reasons</div><HBars color="var(--viz-1)" labelWidth={110} emptyText="None." itemsLabel="Candidates" rows={reasonRows(rd.dropReasons, 'var(--viz-1)', 'dropped')} /></div>
          </div></div></ChartCard></div>
      </div>

      <GroupTitle title="Activity" sub="candidate work you recorded" />
      <div className="viz-grid">
        <div className="c7"><ChartCard title="Daily candidate activity" sub="last 26 weeks · darker = more actions · not affected by the focus above" empty={weeks.every((w) => w.cells.every((c) => c.n === 0))} emptyText="No recorded candidate activity yet." table={{ head: ['Week starting', 'Actions'], rows: weeks.map((w) => [fmtDateShort(w.start), w.cells.reduce((s, c) => s + c.n, 0)]) }}>
          <Heat weeks={weeks} ariaLabel="Candidate actions per day" /></ChartCard></div>
        <div className="c5"><ChartCard title="What the actions were" sub={`last ${vs}`} empty={candActs.length === 0} emptyText="No recorded activity in this period." table={{ head: ['Type', 'Actions'], rows: candActs.map((g) => [g.label, g.n]) }}>
          <HBars labelWidth={120} color="var(--viz-3)" rows={candActs.map((g) => ({ key: g.key, label: g.label, value: g.n }))} /></ChartCard></div>
      </div>

      <GroupTitle title="Act on it" />
      <Section title="Upcoming joiners" sub="next 30 days" actions={<span className="chip gold" tabIndex={0} {...tipProps(() => <TipBody title="Upcoming joiners" def="Selected or offered candidates with a joining date in the next 30 days (or just passed, not yet joined)."><TipRow value={joiners.length} label="candidates" /></TipBody>)}>{joiners.length}</span>}><JoinersTable rows={joiners} stageLabel={stageLabel} readOnly={sample} /></Section>
    </div>
  );
}
