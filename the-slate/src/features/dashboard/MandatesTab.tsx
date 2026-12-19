import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { agencyStats, agingBy, criticalAttention, funnelSteps, mandateKpis, summarizeActivity, upcomingJoiners, type ActivityRangeKey, type AgingBy } from '../../domain/analytics';
import { activityGrid, bucketsFor, candidateNames, computeFunnel, countByBucket, eventDays, eventNames, foldStacks, locationStats, locKey, mandateInsights, mandateNames, scoped, stateMix, stateStacks, timeToFill, urgencyByState, funnelLeak, normKey, withStackNames, without, STATE_META, ACTIVE_STATES,
  type DashFilter, type Insight, type NameItem, type NamedStackRow, type RangeKey } from '../../domain/dash';
import { addDays, fmtDateShort } from '../../lib/time';
import { Icon, Seg, Section } from '../../ui/kit';
import { sortRows, type SortState } from '../../domain/listSort';
import { SortTh } from '../../ui/ListControls';
import { Columns, Delta, Donut, Funnel, Heat, HBars, StatTile, Trend, Treemap, ChartCard, TipBody, TipRow, tipProps, type BarRow, type TreeItem } from '../../ui/viz';
import { urgencyChip } from '../mandates/MandateCard';
import { ENTITY, GroupTitle, metric, PeriodTip, toggleDim } from './common';
import { TopRow } from './TopRow';
import type { DashCtx } from './useDash';

const ACT_RANGE: Record<RangeKey, ActivityRangeKey> = { '7d': '1w', '30d': '30d', '90d': '3m', '6m': '6m', '1y': '1y' };
const AGE = [{ key: 'b0', label: '0–15 days', color: '#8F7A2A' }, { key: 'b16', label: '16–30 days', color: '#BC9619' }, { key: 'b31', label: '31–60 days', color: '#E5C04F' }, { key: 'b61', label: '60+ days', color: 'var(--red)' }] as const;
const SERIES = [{ key: 'opened', label: 'Mandates opened' }, { key: 'candidates', label: 'Candidates added' }, { key: 'offered', label: 'Offers' }, { key: 'joined', label: 'Joinings' }, { key: 'rejected', label: 'Rejections' }, { key: 'selected', label: 'Selections' }] as const;

export function MandatesTab({ ctx, filter, setFilter }: { ctx: DashCtx; filter: DashFilter; setFilter: (f: DashFilter | ((p: DashFilter) => DashFilter)) => void }) {
  const nav = useNavigate(); const { data, mcs, today, tz, days, buckets, inactivityDays, stages, range } = ctx; const vs = `${days <= 31 ? `${days} days` : range === '90d' ? '3 months' : range === '6m' ? '6 months' : 'year'}`;
  const drill = (to: string) => nav(to);
  const [hidden, setHidden] = useState<Set<string>>(new Set(['selected', 'rejected'])); const [metricKind, setMetricKind] = useState<'open' | 'candidates'>('open'); const [aging, setAging] = useState<AgingBy>('company');
  const pick = (k: keyof DashFilter, v: string) => setFilter((f) => toggleDim(f, k, v));

  const full = useMemo(() => scoped(data, mcs, filter), [data, mcs, filter]);
  const ev = useMemo(() => eventDays(full, tz), [full, tz]);
  const view = (dim: keyof DashFilter) => scoped(data, mcs, without(filter, dim));
  const funnelRows = useMemo(() => funnelSteps(computeFunnel(stages, full.pipeline, full.flow)), [stages, full]);
  const locsAll = useMemo(() => locationStats(full.mcs, full.pipeline, inactivityDays), [full, inactivityDays]);
  const insights = useMemo(() => mandateInsights({ s: full, days: ev, today, windowDays: days, inactivityDays, locations: locsAll, funnel: funnelRows, tz }), [full, ev, today, days, inactivityDays, locsAll, funnelRows, tz]);
  const onInsight = (i: Insight) => { if (i.filter) setFilter((f) => ({ ...f, ...i.filter })); else if (i.href) drill(i.href); };

  // ---- headline tiles
  const filled = metric(ev.filled, today, days); const cands = metric(ev.candidates, today, days); const offers = metric(ev.offered, today, days); const joins = metric(ev.joined, today, days);
  const ttf = useMemo(() => timeToFill(full.mcs, today, days, tz), [full.mcs, today, days, tz]);
  // Total = every mandate. Each has exactly one received day (clamped to today so a later-dated one is still counted, not lost). Active = every mandate whose STATUS is active (on track + idle + overdue); health is shown beside it, never instead of it.
  const received = ev.opened.map((d) => (d > today ? today : d)); const totalAt = (d: string) => received.filter((x) => x <= d).length;
  const winStart = buckets[0].from; const total = full.mcs.length; const totalStart = totalAt(addDays(winStart, -1)); const kp = mandateKpis(full.mcs); const activeN = kp.active;
  const sb2 = bucketsFor(today, days * 2); const totalSpark = sb2.map((b) => totalAt(b.to)); const totalLabels = sb2.map((b) => `Total at the end of ${b.long}`);
  const [asort, setAsort] = useState<SortState<'mandate' | 'priority' | 'days' | 'idle' | 'candidates'> | null>(null); // click a heading of the attention table to sort it
  const attentionAll = useMemo(() => criticalAttention(full.mcs, { inactivityDays }), [full.mcs, inactivityDays]); const attention = attentionAll.slice(0, 8); // the tile counts them all; the table lists the worst 8


  // ---- what each number is made of (shown on hover)
  const states = stateMix(full.mcs); const later = ev.opened.filter((d) => d > today).length;
  const healthParts = [[kp.onTrack, 'on track'], [kp.idle, 'idle'], [kp.overdue, 'overdue']] as const; const activeSub = healthParts.filter(([n]) => n > 0).map(([n, l]) => `${n} ${l}`).join(' · ');
  const statusMix = [{ n: kp.active, label: 'Active', color: 'var(--green)' }, { n: kp.onHold, label: 'On hold', color: 'var(--info)' }, { n: kp.closed, label: 'Closed (filled or cancelled)', color: 'var(--viz-other)' }];
  const tipTotal = (
    <TipBody title="Total mandates" def="Every mandate you have, whatever its status. Total = Active + On hold + Closed.">
      {statusMix.map((x) => <TipRow key={x.label} color={x.color} value={x.n} label={x.label} />)}
      <TipRow value={totalStart} label={`already existed at the start of the period (${fmtDateShort(winStart)})`} />
      {later > 0 && <TipRow value={later} label="have a received date after today" />}
    </TipBody>);
  const tipActive = (
    <TipBody title="Active mandates" def={`Mandates whose status is Active — not on hold, not closed. Their health is shown below: on track, idle (no meaningful activity for ${inactivityDays}+ days) or overdue (past the target close date). Active = On track + Idle + Overdue.`}>
      {states.filter((x) => ACTIVE_STATES.includes(x.key)).map((x) => <TipRow key={x.key} color={x.color} value={x.value} label={x.label} hot={x.key === 'active'} />)}
      <TipRow value={activeN} label="active mandates" /><TipRow value={kp.onHold} label="on hold (not counted as active)" /><TipRow value={kp.closed} label="closed (not counted as active)" />
    </TipBody>);
  const tipFilled = <PeriodTip title="Filled" def="Mandates closed as filled in the period." cmp={filled.cmp} today={today} days={days} />;
  const tipTtf = (
    <TipBody title="Average time to fill" def="Days from the work-start date (or received date) to the day the mandate closed, for mandates filled in the period.">
      <TipRow value={ttf.cur === null ? '—' : `${ttf.cur} d`} label={`this period · ${ttf.n} filled`} /><TipRow value={ttf.prev === null ? '—' : `${ttf.prev} d`} label="previous period" />
    </TipBody>);
  const tipCands = <PeriodTip title="Candidates added" def="Candidates attached to a mandate in the period (one person on two mandates counts twice)." cmp={cands.cmp} today={today} days={days} />;
  const tipOffers = <PeriodTip title="Offers" def="Candidates moved to Offered in the period." cmp={offers.cmp} today={today} days={days} />;
  const tipJoins = <PeriodTip title="Joinings" def="Candidates recorded as joined in the period." cmp={joins.cmp} today={today} days={days} />;
  const tipAttention = (
    <TipBody title="Needs attention" def={`Open mandates that are overdue, idle, empty, nearing close or open a long time — worst first. ${attentionAll.length} in all${attentionAll.length > 6 ? '; the six worst are named here' : ''}.`}>
      {attention.slice(0, 6).map(({ mc, reasons }) => <TipRow key={mc.m.id} value={mc.m.urgency} label={`${mc.m.title}${mc.m.company_name ? ` — ${mc.m.company_name}` : ''}`} sub={reasons[0]} />)}
      {attention.length === 0 && <div className="tip-sub">Nothing is stalled, overdue or empty.</div>}
    </TipBody>);


  const mandateTip = (mc: (typeof attention)[number]['mc'], reasons: string[]) => { const m = mc.m, c = mc.clock; return (
    <TipBody title={m.title} def={[m.company_name, m.location].filter(Boolean).join(' · ') || undefined}>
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
  const trendNames = (k: string, i: number) => eventNames(full, k as never, buckets[i].from, buckets[i].to, tz);
  const toggle = (k: string) => setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  // ---- mixes (each chart ignores its own dimension so you can always switch)
  // Every number below also carries the role titles behind it, listed on hover.
  const sv = view('state'); const mixState = stateMix(sv.mcs).map((x) => ({ ...x, items: mandateNames(sv.mcs.filter((c) => c.clock.state === x.key)) }));
  const uv = view('urgency'); const mixUrg = urgencyByState(uv.mcs).map((r) => { const mine = uv.mcs.filter((c) => c.m.urgency === r.urgency); return { ...r, items: mandateNames(mine), segItems: Object.fromEntries(STATE_META.map((x) => [x.key, mandateNames(mine.filter((c) => c.clock.state === x.key))])) as Record<string, NameItem[]> }; });
  const lvl = view('level'); const levels = withStackNames(foldStacks(stateStacks(lvl.mcs, (m) => m.level, '(no level)'), 7), lvl.mcs, (m) => m.level, '(no level)');
  const cpv = view('company'); const companies = withStackNames(foldStacks(stateStacks(cpv.mcs, (m) => m.company_name, '(no company)'), 8), cpv.mcs, (m) => m.company_name, '(no company)', false);
  const lv = view('location'); const locs = useMemo(() => locationStats(lv.mcs, lv.pipeline, inactivityDays), [lv.mcs, lv.pipeline, inactivityDays]);
  const treeLocs = locs.filter((l) => (metricKind === 'open' ? l.open : l.candidates) > 0); const maxAge = Math.max(1, ...treeLocs.map((l) => l.avgDays));
  const locOf = new Map(lv.mcs.map((x) => [x.m.id, locKey(x.m.location)]));
  const openAt = (key: string) => mandateNames(lv.mcs.filter((x) => x.clock.state !== 'closed' && locKey(x.m.location) === key));
  const peopleAt = (key: string) => candidateNames(lv.pipeline.filter((p) => (locOf.get(p.mandate_id) ?? locKey(p.mandate_location)) === key));
  const treeItems: TreeItem[] = treeLocs.map((l) => ({ key: l.key, label: l.label, value: metricKind === 'open' ? l.open : l.candidates, intensity: l.avgDays / maxAge, badge: `avg ${l.avgDays} d open`, items: metricKind === 'open' ? openAt(l.key) : peopleAt(l.key),
    detail: <><TipRow value={l.avgDays} label="days open on average" /><TipRow value={l.critical} label="critical" /><TipRow value={l.idle} label={`idle ${inactivityDays}+ days`} /><TipRow value={l.candidates} label="candidates" sub={`${l.joined} joined`} /></> }));
  const av = view(aging === 'company' ? 'company' : aging === 'location' ? 'location' : aging === 'level' ? 'level' : 'state');
  const ages = useMemo(() => agingBy(av.mcs, aging, data.links, data.agencies), [av.mcs, aging, data.links, data.agencies]);
  const agingKey = (label: string) => (aging === 'company' ? normKey(label === '(no company)' ? null : label, '(no company)') : aging === 'location' ? normKey(label === '(no location)' ? null : label, '(no location)') : normKey(label === '(no level)' ? null : label, '(no level)'));
  const ageBand = (d: number) => (d <= 15 ? 'b0' : d <= 30 ? 'b16' : d <= 60 ? 'b31' : 'b61');
  const agedNames = (rows: { text: string; sub?: string; days: number }[], dropCompany: boolean): NameItem[] => rows.map((d) => ({ text: d.text, sub: dropCompany ? `${d.days} d` : [d.sub, `${d.days} d`].filter(Boolean).join(' · ') }));
  const ag = useMemo(() => agencyStats(full.mcs, data.links, data.agencies, full.pipeline), [full, data.links, data.agencies]);
  const joiners = useMemo(() => upcomingJoiners(full.pipeline, today, 30, ctx.joiningAlertDays), [full.pipeline, today, ctx.joiningAlertDays]);
  const actTl = useMemo(() => summarizeActivity(data.activity, today, ACT_RANGE[range]), [data.activity, today, range]);
  const weeks = useMemo(() => activityGrid(data.activity, today, 26), [data.activity, today]);
  const stageLabel = (key: string) => ctx.cfg.allStages.find((s) => s.key === key)?.label ?? key;
  const leak = funnelLeak(funnelRows);
  const stateLegend = STATE_META.map((s) => ({ key: s.key, label: s.label, color: s.color }));

  const toRows = (rows: NamedStackRow[]): BarRow[] => rows.map((r) => ({ key: r.key, label: r.label, value: r.value, items: r.items, stack: r.stack }));
  return (
    <div className="stack" style={{ gap: 16 }}>
      <TopRow joiners={joiners} stageLabel={stageLabel} insights={insights} onInsight={onInsight} vs={vs} joinersTitle="Upcoming joining tracker" />

      <div className="stat-tiles" aria-label="Headline numbers">
        <StatTile label="Total mandates" value={total} tone="gold" delta={<Delta c={{ cur: total, prev: totalStart, delta: total - totalStart, pct: totalStart ? Math.round(((total - totalStart) / totalStart) * 100) : null }} neutral vs={vs} />} spark={totalSpark} split={Math.floor(totalSpark.length / 2)} sparkLabels={totalLabels} sub={`${kp.active} active · ${kp.onHold} on hold · ${kp.closed} closed`} tip={tipTotal} />
        <StatTile label="Active mandates" value={activeN} tone="green" sub={total === 0 ? 'no mandates yet' : activeN === 0 ? 'none active right now' : activeSub} tip={tipActive} />
        <StatTile label="Filled" value={filled.cmp.cur} tone="green" delta={<Delta c={filled.cmp} vs={vs} />} spark={filled.spark} split={filled.split} sub={`vs ${filled.cmp.prev} in the previous ${vs}`} tip={tipFilled} sparkLabels={filled.labels} />
        <StatTile label="Avg time to fill" value={ttf.cur === null ? '—' : `${ttf.cur} d`} tone="blue" delta={ttf.cur !== null && ttf.prev !== null ? <Delta c={{ cur: ttf.cur, prev: ttf.prev, delta: ttf.cur - ttf.prev, pct: ttf.prev ? Math.round(((ttf.cur - ttf.prev) / ttf.prev) * 100) : null }} upIsGood={false} vs={vs} unit=" d" /> : undefined} sub={ttf.n ? `${ttf.n} filled in this period` : 'No mandate filled in this period'} tip={tipTtf} />
        <StatTile label="Candidates added" value={cands.cmp.cur} tone="blue" delta={<Delta c={cands.cmp} vs={vs} />} spark={cands.spark} split={cands.split} sub={`vs ${cands.cmp.prev} in the previous ${vs}`} tip={tipCands} sparkLabels={cands.labels} />
        <StatTile label="Offers" value={offers.cmp.cur} tone="gold" delta={<Delta c={offers.cmp} vs={vs} />} spark={offers.spark} split={offers.split} sub={`vs ${offers.cmp.prev} in the previous ${vs}`} tip={tipOffers} sparkLabels={offers.labels} />
        <StatTile label="Joinings" value={joins.cmp.cur} tone="green" delta={<Delta c={joins.cmp} vs={vs} />} spark={joins.spark} split={joins.split} sub={`vs ${joins.cmp.prev} in the previous ${vs}`} tip={tipJoins} sparkLabels={joins.labels} />
        <StatTile label="Needs attention" value={attentionAll.length} tone={attentionAll.length ? 'red' : 'green'} sub={attentionAll.length ? (attentionAll.length > attention.length ? `worst ${attention.length} listed below` : 'listed worst-first below') : 'nothing stalled or overdue'} tip={tipAttention} />
      </div>

      <GroupTitle title="Trends" sub="what is going up or down" />
      <ChartCard title="Flow over time" sub={`${days <= 31 ? 'per day' : days <= 182 ? 'per week' : 'per 4 weeks'} · hover or use ← → to read any point · click a name to show or hide it`} wide empty={trendEmpty} emptyText="No mandates opened and no candidate movement in this period."
        table={{ head: ['Period', ...trend.map((t) => t.label)], rows: buckets.map((b, i) => [b.long, ...trend.map((t) => t.values[i])]) }}>
        <Trend buckets={buckets} series={trend} hidden={hidden} onToggle={toggle} itemsAt={trendNames} itemsLabel="Names" ariaLabel="Mandates opened, candidates added, offers and joinings over time" />
      </ChartCard>

      <GroupTitle title="Portfolio" sub="click any slice, bar or tile to focus every chart on it" />
      <div className="viz-grid">
        <div className="c4"><ChartCard title="Mandate health" sub="every mandate in one group, most serious first · Active = On track + Idle + Overdue" empty={mixState.every((s) => s.value === 0)} emptyText="No mandates yet." table={{ head: ['Health', 'Mandates'], rows: mixState.map((s) => [s.label, s.value]) }}>
          <Donut data={mixState} centerLabel="mandates" itemsLabel="Roles" active={filter.state ?? null} onPick={(k) => pick('state', k)} ariaLabel="Mandates by health" /></ChartCard></div>
        <div className="c4"><ChartCard title="Priority × health" sub="how urgent work is progressing" empty={mixUrg.every((r) => r.total === 0)} emptyText="No mandates yet." table={{ head: ['Priority', ...STATE_META.map((s) => s.label)], rows: mixUrg.map((r) => [r.urgency, ...STATE_META.map((s) => r[s.key])]) }}>
          <HBars legend={stateLegend} itemsLabel="Roles" active={filter.urgency ?? null} onPick={(k) => pick('urgency', k)} labelWidth={72} rows={mixUrg.map((r) => ({ key: r.urgency, label: r.urgency, value: r.total, items: r.items, stack: STATE_META.map((s) => ({ key: s.key, label: s.label, value: r[s.key], color: s.color, items: r.segItems[s.key] })) }))} /></ChartCard></div>
        <div className="c4"><ChartCard title="Hiring level" sub="read from the job title" empty={levels.length === 0} emptyText="No mandates yet." table={{ head: ['Level', 'Mandates'], rows: levels.map((l) => [l.label, l.value]) }}>
          <HBars legend={stateLegend} itemsLabel="Roles" active={filter.level ?? null} onPick={(k) => k !== '__other' && pick('level', k)} labelWidth={96} rows={toRows(levels)} /></ChartCard></div>

        <div className="c7"><ChartCard title="Where the work is" sub="tile size = how many · colour = how long they have been open (darker → older)" empty={treeItems.length === 0} emptyText="No mandates with a location yet."
          actions={<Seg value={metricKind} onChange={setMetricKind} options={[{ value: 'open', label: 'Open mandates' }, { value: 'candidates', label: 'Candidates' }]} />}
          table={{ head: ['Location', 'Open', 'Avg days open', 'Critical', `Idle ${inactivityDays}+ d`, 'Candidates', 'Joined'], rows: treeLocs.map((l) => [l.label, l.open, l.avgDays, l.critical, l.idle, l.candidates, l.joined]) }}>
          <Treemap items={treeItems} active={filter.location ?? null} onPick={(k) => pick('location', k)} itemsLabel={metricKind === 'open' ? 'Roles' : 'Candidates'} valueLabel={metricKind === 'open' ? 'open mandates' : 'candidates'} rampLabels={['newer', 'older']} rampTip={<TipBody title="Colour = how old" def="The average number of days the open mandates in a place have been open."><TipRow value={`${Math.min(...treeLocs.map((l) => l.avgDays), 0)} d`} label="palest tile (newest)" /><TipRow value={`${maxAge} d`} label="brightest tile (oldest)" /></TipBody>} ariaLabel="Open mandates by location" /></ChartCard></div>
        <div className="c5"><ChartCard title="Location league" sub="ranked by open mandates" empty={locs.filter((l) => l.open > 0).length === 0} emptyText="No open mandates." >
          <HBars itemsLabel="Roles" active={filter.location ?? null} onPick={(k) => pick('location', k)} labelWidth={96} rows={locs.filter((l) => l.open > 0).slice(0, 8).map((l) => ({ key: l.key, label: l.label, value: l.open, items: openAt(l.key), sub: `avg ${l.avgDays} d${l.critical ? ` · ${l.critical} critical` : ''}` }))} /></ChartCard></div>

        <div className="c6"><ChartCard title="Company-wise" sub="mandates per company, by health" empty={companies.length === 0} emptyText="No mandates yet." table={{ head: ['Company', 'Mandates', ...STATE_META.map((s) => s.label)], rows: companies.map((c) => [c.label, c.value, ...STATE_META.map((s) => c.stack.find((x) => x.key === s.key)?.value ?? 0)]) }}>
          <HBars legend={stateLegend} itemsLabel="Roles" active={filter.company ?? null} onPick={(k) => k !== '__other' && pick('company', k)} labelWidth={130} rows={toRows(companies)} /></ChartCard></div>
        <div className="c6"><ChartCard title="Requirement aging" sub="open mandates: days open — from the work start date, else the date received" actions={<Seg value={aging} onChange={setAging} options={[{ value: 'company', label: 'Company' }, { value: 'location', label: 'Location' }, { value: 'level', label: 'Level' }, { value: 'agency', label: 'Agency' }, { value: 'mandate', label: 'Mandate' }]} />}
          empty={ages.length === 0} emptyText="No open mandates." table={{ head: [aging, 'Open', 'Avg days', 'Oldest', '0–15', '16–30', '31–60', '60+'], rows: ages.map((a) => [a.label, a.count, a.avgDays, a.maxDays, a.b0, a.b16, a.b31, a.b61]) }}>
          <HBars itemsLabel="Roles" legend={AGE.map((a) => ({ key: a.key, label: a.label, color: a.color }))} labelWidth={130} max={Math.max(1, ...ages.slice(0, 8).map((a) => a.count))}
            onPick={aging === 'company' || aging === 'location' || aging === 'level' ? (k) => pick(aging === 'company' ? 'company' : aging === 'location' ? 'location' : 'level', k) : undefined}
            active={aging === 'company' ? filter.company ?? null : aging === 'location' ? filter.location ?? null : aging === 'level' ? filter.level ?? null : null}
            rows={ages.slice(0, 8).map((a) => ({ key: agingKey(a.label), label: a.label, value: a.count, sub: `avg ${a.avgDays} d`, items: agedNames(a.mandates, aging === 'company'), stack: AGE.map((x) => ({ key: x.key, label: x.label, value: a[x.key], color: x.color, items: agedNames(a.mandates.filter((d) => ageBand(d.days) === x.key), aging === 'company') })) }))} /></ChartCard></div>
      </div>

      <GroupTitle title="Pipeline" sub="how candidates move and who delivers" />
      <div className="viz-grid">
        <div className="c6"><ChartCard title="Conversion funnel" sub={leak ? `Biggest leak: ${leak.from.label} → ${leak.to.label} (${leak.kept}% move on)` : 'ever reached each stage · % = moved on from the previous stage'} empty={funnelRows.length === 0 || funnelRows[0].reached === 0} emptyText="No candidates in a pipeline yet."
          table={{ head: ['Stage', 'Ever reached', 'There now', '% of previous'], rows: funnelRows.map((s) => [s.label, s.reached, s.current_count, s.pctOfPrev === null ? null : `${s.pctOfPrev}%`]) }}>
          <Funnel steps={funnelRows} leak={leak} onPick={(k) => nav(`/talent?stage=${k}`)} ariaLabel="Candidates who reached each stage" /></ChartCard></div>
        <div className="c6"><ChartCard title="Agency-wise delivery" sub="candidates by agency: submitted → selected → offered → joined" empty={ag.stats.length === 0} emptyText="No mandate is shared with an agency or consultant yet."
          table={{ head: ['Agency', 'Mandates', 'Submitted', 'Selected', 'Offered', 'Joined', 'Avg age (d)'], rows: ag.stats.map((s) => [s.agency, s.assigned, s.submitted, s.selected, s.offered, s.joined, s.avgAging]) }}>
          <Columns ariaLabel="Candidates by agency and outcome" onPick={(k) => { const s = ag.stats.find((x) => x.agencyId === k); if (s) nav(`/mandates?view=all&consultant=${encodeURIComponent(s.agency)}`); }}
            series={[{ key: 'submitted', label: 'Submitted', color: ENTITY.candidates }, { key: 'selected', label: 'Selected', color: ENTITY.selected }, { key: 'offered', label: 'Offered', color: ENTITY.offered }, { key: 'joined', label: 'Joined', color: ENTITY.joined }]}
            itemsLabel="Mandates" cats={ag.stats.map((s) => ({ key: s.agencyId, label: s.agency, sub: `${s.assigned} mandate${s.assigned === 1 ? '' : 's'}`, items: mandateNames(full.mcs.filter((c) => data.links.some((l) => l.agency_id === s.agencyId && l.mandate_id === c.m.id))), values: { submitted: s.submitted, selected: s.selected, offered: s.offered, joined: s.joined } }))} /></ChartCard></div>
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
          <div className="scroll-x"><table className="t"><thead><tr><SortTh label="Mandate" k="mandate" sort={asort} onSort={setAsort} /><SortTh label="Priority" k="priority" sort={asort} onSort={setAsort} firstDir="desc" /><th>Why it needs attention</th><SortTh label="Days open" k="days" sort={asort} onSort={setAsort} firstDir="desc" className="num" /><SortTh label="Idle" k="idle" sort={asort} onSort={setAsort} firstDir="desc" className="num" /><SortTh label="Candidates" k="candidates" sort={asort} onSort={setAsort} firstDir="desc" className="num" /></tr></thead>
            <tbody>{sortRows(attention, { mandate: (a) => a.mc.m.title, priority: (a) => ({ Critical: 4, High: 3, Medium: 2, Low: 1 } as Record<string, number>)[a.mc.m.urgency], days: (a) => a.mc.clock.daysOpen, idle: (a) => a.mc.clock.idleDays, candidates: (a) => a.mc.m.candidate_total }, asort).map(({ mc, reasons }) => (
              <tr key={mc.m.id} className="click" tabIndex={0} onClick={() => drill(`/mandates/${mc.m.id}`)} {...tipProps(() => mandateTip(mc, reasons))}><td><b>{mc.m.title}</b><div className="tiny gold">{mc.m.company_name}</div></td><td>{urgencyChip(mc.m.urgency)}</td>
                <td className="small">{reasons.map((r) => <div key={r}>• {r}</div>)}</td><td className="num">{mc.clock.daysOpen}</td><td className="num">{mc.clock.idleDays}d</td><td className="num">{mc.m.candidate_total}</td></tr>))}</tbody></table></div>}
      </Section>
    </div>
  );
}
