import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { agencyStats, agingBy, criticalAttention, funnelSteps, summarizeActivity, upcomingJoiners, type ActivityRangeKey, type AgingBy } from '../../domain/analytics';
import { activityGrid, computeFunnel, countByBucket, eventDays, foldStacks, locationStats, mandateInsights, scoped, stateMix, stateStacks, timeToFill, urgencyByState, funnelLeak, normKey, without, STATE_META,
  type DashFilter, type Insight, type RangeKey } from '../../domain/dash';
import { fmtDateShort } from '../../lib/time';
import { Icon, Seg, Section } from '../../ui/kit';
import { Columns, Delta, Donut, Funnel, Heat, HBars, InsightCards, StatTile, Trend, Treemap, ChartCard, TipBody, TipRow, tipProps, type BarRow, type TreeItem } from '../../ui/viz';
import { urgencyChip } from '../mandates/MandateCard';
import { ENTITY, GroupTitle, metric, PeriodTip, toggleDim } from './common';
import { JoinersTable } from './Joiners';
import type { DashCtx } from './useDash';

const ACT_RANGE: Record<RangeKey, ActivityRangeKey> = { '7d': '1w', '30d': '30d', '90d': '3m', '6m': '6m', '1y': '1y' };
const AGE = [{ key: 'b0', label: '0–15 days', color: '#8F7A2A' }, { key: 'b16', label: '16–30 days', color: '#BC9619' }, { key: 'b31', label: '31–60 days', color: '#E5C04F' }, { key: 'b61', label: '60+ days', color: 'var(--red)' }] as const;
const SERIES = [{ key: 'opened', label: 'Mandates opened' }, { key: 'candidates', label: 'Candidates added' }, { key: 'offered', label: 'Offers' }, { key: 'joined', label: 'Joinings' }, { key: 'rejected', label: 'Rejections' }, { key: 'selected', label: 'Selections' }] as const;

export function MandatesTab({ ctx, filter, setFilter }: { ctx: DashCtx; filter: DashFilter; setFilter: (f: DashFilter | ((p: DashFilter) => DashFilter)) => void }) {
  const nav = useNavigate(); const { data, mcs, today, tz, days, buckets, inactivityDays, stages, range } = ctx; const sample = data.sample; const vs = `${days <= 31 ? `${days} days` : range === '90d' ? '3 months' : range === '6m' ? '6 months' : 'year'}`;
  const drill = (to: string) => { if (!sample) nav(to); };
  const [hidden, setHidden] = useState<Set<string>>(new Set(['selected', 'rejected'])); const [metricKind, setMetricKind] = useState<'open' | 'candidates'>('open'); const [aging, setAging] = useState<AgingBy>('company');
  const pick = (k: keyof DashFilter, v: string) => setFilter((f) => toggleDim(f, k, v));

  const full = useMemo(() => scoped(data, mcs, filter), [data, mcs, filter]);
  const ev = useMemo(() => eventDays(full, tz), [full, tz]);
  const view = (dim: keyof DashFilter) => scoped(data, mcs, without(filter, dim));
  const open = full.mcs.filter((x) => x.clock.state !== 'closed');
  const funnelRows = useMemo(() => funnelSteps(computeFunnel(stages, full.pipeline, full.flow)), [stages, full]);
  const locsAll = useMemo(() => locationStats(full.mcs, full.pipeline, inactivityDays), [full, inactivityDays]);
  const insights = useMemo(() => mandateInsights({ s: full, days: ev, today, windowDays: days, inactivityDays, locations: locsAll, funnel: funnelRows, tz }), [full, ev, today, days, inactivityDays, locsAll, funnelRows, tz]);
  const onInsight = (i: Insight) => { if (i.filter) setFilter((f) => ({ ...f, ...i.filter })); else if (i.href) drill(i.href); };

  // ---- headline tiles
  const opened = metric(ev.opened, today, days); const filled = metric(ev.filled, today, days); const cands = metric(ev.candidates, today, days); const offers = metric(ev.offered, today, days); const joins = metric(ev.joined, today, days);
  const ttf = useMemo(() => timeToFill(full.mcs, today, days, tz), [full.mcs, today, days, tz]);
  const openAt = (d: string) => ev.opened.filter((x) => x <= d).length - ev.filled.filter((x) => x <= d).length - ev.cancelled.filter((x) => x <= d).length;
  const winStart = buckets[0].from; const openStart = Math.max(0, openAt(new Date(new Date(winStart + 'T00:00:00Z').getTime() - 86_400_000).toISOString().slice(0, 10)));
  const openSpark = useMemo(() => buckets.map((b) => Math.max(0, openAt(b.to))), [buckets, ev]); // eslint-disable-line react-hooks/exhaustive-deps
  const openLabels = buckets.map((b) => `Open at the end of ${b.long}`);
  const attention = useMemo(() => criticalAttention(full.mcs, { inactivityDays, limit: 8 }), [full.mcs, inactivityDays]);
  const idleN = open.filter((x) => x.m.status === 'active' && x.clock.idleDays >= inactivityDays).length;


  // ---- what each number is made of (shown on hover)
  const states = stateMix(full.mcs); const later = ev.opened.filter((d) => d > today).length; const futureOpen = open.filter((x) => (x.m.received_on ?? '') > today).length;
  const tipOpen = (
    <TipBody title="Open mandates" def="Every mandate that is not closed right now — whatever its received date.">
      {states.filter((x) => x.key !== 'closed').map((x) => <TipRow key={x.key} color={x.color} value={x.value} label={x.label} />)}
      <TipRow value={open.filter((x) => x.m.urgency === 'Critical').length} label="of them critical" /><TipRow value={openStart} label={`were already open at the start of the period (${fmtDateShort(winStart)})`} />
      {futureOpen > 0 && <TipRow value={futureOpen} label="have a received date after today (open, but not yet “received”)" />}
    </TipBody>);
  const tipOpened = <PeriodTip title="Opened (received)" def="Mandates whose received date — or, if that is blank, the day they were created — falls in the period." cmp={opened.cmp} today={today} days={days} foot={later > 0 ? `${later} more ${later === 1 ? 'mandate has' : 'mandates have'} a received date after today and ${later === 1 ? 'is' : 'are'} not counted yet.` : undefined} />;
  const tipFilled = <PeriodTip title="Filled" def="Mandates closed as filled in the period." cmp={filled.cmp} today={today} days={days} />;
  const tipTtf = (
    <TipBody title="Average time to fill" def="Days from the work-start date (or received date) to the day the mandate closed, for mandates filled in the period.">
      <TipRow value={ttf.cur === null ? '—' : `${ttf.cur} d`} label={`this period · ${ttf.n} filled`} /><TipRow value={ttf.prev === null ? '—' : `${ttf.prev} d`} label="previous period" />
    </TipBody>);
  const tipCands = <PeriodTip title="Candidates added" def="Candidates attached to a mandate in the period (one person on two mandates counts twice)." cmp={cands.cmp} today={today} days={days} />;
  const tipOffers = <PeriodTip title="Offers" def="Candidates moved to Offered in the period." cmp={offers.cmp} today={today} days={days} />;
  const tipJoins = <PeriodTip title="Joinings" def="Candidates recorded as joined in the period." cmp={joins.cmp} today={today} days={days} />;
  const tipAttention = (
    <TipBody title="Needs attention" def="Open mandates that are overdue, idle, empty, nearing close or open a long time — worst first.">
      {attention.slice(0, 6).map(({ mc, reasons }) => <TipRow key={mc.m.id} value={mc.m.urgency} label={`${mc.m.title}${mc.m.company_name ? ` — ${mc.m.company_name}` : ''}`} sub={reasons[0]} />)}
      {attention.length === 0 && <div className="tip-sub">Nothing is stalled, overdue or empty.</div>}
    </TipBody>);


  const mandateTip = (mc: (typeof attention)[number]['mc'], reasons: string[]) => { const m = mc.m, c = mc.clock; return (
    <TipBody title={m.title} def={[m.company_name, m.location, m.level].filter(Boolean).join(' · ') || undefined}>
      <TipRow value={m.urgency} label="priority" /><TipRow value={STATE_META.find((x) => x.key === c.state)?.label ?? c.state} label="status" />
      <TipRow value={fmtDateShort(m.received_on ?? m.created_at.slice(0, 10))} label="received" />{m.started_on && <TipRow value={fmtDateShort(m.started_on)} label="work started" />}
      {m.target_close && <TipRow value={fmtDateShort(m.target_close)} label="target close" sub={c.overdueDays > 0 ? `${c.overdueDays} d over` : c.daysToClose !== null ? `in ${c.daysToClose} d` : undefined} />}
      <TipRow value={c.daysOpen} label="days open" /><TipRow value={c.idleDays} label="days since last activity" />
      <TipRow value={`${m.candidate_total} (${m.candidate_live} live)`} label="candidates" /><TipRow value={`${m.selected_count} · ${m.offered_count} · ${m.joined_count}`} label="selected · offered · joined" /><TipRow value={`${m.rejected_count} · ${m.dropped_count}`} label="rejected · dropped" />
      {m.consultants.length > 0 && <TipRow value={m.consultants.join(', ')} label="consultant(s)" />}
      <div className="tip-sub">{reasons.join(' · ')}</div>
    </TipBody>); };

  // ---- trend
  const trend = SERIES.map((s) => ({ key: s.key, label: s.label, color: ENTITY[s.key], values: countByBucket(ev[s.key], buckets) }));
  const trendEmpty = trend.every((s) => s.values.every((v) => v === 0));
  const toggle = (k: string) => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  // ---- mixes (each chart ignores its own dimension so you can always switch)
  const mixState = stateMix(view('state').mcs); const mixUrg = urgencyByState(view('urgency').mcs);
  const levels = foldStacks(stateStacks(view('level').mcs, (m) => m.level, '(no level)'), 7);
  const companies = foldStacks(stateStacks(view('company').mcs, (m) => m.company_name, '(no company)'), 8);
  const lv = view('location'); const locs = useMemo(() => locationStats(lv.mcs, lv.pipeline, inactivityDays), [lv.mcs, lv.pipeline, inactivityDays]);
  const treeLocs = locs.filter((l) => (metricKind === 'open' ? l.open : l.candidates) > 0); const maxAge = Math.max(1, ...treeLocs.map((l) => l.avgDays));
  const treeItems: TreeItem[] = treeLocs.map((l) => ({ key: l.key, label: l.label, value: metricKind === 'open' ? l.open : l.candidates, intensity: l.avgDays / maxAge, badge: `avg ${l.avgDays} d open`,
    detail: <><TipRow value={l.avgDays} label="days open on average" /><TipRow value={l.critical} label="critical" /><TipRow value={l.idle} label={`idle ${inactivityDays}+ days`} /><TipRow value={l.candidates} label="candidates" sub={`${l.joined} joined`} /></> }));
  const av = view(aging === 'company' ? 'company' : aging === 'location' ? 'location' : aging === 'level' ? 'level' : 'state');
  const ages = useMemo(() => agingBy(av.mcs, aging, data.links, data.agencies), [av.mcs, aging, data.links, data.agencies]);
  const agingKey = (label: string) => (aging === 'company' ? normKey(label === '(no company)' ? null : label, '(no company)') : aging === 'location' ? normKey(label === '(no location)' ? null : label, '(no location)') : normKey(label === '(no level)' ? null : label, '(no level)'));
  const ag = useMemo(() => agencyStats(full.mcs, data.links, data.agencies, full.pipeline), [full, data.links, data.agencies]);
  const joiners = useMemo(() => upcomingJoiners(full.pipeline, today, 30, ctx.joiningAlertDays), [full.pipeline, today, ctx.joiningAlertDays]);
  const actTl = useMemo(() => summarizeActivity(data.activity, today, ACT_RANGE[range]), [data.activity, today, range]);
  const weeks = useMemo(() => activityGrid(data.activity, today, 26), [data.activity, today]);
  const stageLabel = (key: string) => ctx.cfg.allStages.find((s) => s.key === key)?.label ?? key;
  const leak = funnelLeak(funnelRows);
  const stateLegend = STATE_META.map((s) => ({ key: s.key, label: s.label, color: s.color }));

  const toRows = (rows: { key: string; label: string; value: number; stack?: { key: string; label: string; value: number; color: string }[]; folded?: boolean }[]): BarRow[] => rows.map((r) => ({ key: r.key, label: r.label, value: r.value, stack: r.stack }));
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Section title={<><Icon n="spark" /> What stands out</>} sub={`plain-English findings from the numbers below · last ${vs}`}><InsightCards items={insights} onOpen={onInsight} /></Section>

      <div className="stat-tiles" aria-label="Headline numbers">
        <StatTile label="Open mandates" value={open.length} tone="gold" delta={<Delta c={{ cur: open.length, prev: openStart, delta: open.length - openStart, pct: openStart ? Math.round(((open.length - openStart) / openStart) * 100) : null }} neutral vs={vs} />} spark={openSpark} split={Math.max(1, Math.floor(openSpark.length / 2))} sub={`${idleN} idle · ${open.filter((x) => x.m.urgency === 'Critical').length} critical`} tip={tipOpen} sparkLabels={openLabels} />
        <StatTile label="Opened" value={opened.cmp.cur} tone="gold" delta={<Delta c={opened.cmp} vs={vs} />} spark={opened.spark} split={opened.split} sub={`vs ${opened.cmp.prev} in the previous ${vs}`} tip={tipOpened} sparkLabels={opened.labels} />
        <StatTile label="Filled" value={filled.cmp.cur} tone="green" delta={<Delta c={filled.cmp} vs={vs} />} spark={filled.spark} split={filled.split} sub={`vs ${filled.cmp.prev} in the previous ${vs}`} tip={tipFilled} sparkLabels={filled.labels} />
        <StatTile label="Avg time to fill" value={ttf.cur === null ? '—' : `${ttf.cur} d`} tone="blue" delta={ttf.cur !== null && ttf.prev !== null ? <Delta c={{ cur: ttf.cur, prev: ttf.prev, delta: ttf.cur - ttf.prev, pct: ttf.prev ? Math.round(((ttf.cur - ttf.prev) / ttf.prev) * 100) : null }} upIsGood={false} vs={vs} unit=" d" /> : undefined} sub={ttf.n ? `${ttf.n} filled in this period` : 'No mandate filled in this period'} tip={tipTtf} />
        <StatTile label="Candidates added" value={cands.cmp.cur} tone="blue" delta={<Delta c={cands.cmp} vs={vs} />} spark={cands.spark} split={cands.split} sub={`vs ${cands.cmp.prev} in the previous ${vs}`} tip={tipCands} sparkLabels={cands.labels} />
        <StatTile label="Offers" value={offers.cmp.cur} tone="gold" delta={<Delta c={offers.cmp} vs={vs} />} spark={offers.spark} split={offers.split} sub={`vs ${offers.cmp.prev} in the previous ${vs}`} tip={tipOffers} sparkLabels={offers.labels} />
        <StatTile label="Joinings" value={joins.cmp.cur} tone="green" delta={<Delta c={joins.cmp} vs={vs} />} spark={joins.spark} split={joins.split} sub={`vs ${joins.cmp.prev} in the previous ${vs}`} tip={tipJoins} sparkLabels={joins.labels} />
        <StatTile label="Needs attention" value={attention.length} tone={attention.length ? 'red' : 'green'} sub={attention.length ? 'listed worst-first below' : 'nothing stalled or overdue'} tip={tipAttention} />
      </div>

      <GroupTitle title="Trends" sub="what is going up or down" />
      <ChartCard title="Flow over time" sub={`${days <= 31 ? 'per day' : days <= 182 ? 'per week' : 'per 4 weeks'} · hover or use ← → to read any point · click a name to show or hide it`} wide empty={trendEmpty} emptyText="No mandates opened and no candidate movement in this period."
        table={{ head: ['Period', ...trend.map((t) => t.label)], rows: buckets.map((b, i) => [b.long, ...trend.map((t) => t.values[i])]) }}>
        <Trend buckets={buckets} series={trend} hidden={hidden} onToggle={toggle} ariaLabel="Mandates opened, candidates added, offers and joinings over time" />
      </ChartCard>

      <GroupTitle title="Portfolio" sub="click any slice, bar or tile to focus every chart on it" />
      <div className="viz-grid">
        <div className="c4"><ChartCard title="Mandate health" sub="every mandate is in exactly one state" empty={mixState.every((s) => s.value === 0)} emptyText="No mandates yet." table={{ head: ['State', 'Mandates'], rows: mixState.map((s) => [s.label, s.value]) }}>
          <Donut data={mixState} centerLabel="mandates" active={filter.state ?? null} onPick={(k) => pick('state', k)} ariaLabel="Mandates by state" /></ChartCard></div>
        <div className="c4"><ChartCard title="Priority × status" sub="how urgent work is progressing" empty={mixUrg.every((r) => r.total === 0)} emptyText="No mandates yet." table={{ head: ['Priority', ...STATE_META.map((s) => s.label)], rows: mixUrg.map((r) => [r.urgency, ...STATE_META.map((s) => r[s.key])]) }}>
          <HBars legend={stateLegend} active={filter.urgency ?? null} onPick={(k) => pick('urgency', k)} labelWidth={72} rows={mixUrg.map((r) => ({ key: r.urgency, label: r.urgency, value: r.total, stack: STATE_META.map((s) => ({ key: s.key, label: s.label, value: r[s.key], color: s.color })) }))} /></ChartCard></div>
        <div className="c4"><ChartCard title="Hiring level" sub="seniority of the roles" empty={levels.length === 0} emptyText="No mandates yet." table={{ head: ['Level', 'Mandates'], rows: levels.map((l) => [l.label, l.value]) }}>
          <HBars legend={stateLegend} active={filter.level ?? null} onPick={(k) => k !== '__other' && pick('level', k)} labelWidth={96} rows={toRows(levels)} /></ChartCard></div>

        <div className="c7"><ChartCard title="Where the work is" sub="tile size = how many · colour = how long they have been open (darker → older)" empty={treeItems.length === 0} emptyText="No mandates with a location yet."
          actions={<Seg value={metricKind} onChange={setMetricKind} options={[{ value: 'open', label: 'Open mandates' }, { value: 'candidates', label: 'Candidates' }]} />}
          table={{ head: ['Location', 'Open', 'Avg days open', 'Critical', `Idle ${inactivityDays}+ d`, 'Candidates', 'Joined'], rows: treeLocs.map((l) => [l.label, l.open, l.avgDays, l.critical, l.idle, l.candidates, l.joined]) }}>
          <Treemap items={treeItems} active={filter.location ?? null} onPick={(k) => pick('location', k)} valueLabel={metricKind === 'open' ? 'open mandates' : 'candidates'} rampLabels={['newer', 'older']} rampTip={<TipBody title="Colour = how old" def="The average number of days the open mandates in a place have been open."><TipRow value={`${Math.min(...treeLocs.map((l) => l.avgDays), 0)} d`} label="palest tile (newest)" /><TipRow value={`${maxAge} d`} label="brightest tile (oldest)" /></TipBody>} ariaLabel="Open mandates by location" /></ChartCard></div>
        <div className="c5"><ChartCard title="Location league" sub="ranked by open mandates" empty={locs.filter((l) => l.open > 0).length === 0} emptyText="No open mandates." >
          <HBars active={filter.location ?? null} onPick={(k) => pick('location', k)} labelWidth={96} rows={locs.filter((l) => l.open > 0).slice(0, 8).map((l) => ({ key: l.key, label: l.label, value: l.open, sub: `avg ${l.avgDays} d${l.critical ? ` · ${l.critical} critical` : ''}` }))} /></ChartCard></div>

        <div className="c6"><ChartCard title="Company-wise" sub="mandates per company, by status" empty={companies.length === 0} emptyText="No mandates yet." table={{ head: ['Company', 'Mandates', ...STATE_META.map((s) => s.label)], rows: companies.map((c) => [c.label, c.value, ...STATE_META.map((s) => c.stack.find((x) => x.key === s.key)?.value ?? 0)]) }}>
          <HBars legend={stateLegend} active={filter.company ?? null} onPick={(k) => k !== '__other' && pick('company', k)} labelWidth={130} rows={toRows(companies)} /></ChartCard></div>
        <div className="c6"><ChartCard title="Requirement aging" sub="open mandates: days since work started" actions={<Seg value={aging} onChange={setAging} options={[{ value: 'company', label: 'Company' }, { value: 'location', label: 'Location' }, { value: 'level', label: 'Level' }, { value: 'agency', label: 'Agency' }, { value: 'mandate', label: 'Mandate' }]} />}
          empty={ages.length === 0} emptyText="No open mandates." table={{ head: [aging, 'Open', 'Avg days', 'Oldest', '0–15', '16–30', '31–60', '60+'], rows: ages.map((a) => [a.label, a.count, a.avgDays, a.maxDays, a.b0, a.b16, a.b31, a.b61]) }}>
          <HBars legend={AGE.map((a) => ({ key: a.key, label: a.label, color: a.color }))} labelWidth={130} max={Math.max(1, ...ages.slice(0, 8).map((a) => a.count))}
            onPick={aging === 'company' || aging === 'location' || aging === 'level' ? (k) => pick(aging === 'company' ? 'company' : aging === 'location' ? 'location' : 'level', k) : undefined}
            active={aging === 'company' ? filter.company ?? null : aging === 'location' ? filter.location ?? null : aging === 'level' ? filter.level ?? null : null}
            rows={ages.slice(0, 8).map((a) => ({ key: agingKey(a.label), label: a.label, value: a.count, sub: `avg ${a.avgDays} d`, stack: AGE.map((x) => ({ key: x.key, label: x.label, value: a[x.key], color: x.color })) }))} /></ChartCard></div>
      </div>

      <GroupTitle title="Pipeline" sub="how candidates move and who delivers" />
      <div className="viz-grid">
        <div className="c6"><ChartCard title="Conversion funnel" sub={leak ? `Biggest leak: ${leak.from.label} → ${leak.to.label} (${leak.kept}% move on)` : 'ever reached each stage · % = moved on from the previous stage'} empty={funnelRows.length === 0 || funnelRows[0].reached === 0} emptyText="No candidates in a pipeline yet."
          table={{ head: ['Stage', 'Ever reached', 'There now', '% of previous'], rows: funnelRows.map((s) => [s.label, s.reached, s.current_count, s.pctOfPrev === null ? null : `${s.pctOfPrev}%`]) }}>
          <Funnel steps={funnelRows} leak={leak} onPick={sample ? undefined : (k) => nav(`/talent?stage=${k}`)} ariaLabel="Candidates who reached each stage" /></ChartCard></div>
        <div className="c6"><ChartCard title="Agency-wise delivery" sub="candidates by agency: submitted → selected → offered → joined" empty={ag.stats.length === 0} emptyText="No mandate is shared with an agency or consultant yet."
          table={{ head: ['Agency', 'Mandates', 'Submitted', 'Selected', 'Offered', 'Joined', 'Avg age (d)'], rows: ag.stats.map((s) => [s.agency, s.assigned, s.submitted, s.selected, s.offered, s.joined, s.avgAging]) }}>
          <Columns ariaLabel="Candidates by agency and outcome" onPick={sample ? undefined : (k) => { const s = ag.stats.find((x) => x.agencyId === k); if (s) nav(`/mandates?view=all&consultant=${encodeURIComponent(s.agency)}`); }}
            series={[{ key: 'submitted', label: 'Submitted', color: ENTITY.candidates }, { key: 'selected', label: 'Selected', color: ENTITY.selected }, { key: 'offered', label: 'Offered', color: ENTITY.offered }, { key: 'joined', label: 'Joined', color: ENTITY.joined }]}
            cats={ag.stats.map((s) => ({ key: s.agencyId, label: s.agency, sub: `${s.assigned} mandate${s.assigned === 1 ? '' : 's'}`, values: { submitted: s.submitted, selected: s.selected, offered: s.offered, joined: s.joined } }))} /></ChartCard></div>
      </div>

      <GroupTitle title="Activity" sub="what you actually did — recorded events only" />
      <div className="viz-grid">
        <div className="c7"><ChartCard title="Daily activity" sub="last 26 weeks · darker = more actions · not affected by the focus above" empty={data.activity.length === 0} emptyText="No recorded activity yet." table={{ head: ['Week starting', 'Actions'], rows: weeks.map((w) => [fmtDateShort(w.start), w.cells.reduce((s, c) => s + c.n, 0)]) }}>
          <Heat weeks={weeks} ariaLabel="Recruitment actions per day" /></ChartCard></div>
        <div className="c5"><ChartCard title="What the actions were" sub={`last ${vs} · ${actTl.total} in total`} empty={actTl.total === 0} emptyText="No recorded activity in this period." table={{ head: ['Type', 'Actions'], rows: actTl.byGroup.filter((g) => g.n > 0).map((g) => [g.label, g.n]) }}>
          <HBars labelWidth={120} rows={actTl.byGroup.filter((g) => g.n > 0).sort((a, b) => b.n - a.n).map((g) => ({ key: g.key, label: g.label, value: g.n }))} /></ChartCard></div>
      </div>

      <GroupTitle title="Act on it" />
      <Section title={<><Icon n="alert" /> Critical attention</>} sub="open mandates that need you now — worst first">
        {attention.length === 0 ? <div className="banner good">Nothing is stalled, overdue or empty. Every open mandate has recent activity.</div> :
          <div className="scroll-x"><table className="t"><thead><tr><th>Mandate</th><th>Priority</th><th>Why it needs attention</th><th className="num">Days open</th><th className="num">Idle</th><th className="num">Candidates</th></tr></thead>
            <tbody>{attention.map(({ mc, reasons }) => (
              <tr key={mc.m.id} className={sample ? '' : 'click'} tabIndex={0} onClick={() => drill(`/mandates/${mc.m.id}`)} {...tipProps(() => mandateTip(mc, reasons))}><td><b>{mc.m.title}</b><div className="tiny gold">{mc.m.company_name}</div></td><td>{urgencyChip(mc.m.urgency)}</td>
                <td className="small">{reasons.map((r) => <div key={r}>• {r}</div>)}</td><td className="num">{mc.clock.daysOpen}</td><td className="num">{mc.clock.idleDays}d</td><td className="num">{mc.m.candidate_total}</td></tr>))}</tbody></table></div>}
      </Section>
      <Section title="Upcoming joining tracker" sub="next 30 days" actions={<span className="chip gold" tabIndex={0} {...tipProps(() => <TipBody title="Upcoming joinings" def="Selected or offered candidates with a joining date in the next 30 days (or just passed, not yet joined)."><TipRow value={joiners.length} label="candidates" /></TipBody>)}>{joiners.length}</span>}><JoinersTable rows={joiners} stageLabel={stageLabel} readOnly={sample} /></Section>
    </div>
  );
}
