import { describe, expect, it, vi } from 'vitest';
import { withClocks } from '../analytics';
import { mandate, pipeline, TODAY } from '../fixtures';
import type { ConfigOption } from '../types';
import type { Occurrence } from '../recurrence';
import { execCall, type ChatData, type ExecEnv, type Outcome } from './exec';
import type { ToolResult } from './tools';

const rows = withClocks([
  mandate({ id: 'a', title: 'VP Sales', company_name: 'Acme', location: 'Mumbai', last_activity_at: '2026-11-27T05:00:00Z' }),
  mandate({ id: 'b', title: 'Plant Head', company_name: 'Beta Steel', location: 'Pune', last_activity_at: '2026-11-27T05:00:00Z' }),
  mandate({ id: 'c', title: 'Plant Head', company_name: 'Gamma', location: 'Pune', last_activity_at: '2026-11-27T05:00:00Z' }),
], { today: TODAY, inactivityDays: 5 });
const pipe = [
  pipeline({ association_id: '1', candidate_id: 'p1', mandate_id: 'a', name: 'Divya Wadhiya', status: 'active', stage: 'screen', mandate_title: 'VP Sales', mandate_company: 'Acme', designation: 'Head of TA', current_company: 'Infinx', notice_period: '60 days', current_ctc: '45 LPA', phone: '+91 98765 43210', email: 'divya@example.com' }),
  pipeline({ association_id: '2', candidate_id: 'p1', mandate_id: 'b', name: 'Divya Wadhiya', status: 'rejected', stage: 'rejected', mandate_title: 'Plant Head', mandate_company: 'Beta Steel' }),
  pipeline({ association_id: '3', candidate_id: 'p2', mandate_id: 'a', name: 'Divya Nair', status: 'active', stage: 'screen', mandate_title: 'VP Sales' }),
  pipeline({ association_id: '4', candidate_id: 'p3', mandate_id: 'b', name: 'Ravi Menon', status: 'active', stage: 'screen', mandate_title: 'Plant Head', mandate_company: 'Beta Steel' }),
  pipeline({ association_id: '5', candidate_id: 'p3', mandate_id: 'c', name: 'Ravi Menon', status: 'active', stage: 'screen', mandate_title: 'Plant Head', mandate_company: 'Gamma' }),
];
const st = (key: string, label: string, kind: string, n: number): ConfigOption => ({ id: key, kind: 'pipeline_stage', key, label, sort_order: n, active: true, meta: { kind: kind as never } });
const stages = [st('screen', 'Screened', 'progress', 1), st('r1', 'Round 1', 'progress', 2), st('offer', 'Offer', 'offered', 3), st('rejected', 'Rejected', 'rejected', 4)];
const occ = (title: string, day: string, start: string | null, done = false): Occurrence => ({ task: { id: title, title, difficulty: 'focus', category: 'Calls' } as never, originDay: day, day, start, minutes: 30, estMinutes: 30, moved: false, done });

const data = (): ChatData & { calls: string[] } => { const calls: string[] = [];
  return { calls,
    prep: async (c, m) => { calls.push(`prep ${c} ${m}`); return { ai: null, guide: { opening: 'Open warmly.', hooks: [], questions: [{ question: 'Why now?', why_ask: '', listen_for: '', red_flag_answer: '', targets: '' }], verify_facts: [], commercials: { ask_about: [], watch_outs: [] }, likely_objections: [], close: '' }, findings: [] }; },
    strategy: async (m) => { calls.push(`strategy ${m}`); return { jd: null, builtin: null }; },
    scores: async () => [{ mandate_id: 'a', ai: 11, aiConfidence: 'high' }],
    recruiters: async () => [{ user_id: 'u-sub1', username: 'SUBJECT_01' }, { user_id: 'u-asha', username: 'Asha Rao' }], assignments: async () => [{ mandate_id: 'b', member_id: 'u-asha', member_name: 'Asha Rao' }],
    candidateFields: async () => ({ notice_period: '60 days', current_ctc: '', expected_ctc: null, current_location: 'Pune', open_to_relocate: null, current_company: 'Infinx', designation: 'Head of TA', additional_benefits: null }),
    web: async (query) => { calls.push(`web ${query}`); return { reply: 'Vienna is the capital of Austria.', sources: [{ title: 'Britannica', url: 'https://www.britannica.com/place/Vienna' }], searched: true }; },
    occurrences: async (from, to) => [occ('Call Rahul', TODAY, '16:00'), occ('Send JD', TODAY, null, true), occ('Old one', '2026-11-20', '10:00')].filter((o) => o.day >= from && o.day <= to) }; };
const env = (over: Partial<ExecEnv> = {}): ExecEnv & { data: ReturnType<typeof data> } => ({ ctx: { mandates: rows, pipeline: pipe, today: TODAY, stageLabel: (k: string) => stages.find((x) => x.key === k)?.label ?? k }, focus: {}, categories: ['Calls', 'Sourcing'], stages, data: data(), today: TODAY, ...over }) as never;
const result = (o: Outcome): ToolResult => { if (o.kind !== 'result') throw new Error('expected a result'); return o.result; };

describe('looking things up from chat', () => {
  it('the five plain tools are unchanged', async () => { expect(result(await execCall('list_mandates', {}, env())).table?.total).toBe(3); expect(result(await execCall('get_overview', {}, env())).facts).toBeTruthy(); });
  it('a candidate: role, mandates with both scores; pay and notice are marked screen-only', async () => {
    const r = result(await execCall('get_candidate', { name: 'Divya Wadhiya' }, env())); expect(r.table!.rows).toHaveLength(2); expect(r.table!.rows[0].cells).toMatchObject({ ai: '11 (high confidence)' }); expect(r.table!.columns.map((c) => c.key)).not.toContain('built');
    expect(r.facts!.filter((f) => f.local).map((f) => f.label).sort()).toEqual(['Current CTC', 'Notice period']); expect(JSON.stringify(r.data)).not.toMatch(/\+91|@example|LPA|60 days/);
  });
  it('a name that matches several people asks which; one that matches nobody says so', async () => {
    expect(result(await execCall('get_candidate', { name: 'Divya' }, env())).summary).toMatch(/2 candidates match/); expect(result(await execCall('get_candidate', { name: 'Zed' }, env())).summary).toMatch(/No candidate matches/);
  });
  it('"this candidate" uses the page that is open', async () => { const r = result(await execCall('get_candidate', { name: 'this candidate' }, env({ focus: { candidateId: 'p2' } }))); expect(r.factsTitle).toBe('Divya Nair'); expect(result(await execCall('get_candidate', {}, env())).summary).toMatch(/Which candidate/); });
  it('interview prep: finds the person and the one mandate they are live on', async () => {
    const e = env(); const r = result(await execCall('interview_prep', { candidate: 'Divya Wadhiya' }, e)); expect(e.data.calls).toEqual(['prep p1 a']); expect(r.ok).toBe(true); expect(r.summary).toMatch(/Interview prep for Divya Wadhiya/);
  });
  it('interview prep: a person on two live mandates is asked which; naming one settles it', async () => {
    const e = env(); expect(result(await execCall('interview_prep', { candidate: 'Ravi Menon' }, e)).summary).toMatch(/on 2 mandates — which one/); expect(e.data.calls).toEqual([]);
    expect(result(await execCall('interview_prep', { candidate: 'Ravi Menon', mandate: 'gamma' }, e)).ok).toBe(true); expect(e.data.calls).toEqual(['prep p3 c']);
  });
  it('search strategy: by name, or for the mandate that is open', async () => {
    const e = env(); await execCall('search_strategy', { mandate: 'VP Sales' }, e); await execCall('search_strategy', { mandate: 'this mandate' }, env({ focus: { mandateId: 'b' }, data: e.data })); expect(e.data.calls).toEqual(['strategy a', 'strategy b']);
    expect(result(await execCall('search_strategy', {}, env())).summary).toMatch(/Which mandate/);
  });
  it('the dashboard includes today\'s tasks; tasks can be listed by day', async () => {
    const d = result(await execCall('dashboard', {}, env())); expect(d.tiles!.find((t) => t.label === 'Tasks today')!.value).toBe('2'); expect(d.tiles!.find((t) => t.label === 'Tasks overdue')!.value).toBe('1');
    const t = result(await execCall('list_tasks', { when: 'today' }, env())); expect(t.table!.rows.map((r) => r.cells.task)).toEqual(['Call Rahul', 'Send JD']); expect(result(await execCall('list_tasks', { when: 'overdue' }, env())).table!.rows).toHaveLength(1);
  });
  it('an unknown tool, or a tool that throws, gives a plain sentence, never an error', async () => {
    expect(result(await execCall('drop_table', {}, env())).summary).toMatch(/don't have a way/);
    const bad = env({ data: { ...data(), strategy: vi.fn().mockRejectedValue(new Error('x')) } as never }); expect(result(await execCall('search_strategy', { mandate: 'VP Sales' }, bad)).summary).toMatch(/did not work/);
  });
});

describe('changes are previews, never writes', () => {
  it('add_tasks: several lines become a preview of tasks', async () => {
    const o = await execCall('add_tasks', { text: 'Call Rahul - 4pm - easy - Calls\nReview CVs - tomorrow 11am - focus - Sourcing' }, env());
    expect(o.kind).toBe('action'); if (o.kind !== 'action' || o.action.kind !== 'add_tasks') return; expect(o.action.tasks.map((t) => [t.title, t.due_time, t.difficulty, t.category])).toEqual([['Call Rahul', '16:00', 'easy', 'Calls'], ['Review CVs', '11:00', 'focus', 'Sourcing']]);
    expect(result(await execCall('add_tasks', { text: '...' }, env())).summary).toMatch(/Task name - Time - Effort - Category/);
  });
  it('add_note: on the named or open mandate, or for the candidate in general', async () => {
    const a = async (args: Record<string, unknown>, focus = {}) => { const o = await execCall('add_note', args, env({ focus })); if (o.kind !== 'action' || o.action.kind !== 'add_note') throw new Error(JSON.stringify(o)); return o.action; };
    expect(await a({ candidate: 'Divya Wadhiya', text: 'Open to relocating', mandate: 'VP Sales' })).toMatchObject({ candidateId: 'p1', mandateId: 'a', mandateTitle: 'VP Sales', text: 'Open to relocating' });
    expect(await a({ candidate: 'Divya Wadhiya', text: 'x' })).toMatchObject({ mandateId: null }); expect(await a({ candidate: 'this candidate', text: 'x' }, { candidateId: 'p1', mandateId: 'b' })).toMatchObject({ mandateId: 'b' });
    expect(result(await execCall('add_note', { candidate: 'Divya Wadhiya', text: '' }, env())).summary).toMatch(/What should the note say/);
  });
  it('move_stage: an ordinary step is previewed; the others are refused with a reason', async () => {
    const o = await execCall('move_stage', { candidate: 'Divya Wadhiya', mandate: 'VP Sales', stage: 'round 1' }, env()); expect(o).toMatchObject({ kind: 'action', action: { kind: 'move_stage', mandateId: 'a', fromLabel: 'Screened', toKey: 'r1', toLabel: 'Round 1' } });
    expect(result(await execCall('move_stage', { candidate: 'Divya Wadhiya', mandate: 'VP Sales', stage: 'rejected' }, env())).summary).toMatch(/a reason is asked for/);
    expect(result(await execCall('move_stage', { candidate: 'Divya Wadhiya', mandate: 'VP Sales', stage: 'offer' }, env())).summary).toMatch(/dates and details/);
    expect(result(await execCall('move_stage', { candidate: 'Divya Wadhiya', mandate: 'VP Sales', stage: 'screened' }, env())).summary).toMatch(/already at/);
    expect(result(await execCall('move_stage', { candidate: 'Divya Wadhiya', mandate: 'VP Sales', stage: 'banana' }, env())).summary).toMatch(/don't know a stage/);
    expect(result(await execCall('move_stage', { candidate: 'Ravi Menon', stage: 'round 1' }, env())).summary).toMatch(/which one/);
  });
});

describe('the new confirmed actions and the web', () => {
  it('set_priority: previews a change, refuses the same value and anything that is not a priority', async () => {
    expect(await execCall('set_priority', { mandate: 'VP Sales', priority: 'critical' }, env())).toMatchObject({ kind: 'action', action: { kind: 'set_priority', mandateId: 'a', to: 'Critical' } });
    expect(result(await execCall('set_priority', { mandate: 'VP Sales', priority: 'urgent!!' }, env())).summary).toMatch(/Which priority/);
    expect(result(await execCall('set_priority', { mandate: 'nothing like it', priority: 'High' }, env())).summary).toMatch(/No mandate matches/);
  });
  it('assign_mandate: finds the recruiter by part of the name, takes it back with “me”, and refuses a stranger or the same person', async () => {
    expect(await execCall('assign_mandate', { mandate: 'VP Sales', recruiter: 'subject 01' }, env())).toMatchObject({ kind: 'action', action: { kind: 'assign_mandate', mandateId: 'a', memberId: 'u-sub1', memberName: 'SUBJECT_01', fromName: null } });
    expect(await execCall('assign_mandate', { mandate: 'this mandate', recruiter: 'me' }, env({ focus: { mandateId: 'b' } }))).toMatchObject({ kind: 'action', action: { memberId: null, fromName: 'Asha Rao' } });
    expect(result(await execCall('assign_mandate', { mandate: 'VP Sales', recruiter: 'me' }, env())).summary).toMatch(/already with you/);
    expect(result(await execCall('assign_mandate', { mandate: 'VP Sales', recruiter: 'Zed' }, env())).summary).toMatch(/No recruiter matches.*SUBJECT_01, Asha Rao/);
    expect(result(await execCall('assign_mandate', { mandate: 'this mandate', recruiter: 'asha' }, env({ focus: { mandateId: 'b' } }))).summary).toMatch(/already with Asha Rao/);
  });
  it('update_candidate: lists only real changes (from → to), understands yes/no, and says so when there is nothing to change', async () => {
    const o = await execCall('update_candidate', { candidate: 'Divya Wadhiya', notice_period: '45 days', current_location: 'pune', open_to_relocate: 'Yes', expected_ctc: '90 lakhs' }, env());
    expect(o).toMatchObject({ kind: 'action', action: { kind: 'update_candidate', candidateId: 'p1' } }); if (o.kind !== 'action' || o.action.kind !== 'update_candidate') throw new Error();
    expect(o.action.changes.map((c) => [c.key, c.from, c.to])).toEqual([['notice_period', '60 days', '45 days'], ['expected_ctc', '', '90 lakhs'], ['open_to_relocate', '', true]]); // the location is the same apart from capitals: not a change
    expect(result(await execCall('update_candidate', { candidate: 'Divya Wadhiya', notice_period: '60 days' }, env())).summary).toMatch(/Nothing to change/);
    expect(result(await execCall('update_candidate', { candidate: 'Divya Wadhiya', name: 'x', email: 'a@b.co', phone: '9876543210' }, env())).summary).toMatch(/Nothing to change/); // contact details are not editable from chat
  });
  it('remember: one short sentence, previewed; an empty one is asked for', async () => {
    expect(await execCall('remember', { text: '  Always write offers as 75/25 fixed and variable  ' }, env())).toMatchObject({ kind: 'action', action: { kind: 'remember', text: 'Always write offers as 75/25 fixed and variable' } });
    expect(result(await execCall('remember', { text: '' }, env())).summary).toMatch(/What should I remember/);
  });
  it('web_search: a read-only answer with its sources as outside links; only the question is sent', async () => {
    const e = env(); const r = result(await execCall('web_search', { query: 'capital of Austria' }, e));
    expect(r.ok).toBe(true); expect(e.data.calls).toContain('web capital of Austria'); expect(r.links).toEqual([{ label: 'Britannica', href: 'https://www.britannica.com/place/Vienna', external: true }]); expect((r.data as { answer: string }).answer).toMatch(/Vienna/);
    expect(result(await execCall('web_search', { query: '' }, e)).summary).toMatch(/What should I look up/);
  });
});

