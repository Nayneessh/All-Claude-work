import { describe, expect, it } from 'vitest';
import { withClocks } from '../analytics';
import { mandate, pipeline, TODAY } from '../fixtures';
import type { ConfigOption } from '../types';
import type { Occurrence } from '../recurrence';
import { MAX_FACTS } from '../../../supabase/functions/slate-ai/chat';
import type { ChatData, ExecEnv } from './exec';
import { confidentialNames, gatherFacts, jdBrief } from './facts';

const rows = withClocks([
  mandate({ id: 'a', title: 'VP Sales', company_name: 'Acme', location: 'Mumbai', last_activity_at: '2026-11-27T05:00:00Z' }),
  mandate({ id: 'b', title: 'Plant Head', company_name: 'Secret Steel Pvt', location: 'Pune', confidential: true, last_activity_at: '2026-11-27T05:00:00Z' }),
], { today: TODAY, inactivityDays: 5 });
const pipe = [
  pipeline({ association_id: '1', candidate_id: 'p1', mandate_id: 'a', name: 'Divya Wadhiya', status: 'active', stage: 'screen', mandate_title: 'VP Sales', mandate_company: 'Acme', designation: 'Head of TA', current_company: 'Infinx', notice_period: '60 days', current_ctc: '48 LPA', phone: '+91 98765 43210', email: 'divya@example.com' } as never),
  pipeline({ association_id: '2', candidate_id: 'p2', mandate_id: 'a', name: 'Ravi Menon', status: 'active', stage: 'r1', mandate_title: 'VP Sales', mandate_company: 'Acme' }),
];
const stages: ConfigOption[] = ['screen', 'r1'].map((k, i) => ({ id: k, kind: 'pipeline_stage', key: k, label: k === 'screen' ? 'Screened' : 'Round 1', sort_order: i, active: true, meta: { kind: 'progress' } as never }));
const occ = (title: string, day: string, done = false): Occurrence => ({ task: { id: title, title, difficulty: 'focus', category: 'Calls' } as never, originDay: day, day, start: '16:00', minutes: 30, estMinutes: 30, moved: false, done });
const data = (over: Partial<ChatData> = {}): ChatData => ({
  prep: async () => ({ fit: null, ai: null, guide: null, findings: [] }), strategy: async () => ({ jd: null, builtin: null }),
  scores: async () => [{ mandate_id: 'a', builtIn: 76, ai: 71, aiConfidence: 'medium' }],
  mandateScores: async () => [{ candidate_id: 'p1', builtIn: 76, ai: 71 }, { candidate_id: 'p2', builtIn: 58, ai: null }],
  occurrences: async (from, to) => [occ('Call Rahul', TODAY), occ('Old one', '2026-11-20')].filter((o) => o.day >= from && o.day <= to), ...over });
const env = (over: Partial<ExecEnv> = {}): ExecEnv => ({ ctx: { mandates: rows, pipeline: pipe, today: TODAY, stageLabel: (k: string) => stages.find((x) => x.key === k)?.label ?? k }, focus: {}, categories: ['Calls'], stages, data: data(), today: TODAY, ...over }) as never;

describe('what the assistant may write from', () => {
  it('a question about nothing in particular, with no page open, carries no records at all', async () => { expect(await gatherFacts('how do I handle a counter-offer?', env())).toBe(''); });
  it('a candidate page: who they are, where they stand and both scores — and none of their contact details, pay or notice', async () => {
    const f = await gatherFacts('write a follow-up message', env({ focus: { candidateId: 'p1' } }));
    expect(f).toMatch(/THE CANDIDATE ON SCREEN/); expect(f).toContain('Divya Wadhiya'); expect(f).toContain('Head of TA'); expect(f).toContain('VP Sales'); expect(f).toMatch(/76/);
    expect(f).not.toMatch(/\+91|98765|@example|LPA|60 days|notice|CTC/i);
  });
  it('a candidate on no mandate yet: name, role and place only', async () => {
    const f = await gatherFacts('write a follow-up', env({ focus: { candidateId: 'nobody' }, data: data({ candidateBasic: async () => ({ name: 'Zoya Khan', role: 'Plant Manager at Orchid Steel', location: 'Nagpur' }) }) }));
    expect(f).toMatch(/THE CANDIDATE ON SCREEN\nZoya Khan — Plant Manager at Orchid Steel; based in Nagpur\. Not on any mandate yet\./); expect(await gatherFacts('write a follow-up', env({ focus: { candidateId: 'nobody' } }))).toBe('');
  });
  it('a mandate page: the mandate, its candidates, their scores and — when one was made — the AI reading of the job', async () => {
    const e = env({ focus: { mandateId: 'a' }, data: data({ strategy: async () => ({ jd: { headline: 'A revenue leader for B2B software in India', must_haves: [{ item: 'Ten years closing enterprise deals', why: '', quote: '', found: true }] } as never, builtin: null }) }) });
    const f = await gatherFacts('who should I push first?', e);
    expect(f).toMatch(/THE MANDATE ON SCREEN/); expect(f).toMatch(/CANDIDATES ON THIS MANDATE/); expect(f).toContain('Ravi Menon'); expect(f).toMatch(/Ravi Menon: built-in score 58/); expect(f).toMatch(/Divya Wadhiya: built-in score 76, AI read 71/);
    expect(f).toMatch(/THE JOB IN BRIEF/); expect(f).toContain('revenue leader'); expect(f).toContain('Ten years closing enterprise deals'); expect(f).not.toMatch(/\+91|@example|LPA|60 days/);
  });
  it('tasks come only when the words ask for them; the dashboard when they ask for a brief or what needs attention', async () => {
    const tasks = await gatherFacts('plan my day', env()); expect(tasks).toMatch(/TASKS TODAY/); expect(tasks).toContain('Call Rahul'); expect(tasks).toMatch(/TASKS OVERDUE/); expect(tasks).toContain('Old one');
    expect(await gatherFacts('write a client update', env())).toBe(''); expect(await gatherFacts('brief me: what needs my attention?', env())).toMatch(/THE DASHBOARD/);
  });
  it('a page that cannot be read does not stop the question: whatever could be gathered goes, the rest does not', async () => {
    const f = await gatherFacts('what should I do next?', env({ focus: { mandateId: 'a' }, data: data({ mandateScores: async () => { throw new Error('offline'); }, strategy: async () => { throw new Error('offline'); } }) }));
    expect(f).toMatch(/THE MANDATE ON SCREEN/); expect(f).not.toMatch(/FIT SCORES/);
  });
  it('is never longer than the server accepts', async () => { const many = Array.from({ length: 400 }, (_, i) => occ(`A long task title number ${i} `.repeat(4), TODAY)); expect((await gatherFacts('plan my day', env({ data: data({ occurrences: async () => many }) }))).length).toBeLessThanOrEqual(MAX_FACTS); });
  it('the names of confidential clients are listed so the server can mask them', () => { expect(confidentialNames(env())).toEqual(['Secret Steel Pvt']); });
  it('the job in brief says what the role is and what must be true', () => { expect(jdBrief({ headline: 'Head of plant', must_haves: [{ item: 'Ten years in steel' }] as never })).toMatch(/Head of plant[\s\S]*Ten years in steel/); });
});
