import { describe, expect, it } from 'vitest';
import { mandateKpis, withClocks } from '../analytics';
import { mandate, pipeline, TODAY } from '../fixtures';
import { digestOf, findMandates, runTool, stateLabel, TOOL_NAMES, type ToolCtx } from './tools';
import { routeQuestion } from './router';

// invented data: five mandates in every state the app knows, a few candidates with contact details that must never leave the device
const rows = withClocks([
  mandate({ id: 'a', title: 'VP Sales', company_name: 'Acme', location: 'Mumbai', urgency: 'Critical', last_activity_at: '2026-11-27T05:00:00Z', candidate_total: 4, candidate_live: 3, offered_count: 1 }),
  mandate({ id: 'b', title: 'Plant Head', company_name: 'Beta Steel', location: 'Pune', urgency: 'High', last_activity_at: '2026-11-10T05:00:00Z' }),
  mandate({ id: 'c', title: 'CFO', company_name: 'Gamma', location: 'Mumbai', urgency: 'Low', status: 'on_hold', status_note: 'client freeze' }),
  mandate({ id: 'd', title: 'Head of Engineering - Data Centre', company_name: 'Delta', location: 'Chennai', status: 'closed', closed_at: '2026-11-20T00:00:00Z', close_outcome: 'filled' }),
  mandate({ id: 'e', title: 'COO', company_name: 'Acme', location: 'Delhi', target_close: '2026-11-15', last_activity_at: '2026-11-27T05:00:00Z' }),
], { today: TODAY, inactivityDays: 5 });
const pipe = [
  pipeline({ association_id: '1', candidate_id: 'p1', mandate_id: 'a', name: 'Asha Rao', status: 'offered', joining_date: '2026-12-08', phone: '+91 98765 43210', email: 'asha@example.com', stage: 'offer' }),
  pipeline({ association_id: '2', candidate_id: 'p2', mandate_id: 'a', name: 'Ravi Menon', status: 'active', stage: 'r1', phone: '+91 90000 11111', email: 'ravi@example.com' }),
  pipeline({ association_id: '3', candidate_id: 'p3', mandate_id: 'b', name: 'Sunil Das', status: 'selected', mandate_title: 'Plant Head', mandate_company: 'Beta Steel', joining_date: '2026-12-20' }),
  pipeline({ association_id: '4', candidate_id: 'p4', mandate_id: 'b', name: 'Meera Iyer', status: 'rejected', mandate_title: 'Plant Head' }),
];
const ctx: ToolCtx = { mandates: rows, pipeline: pipe, today: TODAY, stageLabel: (k) => ({ r1: 'Round 1', offer: 'Offer' } as Record<string, string>)[k] ?? k };
const titles = (r: ReturnType<typeof runTool>) => (r.table?.rows ?? []).map((x) => x.cells.mandate);

describe('chat tools — the same numbers as the screens', () => {
  it('"open mandates" is active + on hold, the Mandates page default, highest priority first', () => {
    const r = runTool('list_mandates', {}, ctx);
    expect(titles(r)).toEqual(['VP Sales', 'Plant Head', 'COO', 'CFO']); expect(r.table!.total).toBe(4); expect(r.summary).toMatch(/^4 open mandates/);
    expect(r.table!.rows[0].href).toBe('/mandates/a'); expect(r.table!.rows[0].cells.status).toBe('Active · on track');
    expect(mandateKpis(rows).open).toBe(4); // the dashboard says the same
  });
  it('every view, priority, company and place', () => {
    const t = (i: Record<string, unknown>) => titles(runTool('list_mandates', i, ctx));
    expect(t({ view: 'critical' })).toEqual(['VP Sales']); expect(t({ view: 'idle' })).toEqual(['Plant Head']); expect(t({ view: 'overdue' })).toEqual(['COO']); expect(t({ view: 'on_hold' })).toEqual(['CFO']);
    expect(t({ view: 'closed' })).toEqual(['Head of Engineering - Data Centre']); expect(t({ view: 'all' })).toHaveLength(5); expect(t({ view: 'active' })).toHaveLength(3);
    expect(t({ priority: 'High' })).toEqual(['Plant Head']); expect(t({ company: 'acme' })).toEqual(['VP Sales', 'COO']); expect(t({ location: 'MUMBAI' })).toEqual(['VP Sales', 'CFO']); expect(t({ search: 'data centre', view: 'all' })).toHaveLength(1);
  });
  it('no match is said plainly, a limit is honoured, odd values are ignored', () => {
    expect(runTool('list_mandates', { company: 'Nowhere' }, ctx)).toMatchObject({ ok: true, summary: expect.stringMatching(/^No /), table: undefined });
    expect(runTool('list_mandates', { limit: 2 }, ctx).table!.rows).toHaveLength(2); expect(runTool('list_mandates', { limit: 2 }, ctx).table!.total).toBe(4);
    expect(titles(runTool('list_mandates', { view: 'drop table', priority: 'Urgentest', limit: 'x', sort: 7 }, ctx))).toHaveLength(4);
  });
  it('the status of one mandate: a clear name gives the card, a shared word asks which', () => {
    const one = runTool('get_mandate', { query: 'vp sales' }, ctx);
    expect(one.facts!.find((f) => f.label === 'Status')!.value).toBe('Active · on track'); expect(one.facts!.find((f) => f.label === 'Priority')!.value).toBe('Critical'); expect(one.facts!.find((f) => f.label === 'Candidates')!.value).toMatch(/^4 — 3 in process.*1 offered/);
    const two = runTool('get_mandate', { query: 'acme' }, ctx); expect(two.table!.rows).toHaveLength(2); expect(two.summary).toMatch(/2 mandates match/);
    expect(runTool('get_mandate', { query: 'nonexistent role' }, ctx)).toMatchObject({ ok: false });
    expect(runTool('get_mandate', { id: 'c' }, ctx).facts!.find((f) => f.label === 'Status')!.value).toBe('On hold'); expect(runTool('get_mandate', { id: 'c' }, ctx).facts!.find((f) => f.label === 'Note on status')!.value).toBe('client freeze');
    expect(runTool('get_mandate', { id: 'e' }, ctx).facts!.find((f) => f.label === 'Needs attention')!.value).toMatch(/past target close/);
  });
  it('candidates by mandate or company, by status, by name; contact details never appear', () => {
    expect(runTool('list_candidates', { mandate: 'vp sales' }, ctx).table!.rows.map((r) => r.cells.name)).toEqual(['Asha Rao', 'Ravi Menon']); // offered first
    expect(runTool('list_candidates', { status: 'selected' }, ctx).table!.rows.map((r) => r.cells.name)).toEqual(['Sunil Das']);
    expect(runTool('list_candidates', { status: 'live' }, ctx).table!.total).toBe(3); expect(runTool('list_candidates', { search: 'meera' }, ctx).table!.total).toBe(1);
    expect(runTool('list_candidates', { mandate: 'nothing here' }, ctx).ok).toBe(false);
    for (const name of TOOL_NAMES) { const out = JSON.stringify(runTool(name, { query: 'vp sales', mandate: 'a' }, ctx)); expect(out, name).not.toMatch(/98765|90000|@example\.com|asha@/); }
  });
  it('who joins when, from the same list as the dashboard', () => {
    const r = runTool('upcoming_joiners', {}, ctx); expect(r.table!.rows.map((x) => x.cells.name)).toEqual(['Asha Rao', 'Sunil Das']); expect(r.table!.rows[0].cells.in).toBe('in 10 days');
    expect(runTool('upcoming_joiners', { days: 5 }, ctx).table).toBeUndefined(); expect(runTool('upcoming_joiners', { days: 5 }, ctx).summary).toMatch(/Nobody/);
  });
  it('the overview matches the KPIs', () => { const r = runTool('get_overview', {}, ctx); expect(r.facts!.find((f) => f.label.startsWith('Open mandates'))!.value).toBe('4'); expect(r.facts!.find((f) => f.label === 'On hold')!.value).toBe('1'); });
  it('an unknown tool or a broken input is a plain result, never an exception', () => {
    expect(runTool('delete_everything', {}, ctx)).toMatchObject({ ok: false }); expect(runTool('list_mandates', null, ctx).ok).toBe(true); expect(runTool('list_mandates', 'x', ctx).ok).toBe(true);
    expect(runTool('get_mandate', { query: 12 }, ctx).ok).toBe(false);
  });
  it('findMandates needs every word; closed ones rank after open ones', () => { expect(findMandates(rows, 'acme vp').map((x) => x.m.id)).toEqual(['a']); expect(findMandates(rows, 'zzz')).toEqual([]); expect(stateLabel(rows[3])).toBe('Closed'); });
  it('a digest keeps what was shown, for follow-up questions', () => { const d = digestOf(runTool('list_mandates', {}, ctx)); expect(d).toMatch(/VP Sales \| Acme/); expect(d.length).toBeLessThan(4001); });
});

describe('quick answers — plain questions need no AI', () => {
  const route = (q: string) => routeQuestion(q, { mandates: rows });
  it('the examples from the brief', () => {
    expect(route('list of total open mandates')).toEqual({ name: 'list_mandates', input: { view: 'open' }, exact: true });
    expect(route('Show me all open mandates')).toMatchObject({ name: 'list_mandates', input: { view: 'open' }, exact: true });
    expect(route('what is the status of VP Sales')).toEqual({ name: 'get_mandate', input: { query: 'vp sales' }, exact: true });
    expect(route('status')).toEqual({ name: 'list_mandates', input: { view: 'open' }, exact: true });
  });
  it('views, priorities, places and companies', () => {
    expect(route('critical mandates')).toMatchObject({ name: 'list_mandates', input: { view: 'critical' }, exact: true });
    expect(route('which mandates are idle?')).toMatchObject({ input: { view: 'idle' }, exact: true }); expect(route('overdue mandates')).toMatchObject({ input: { view: 'overdue' } });
    expect(route('mandates on hold')).toMatchObject({ input: { view: 'on_hold' }, exact: true }); expect(route('closed mandates')).toMatchObject({ input: { view: 'closed' } });
    expect(route('high priority mandates')).toMatchObject({ input: { priority: 'High' }, exact: true });
    expect(route('open mandates in Mumbai')).toMatchObject({ name: 'list_mandates', input: { view: 'open', location: 'Mumbai' }, exact: true });
    expect(route('mandates for Acme')).toMatchObject({ input: { company: 'Acme' }, exact: true });
  });
  it('joiners and numbers', () => {
    expect(route('who is joining this month')).toEqual({ name: 'upcoming_joiners', input: { days: 30 }, exact: true }); expect(route('joiners in the next 7 days')).toMatchObject({ input: { days: 7 }, exact: true });
    expect(route('give me an overview')).toMatchObject({ name: 'get_overview', exact: true }); expect(route('how many mandates are open?')).toMatchObject({ name: 'list_mandates', input: { view: 'open' }, exact: true });
  });
  it('candidates', () => {
    expect(route('selected candidates')).toEqual({ name: 'list_candidates', input: { status: 'selected' }, exact: true });
    expect(route('candidates for vp sales')).toMatchObject({ name: 'list_candidates', input: { mandate: 'vp sales' }, exact: true });
    expect(route('candidates in Acme')).toMatchObject({ name: 'list_candidates', input: { mandate: 'acme' } });
    expect(route('candidates named meera')).toMatchObject({ name: 'list_candidates', exact: false });
  });
  it('what it does not fully understand goes to the AI (exact: false); nonsense gives nothing', () => {
    expect(route('which mandates are idle for more than 5 days')).toMatchObject({ name: 'list_mandates', exact: false });
    expect(route('compare the pipeline health across my plants and suggest what to do next')).toBeNull(); expect(route('hello')).toBeNull(); expect(route('')).toBeNull();
    expect(route('VP Sales')).toEqual({ name: 'get_mandate', input: { query: 'vp sales' }, exact: false }); // just a name: its status card
    expect(route('VP Sales Mumbai')).toMatchObject({ name: 'list_mandates', input: { location: 'Mumbai', search: 'vp sales' }, exact: true }); // a name and a place: the matching row
  });
});
