import { describe, expect, it } from 'vitest';
import { funnelSteps, withClocks, type FunnelRow } from './analytics';
import { foldStacks, stateStacks, without, activityGrid, bucketsFor, computeFunnel, candidateInsights, candidateLocationStats, candidateStatusMix, compareWindows, countBy, countByBucket, eventDays, filterMandates, foldTop, funnelLeak, hasFilter,
  locKey, locationStats, mandateInsights, rangeDays, scoped, sourceStats, stateMix, timeToFill, urgencyByState, type DashData, type FlowEvent } from './dash';
import { mandate, pipeline, TODAY } from './fixtures';
import { richDashData } from './dashFixture';
import type { ConfigOption } from './types';

const stg = (key: string, sort_order: number, kind = 'progress'): ConfigOption => ({ id: key, kind: 'pipeline_stage', key, label: key.toUpperCase(), sort_order, active: true, meta: { kind: kind as never, funnel: true } });
const STAGES = [stg('sourced', 10), stg('contacted', 20), stg('interested', 30), stg('discovery', 40), stg('shared', 50), stg('shortlisted', 60), stg('r1', 70), stg('r2', 80), stg('final', 90), stg('selected', 100, 'selected'), stg('offered', 110, 'offered'), stg('joined', 120, 'joined')];
const clocks = (ms: ReturnType<typeof mandate>[]) => withClocks(ms, { today: TODAY, tz: 'Asia/Kolkata', inactivityDays: 5, nearCloseDays: 7 });
const empty = (o: Partial<DashData> = {}): DashData => ({ mandates: [], pipeline: [], flow: [], links: [], agencies: [], activity: [], ...o });

describe('periods', () => {
  it('buckets are contiguous, complete and end today', () => {
    for (const days of [7, 30, 91, 182, 364]) {
      const b = bucketsFor(TODAY, days); expect(b[b.length - 1].to).toBe(TODAY);
      for (let i = 1; i < b.length; i++) { const next = new Date(b[i].from + 'T00:00:00Z').getTime() - new Date(b[i - 1].to + 'T00:00:00Z').getTime(); expect(next).toBe(86_400_000); }
    }
    expect(bucketsFor(TODAY, 30)).toHaveLength(30); expect(bucketsFor(TODAY, 91)).toHaveLength(13); expect(bucketsFor(TODAY, 364)).toHaveLength(13);
  });
  it('counts every event once, and ignores events outside the window', () => {
    const b = bucketsFor(TODAY, 7); const n = countByBucket(['2026-11-28', '2026-11-28', '2026-11-22', '2026-11-21'], b);
    expect(n.reduce((s, x) => s + x, 0)).toBe(3); expect(n[n.length - 1]).toBe(2); expect(n[0]).toBe(1);
  });
  it('compares this window with the one before it', () => {
    const d = ['2026-11-27', '2026-11-26', '2026-11-25', '2026-11-18', '2026-11-17'];
    expect(compareWindows(d, TODAY, 7)).toEqual({ cur: 3, prev: 2, delta: 1, pct: 50 });
    expect(compareWindows(['2026-11-27'], TODAY, 7).pct).toBeNull(); // nothing before: a percentage would be meaningless
    expect(compareWindows([], TODAY, 7)).toEqual({ cur: 0, prev: 0, delta: 0, pct: 0 });
    expect(compareWindows(['2026-11-10'], TODAY, 7).cur).toBe(0);
  });
  it('knows its ranges', () => { expect(rangeDays('30d')).toBe(30); expect(rangeDays('1y')).toBe(364); });
});

describe('cross-filtering', () => {
  const ms = [mandate({ id: 'a', location: 'Mumbai', urgency: 'Critical', company_name: 'X' }), mandate({ id: 'b', location: ' mumbai ', company_name: 'Y' }), mandate({ id: 'c', location: 'Pune', status: 'closed', closed_at: '2026-11-20T05:00:00Z', close_outcome: 'filled' })];
  const mcs = clocks(ms);
  it('matches locations case-insensitively', () => { expect(filterMandates(mcs, { location: locKey('Mumbai') }).map((x) => x.m.id)).toEqual(['a', 'b']); });
  it('filters candidates by status and source, and their events with them', () => {
    const data = empty({ mandates: ms, pipeline: [pipeline({ mandate_id: 'a', candidate_id: 'p1', association_id: '1', status: 'joined', source: 'Naukri' }), pipeline({ mandate_id: 'a', candidate_id: 'p2', association_id: '2', status: 'active', source: 'LinkedIn' })],
      flow: ['p1', 'p2'].map((c) => ({ day: TODAY, from_stage: null, to_stage: 'sourced', to_status: 'active' as const, mandate_id: 'a', candidate_id: c, stage_move: false })) });
    const s = scoped(data, mcs, { status: 'joined' }); expect(s.pipeline.map((p) => p.candidate_id)).toEqual(['p1']); expect(s.flow.map((e) => e.candidate_id)).toEqual(['p1']); expect(s.mcs).toHaveLength(3);
    expect(scoped(data, mcs, { source: 'linkedin' }).pipeline.map((p) => p.candidate_id)).toEqual(['p2']);
  });
  it('a chart can ignore its own dimension', () => { expect(without({ location: 'pune', urgency: 'High' }, 'location')).toEqual({ location: undefined, urgency: 'High' }); expect(hasFilter(without({ location: 'pune' }, 'location'))).toBe(false); });
  it('combines filters', () => { expect(filterMandates(mcs, { location: 'mumbai', urgency: 'Critical' }).map((x) => x.m.id)).toEqual(['a']); expect(filterMandates(mcs, { state: 'closed' }).map((x) => x.m.id)).toEqual(['c']); });
  it('keeps only candidates and events of the surviving mandates', () => {
    const data = empty({ mandates: ms, pipeline: [pipeline({ mandate_id: 'a', association_id: '1' }), pipeline({ mandate_id: 'c', association_id: '2' })], flow: [{ day: TODAY, from_stage: null, to_stage: 'offered', to_status: 'offered', mandate_id: 'a', candidate_id: 'x', stage_move: false }, { day: TODAY, from_stage: null, to_stage: 'offered', to_status: 'offered', mandate_id: 'c', candidate_id: 'y', stage_move: false }] });
    const s = scoped(data, mcs, { location: 'mumbai' }); expect(s.mcs).toHaveLength(2); expect(s.pipeline.map((p) => p.mandate_id)).toEqual(['a']); expect(s.flow).toHaveLength(1);
    expect(scoped(data, mcs, {}).pipeline).toHaveLength(2); expect(hasFilter({})).toBe(false); expect(hasFilter({ state: 'active' })).toBe(true);
  });
});

describe('event streams', () => {
  it('classifies events by what happened and when', () => {
    const mcs = clocks([mandate({ id: 'a', received_on: '2026-11-01' }), mandate({ id: 'b', received_on: '2026-10-01', status: 'closed', closed_at: '2026-11-20T05:00:00Z', close_outcome: 'filled' }), mandate({ id: 'c', status: 'cancelled', closed_at: '2026-11-21T05:00:00Z', close_outcome: 'cancelled' })]);
    const ev = (day: string, to_status: FlowEvent['to_status'], candidate_id: string, stage_move: boolean): FlowEvent => ({ day, from_stage: null, to_stage: to_status, to_status, mandate_id: 'a', candidate_id, stage_move });
    const flow: FlowEvent[] = [ev('2026-11-25', 'offered', 'p', false), ev('2026-11-24', 'active', 'p', true), ev('2026-11-26', 'rejected', 'q', false)];
    const e = eventDays({ mcs, pipeline: [pipeline({ added_at: '2026-11-05T05:00:00Z' })], flow }, 'Asia/Kolkata');
    expect(e.opened).toHaveLength(3); expect(e.filled).toEqual(['2026-11-20']); expect(e.cancelled).toEqual(['2026-11-21']); expect(e.candidates).toEqual(['2026-11-05']);
    expect(e.offered).toEqual(['2026-11-25']); expect(e.rejected).toEqual(['2026-11-26']); expect(e.moves).toEqual(['2026-11-24']);
  });
  it('time to fill compares the two windows', () => {
    const f = (id: string, start: string, closed: string) => mandate({ id, started_on: start, received_on: start, status: 'closed', closed_at: `${closed}T05:00:00Z`, close_outcome: 'filled' });
    const t = timeToFill(clocks([f('a', '2026-11-01', '2026-11-21'), f('b', '2026-11-05', '2026-11-25'), f('c', '2026-08-21', '2026-10-20')]), TODAY, 30, 'Asia/Kolkata');
    expect(t.cur).toBe(20); expect(t.n).toBe(2); expect(t.prev).toBe(60);
    expect(timeToFill([], TODAY, 30).cur).toBeNull();
  });
});

describe('mixes and rankings', () => {
  it('state mix covers every mandate exactly once', () => {
    const mcs = clocks([mandate({ id: 'a' }), mandate({ id: 'b', status: 'on_hold' }), mandate({ id: 'c', status: 'closed', closed_at: '2026-11-20T05:00:00Z', close_outcome: 'filled' }), mandate({ id: 'd', target_close: '2026-11-01' })]);
    const mix = stateMix(mcs); expect(mix.reduce((s, x) => s + x.value, 0)).toBe(4); expect(mix.find((x) => x.key === 'on_hold')!.value).toBe(1); expect(mix.find((x) => x.key === 'overdue')!.value).toBe(1);
    expect(urgencyByState(mcs).reduce((s, r) => s + r.total, 0)).toBe(4);
  });
  it('merges spellings of the same place and ranks by open mandates', () => {
    const mcs = clocks([mandate({ id: 'a', location: 'Mumbai' }), mandate({ id: 'b', location: 'mumbai ' }), mandate({ id: 'c', location: 'Pune', urgency: 'Critical' }), mandate({ id: 'd', location: null })]);
    const l = locationStats(mcs, [pipeline({ mandate_id: 'a', mandate_location: 'Mumbai', association_id: '1' }), pipeline({ mandate_id: 'a', mandate_location: 'Mumbai', association_id: '2', status: 'joined' })], 5);
    expect(l[0]).toMatchObject({ label: 'Mumbai', open: 2, candidates: 2, joined: 1 }); expect(l.find((x) => x.label === 'Pune')).toMatchObject({ critical: 1 }); expect(l.map((x) => x.label)).toContain('(no location)');
  });
  it('counts candidate locations once per person', () => {
    const rows = [pipeline({ candidate_id: 'p1', association_id: '1', current_location: 'Pune', status: 'active' }), pipeline({ candidate_id: 'p1', association_id: '2', current_location: 'Pune', status: 'joined' }), pipeline({ candidate_id: 'p2', association_id: '3', current_location: 'Pune ' })];
    expect(candidateLocationStats(rows)).toEqual([{ key: 'pune', label: 'Pune', people: 2, advanced: 1, joined: 1 }]);
  });
  it('source quality shows volume vs outcome', () => {
    const rows = [...Array.from({ length: 6 }, (_, i) => pipeline({ association_id: `n${i}`, source: 'Naukri' })), pipeline({ association_id: 'l1', source: 'LinkedIn', status: 'joined' }), pipeline({ association_id: 'l2', source: 'LinkedIn', status: 'offered' })];
    const s = sourceStats(rows); expect(s[0]).toMatchObject({ source: 'Naukri', candidates: 6, shareOfCandidates: 75, joined: 0, shareOfJoiners: 0 });
    expect(s[1]).toMatchObject({ source: 'LinkedIn', joined: 1, shareOfJoiners: 100, joinRate: 50, advanced: 2 });
  });
  it('counts and folds the tail into one grey "Other" row', () => {
    const rows = countBy(['a', 'b', 'b', 'c', 'c', 'c', 'd', 'e'].map((v) => ({ v })), (r) => r.v); expect(rows[0]).toMatchObject({ label: 'c', value: 3 });
    const f = foldTop(rows, 3); expect(f).toHaveLength(3); expect(f[2]).toMatchObject({ key: '__other', value: 3, folded: true }); expect(f.reduce((s, x) => s + x.value, 0)).toBe(8); expect(foldTop(rows, 9)).toHaveLength(5);
  });
  it('candidate status mix covers every row', () => { const m = candidateStatusMix([pipeline({ association_id: '1' }), pipeline({ association_id: '2', status: 'joined' })]); expect(m.reduce((s, x) => s + x.value, 0)).toBe(2); });
});

describe('stacked rows', () => {
  const mcs = clocks([mandate({ id: 'a', company_name: 'Acme' }), mandate({ id: 'b', company_name: 'acme ' , status: 'on_hold' }), mandate({ id: 'c', company_name: 'Zed' }), mandate({ id: 'd', company_name: null })]);
  it('groups spellings together and splits each row by status', () => {
    const r = stateStacks(mcs, (m) => m.company_name, '(no company)'); expect(r[0]).toMatchObject({ key: 'acme', label: 'Acme', value: 2 }); expect(r[0].stack.find((s) => s.key === 'on_hold')!.value).toBe(1);
    expect(r.map((x) => x.key)).toContain('(no company)'); expect(r.reduce((s, x) => s + x.value, 0)).toBe(4);
  });
  it('folds the tail without losing a mandate', () => { const r = foldStacks(stateStacks(mcs, (m) => m.company_name, '(no company)'), 2); expect(r).toHaveLength(2); expect(r[1]).toMatchObject({ key: '__other', folded: true }); expect(r.reduce((s, x) => s + x.value, 0)).toBe(4); expect(r[1].stack.reduce((s, x) => s + x.value, 0)).toBe(r[1].value); });
  it('company and level filters match whatever spelling was typed', () => { expect(filterMandates(mcs, { company: 'acme' }).map((x) => x.m.id)).toEqual(['a', 'b']); expect(filterMandates(mcs, { company: '(no company)' }).map((x) => x.m.id)).toEqual(['d']); });
});

describe('funnel, heatmap', () => {
  const steps = (xs: number[]) => funnelSteps(xs.map((reached, i): FunnelRow => ({ stage_key: `s${i}`, label: `S${i}`, sort_order: i, reached, current_count: 0 })));
  it('finds the biggest relative leak, ignoring tiny bases', () => {
    expect(funnelLeak(steps([40, 30, 10, 8]))).toMatchObject({ kept: 33, lost: 20, from: { label: 'S1' }, to: { label: 'S2' } });
    expect(funnelLeak(steps([4, 1]))).toBeNull(); expect(funnelLeak(steps([10, 10, 10]))).toBeNull(); expect(funnelLeak([])).toBeNull();
  });
  it('lays activity out as weeks × 7 days with nothing in the future', () => {
    const g = activityGrid([{ day: TODAY, kind: 'x', n: 4 }, { day: '2026-11-27', kind: 'y', n: 2 }], TODAY, 26);
    expect(g).toHaveLength(26); expect(g.every((w) => w.cells.length === 7)).toBe(true); const flat = g.flatMap((w) => w.cells); expect(flat.find((c) => c.day === TODAY)!.n).toBe(4); expect(flat.filter((c) => c.future).every((c) => c.n === 0)).toBe(true);
    expect(g[0].start < g[1].start).toBe(true);
  });
});

describe('insights', () => {
  const base = (mcs: ReturnType<typeof clocks>, flow: FlowEvent[] = [], pl = [] as ReturnType<typeof pipeline>[]) => {
    const s = { mcs, pipeline: pl, flow }; return { s, days: eventDays(s, 'Asia/Kolkata'), today: TODAY, windowDays: 30, inactivityDays: 5, locations: locationStats(mcs, pl, 5), tz: 'Asia/Kolkata' };
  };
  it('says nothing when there is nothing to say', () => { expect(mandateInsights(base([]))).toEqual([]); expect(candidateInsights({ ...base([]), joiners7: 0, atRisk: 0 })).toEqual([]); });
  it('flags a quiet critical mandate and an overdue one, worst first', () => {
    const mcs = clocks([mandate({ id: 'a', urgency: 'Critical', last_activity_at: '2026-11-10T05:00:00Z' }), mandate({ id: 'b', target_close: '2026-11-10', last_activity_at: '2026-11-27T05:00:00Z' })]);
    const out = mandateInsights(base(mcs)); expect(out.map((i) => i.id)).toEqual(expect.arrayContaining(['crit-idle', 'overdue'])); expect(out[0].tone).toBe('bad');
    expect(out.find((i) => i.id === 'crit-idle')!.title).toMatch(/1 critical mandate gone quiet/);
  });
  it('notes location concentration only with enough mandates', () => {
    const many = clocks([1, 2, 3, 4].map((i) => mandate({ id: `m${i}`, location: i < 4 ? 'Mumbai' : 'Pune' })));
    expect(mandateInsights(base(many)).find((i) => i.id === 'loc-conc')).toMatchObject({ title: 'Mumbai holds 75% of open mandates', filter: { location: 'mumbai' } });
    expect(mandateInsights(base(clocks([mandate({ id: 'x' }), mandate({ id: 'y' })]))).find((i) => i.id === 'loc-conc')).toBeUndefined();
  });
  it('reports a real change in intake, but not noise', () => {
    const recent = Array.from({ length: 6 }, (_, i) => mandate({ id: `r${i}`, received_on: '2026-11-20' })); const before = Array.from({ length: 2 }, (_, i) => mandate({ id: `p${i}`, received_on: '2026-10-20' }));
    expect(mandateInsights(base(clocks([...recent, ...before]))).find((i) => i.id === 'intake')).toMatchObject({ title: 'New mandates up 200%' });
    expect(mandateInsights(base(clocks([mandate({ id: 'a', received_on: '2026-11-20' }), mandate({ id: 'b', received_on: '2026-10-20' })]))).find((i) => i.id === 'intake')).toBeUndefined();
  });
  it('candidate insights: sources that bring volume but nobody joins', () => {
    const pl = Array.from({ length: 6 }, (_, i) => pipeline({ association_id: `n${i}`, source: 'Naukri' })); const mcs = clocks([mandate()]);
    const out = candidateInsights({ ...base(mcs, [], pl), sources: sourceStats(pl), joiners7: 2, atRisk: 1 });
    expect(out.map((i) => i.id)).toEqual(expect.arrayContaining(['join-soon', 'at-risk', 'src-vol'])); expect(out.find((i) => i.id === 'src-vol')!.tone).toBe('warn');
  });
  it('never returns more than six', () => { const mcs = clocks(Array.from({ length: 12 }, (_, i) => mandate({ id: `m${i}`, urgency: 'Critical', target_close: '2026-11-01', last_activity_at: '2026-11-01T05:00:00Z', candidate_total: 0 }))); expect(mandateInsights(base(mcs)).length).toBeLessThanOrEqual(6); });
});

describe('rich fixture dataset (a deterministic test fixture for the dashboard maths)', () => {
  const opt = { today: TODAY, stages: STAGES, sources: [], levels: [], rejection: [], drop: [] };
  const d = richDashData(opt); const mcs = clocks(d.mandates);
  it('is deterministic', () => { expect(JSON.stringify(richDashData(opt))).toBe(JSON.stringify(d)); expect(d.mandates.every((m) => m.user_id === 'fixture')).toBe(true); });
  it('is rich enough to show every chart', () => {
    expect(d.mandates.length).toBeGreaterThanOrEqual(20); expect(d.pipeline.length).toBeGreaterThan(80); expect(locationStats(mcs, d.pipeline, 5).length).toBeGreaterThanOrEqual(6);
    for (const s of stateMix(mcs)) expect(s.value, s.key).toBeGreaterThan(0);
    const st = new Set(d.pipeline.map((p) => p.status)); for (const k of ['active', 'selected', 'offered', 'joined', 'rejected', 'dropped']) expect(st.has(k as never), k).toBe(true);
    expect(sourceStats(d.pipeline).length).toBeGreaterThanOrEqual(4); expect(d.activity.length).toBeGreaterThan(50);
  });
  it('is internally consistent', () => {
    const ids = new Set(d.mandates.map((m) => m.id));
    for (const p of d.pipeline) expect(ids.has(p.mandate_id)).toBe(true);
    for (const m of d.mandates) { const rows = d.pipeline.filter((p) => p.mandate_id === m.id); expect(m.candidate_total).toBe(rows.length); expect(m.joined_count).toBe(rows.filter((p) => p.status === 'joined').length); expect(m.rejected_count).toBe(rows.filter((p) => p.status === 'rejected').length); if (m.closed_at) expect(m.closed_at.slice(0, 10) >= (m.started_on ?? '')).toBe(true); }
    for (const e of d.flow) expect(e.day <= TODAY).toBe(true); for (const a of d.activity) expect(a.day <= TODAY).toBe(true);
    for (const m of d.mandates) expect(m.received_on! <= TODAY).toBe(true);
    for (const p of d.pipeline) { expect(p.added_at.slice(0, 10) <= TODAY).toBe(true); if (p.status === 'rejected' || p.status === 'dropped') expect(p.closed_reason).toBeTruthy(); }
  });
  it('funnel never grows from one stage to the next (a candidate reaches stages in order)', () => {
    const f = computeFunnel(STAGES, d.pipeline, d.flow); expect(f.length).toBe(STAGES.length); expect(f[0].reached).toBeGreaterThan(50);
    for (let i = 1; i < f.length; i++) expect(f[i].reached, f[i].label).toBeLessThanOrEqual(f[i - 1].reached);
    expect(f.reduce((s, r) => s + r.current_count, 0)).toBeLessThanOrEqual(d.pipeline.length);
  });
  it('produces a believable trend in the dashboards', () => {
    const e = eventDays({ mcs, pipeline: d.pipeline, flow: d.flow }, 'Asia/Kolkata'); expect(e.opened.length).toBeGreaterThan(10); expect(e.candidates.length).toBeGreaterThan(50); expect(e.joined.length).toBeGreaterThan(0); expect(e.filled.length).toBeGreaterThan(0);
  });
});

describe('computeFunnel', () => {
  const h = (candidate_id: string, to_stage: string): FlowEvent => ({ day: TODAY, from_stage: null, to_stage, to_status: 'active', mandate_id: 'm1', candidate_id, stage_move: false });
  it('counts a candidate at every stage up to the furthest one reached, even if stages were skipped', () => {
    const f = computeFunnel(STAGES, [pipeline({ candidate_id: 'a', association_id: '1', stage: 'r1' }), pipeline({ candidate_id: 'b', association_id: '2', stage: 'sourced' })], [h('a', 'sourced'), h('a', 'shortlisted'), h('a', 'r1'), h('b', 'sourced')]);
    const r = (k: string) => f.find((x) => x.stage_key === k)!; expect(r('sourced').reached).toBe(2); expect(r('discovery').reached).toBe(1); expect(r('r1').reached).toBe(1); expect(r('r2').reached).toBe(0); expect(r('r1').current_count).toBe(1);
  });
  it('uses history even after a candidate was rejected or dropped, and ignores non-funnel stages', () => {
    const f = computeFunnel(STAGES, [pipeline({ candidate_id: 'a', association_id: '1', stage: 'rejected', status: 'rejected' })], [h('a', 'sourced'), h('a', 'r2'), h('a', 'rejected')]);
    expect(f.find((x) => x.stage_key === 'r2')!.reached).toBe(1); expect(f.find((x) => x.stage_key === 'final')!.reached).toBe(0);
  });
  it('separates the same candidate in two mandates and drops inactive stages', () => {
    const f = computeFunnel([...STAGES.slice(0, 3), { ...stg('hold', 5), active: false }], [], [h('a', 'sourced'), { ...h('a', 'interested'), mandate_id: 'm2' }]);
    expect(f.map((x) => x.stage_key)).toEqual(['sourced', 'contacted', 'interested']); expect(f[0].reached).toBe(2); expect(f[2].reached).toBe(1);
  });
});

describe('finding evidence (shown on hover)', () => {
  const ctxFor = (mcs: ReturnType<typeof clocks>, pl: ReturnType<typeof pipeline>[] = [], flow: FlowEvent[] = []) => { const s = { mcs, pipeline: pl, flow }; return { s, days: eventDays(s, 'Asia/Kolkata'), today: TODAY, windowDays: 30, inactivityDays: 5, locations: locationStats(mcs, pl, 5), tz: 'Asia/Kolkata' }; };
  it('lists the mandates behind a finding, worst first, with what is wrong with each', () => {
    const mcs = clocks([mandate({ id: 'a', title: 'CFO', company_name: 'Acme', urgency: 'Critical', last_activity_at: '2026-11-10T05:00:00Z' }), mandate({ id: 'b', title: 'COO', company_name: 'Zed', urgency: 'Critical', last_activity_at: '2026-11-02T05:00:00Z' })]);
    const f = mandateInsights(ctxFor(mcs)).find((i) => i.id === 'crit-idle')!;
    expect(f.evidence![0].label).toBe('COO — Zed'); expect(f.evidence![0].value).toMatch(/days idle/); expect(f.evidence).toHaveLength(2);
  });
  it('caps long lists and says how many more there are', () => {
    const mcs = clocks(Array.from({ length: 8 }, (_, i) => mandate({ id: `m${i}`, title: `T${i}`, target_close: '2026-11-01', last_activity_at: '2026-11-27T05:00:00Z' })));
    const ev = mandateInsights(ctxFor(mcs)).find((i) => i.id === 'overdue')!.evidence!; expect(ev).toHaveLength(6); expect(ev[5]).toEqual({ label: 'and 3 more', value: '' });
  });
  it('comparison findings show both periods and the change', () => {
    const recent = Array.from({ length: 6 }, (_, i) => mandate({ id: `r${i}`, received_on: '2026-11-20' })); const before = Array.from({ length: 2 }, (_, i) => mandate({ id: `p${i}`, received_on: '2026-10-20' }));
    const ev = mandateInsights(ctxFor(clocks([...recent, ...before]))).find((i) => i.id === 'intake')!.evidence!;
    expect(ev.map((e) => e.value)).toEqual(['6', '2', '+4 (+200%)']);
  });
  it('every finding the fixture dataset produces carries evidence', () => {
    const d = richDashData({ today: TODAY, stages: STAGES, sources: [], levels: [], rejection: [], drop: [] }); const mcs = clocks(d.mandates); const s = { mcs, pipeline: d.pipeline, flow: d.flow };
    const base = { s, days: eventDays(s, 'Asia/Kolkata'), today: TODAY, windowDays: 30, inactivityDays: 5, locations: locationStats(mcs, d.pipeline, 5), funnel: funnelSteps(computeFunnel(STAGES, d.pipeline, d.flow)), sources: sourceStats(d.pipeline), tz: 'Asia/Kolkata' };
    const all = [...mandateInsights(base), ...candidateInsights({ ...base, joiners7: 0, atRisk: 0 })]; expect(all.length).toBeGreaterThan(3);
    for (const i of all) expect(i.evidence?.length, i.id).toBeGreaterThan(0);
  });
});
