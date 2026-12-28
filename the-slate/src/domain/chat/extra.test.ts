import { describe, expect, it } from 'vitest';
import { mandateKpis, withClocks } from '../analytics';
import { mandate, pipeline, TODAY } from '../fixtures';
import { scoreFit } from '../scoring/fit';
import { CV_CFO_STRONG, JD_CFO } from '../scoring/fixtures';
import { suggestKeywords } from '../keywords';
import type { CallGuide, FitReading, JdReading } from '../../../supabase/functions/slate-ai/logic';
import { dashboardTool, findPeople, interviewPrep, searchStrategy } from './extra';
import { digestOf, type ToolCtx } from './tools';

const rows = withClocks([
  mandate({ id: 'a', title: 'VP Sales', company_name: 'Acme', location: 'Mumbai', urgency: 'Critical', last_activity_at: '2026-11-27T05:00:00Z', candidate_total: 4, candidate_live: 3 }),
  mandate({ id: 'b', title: 'Plant Head', company_name: 'Beta Steel', location: 'Pune', urgency: 'High', last_activity_at: '2026-11-10T05:00:00Z' }),
  mandate({ id: 'e', title: 'COO', company_name: 'Acme', location: 'Delhi', target_close: '2026-11-15', last_activity_at: '2026-11-27T05:00:00Z' }),
  mandate({ id: 'd', title: 'Old role', company_name: 'Delta', status: 'closed', closed_at: '2026-11-20T00:00:00Z', close_outcome: 'filled' }),
], { today: TODAY, inactivityDays: 5 });
const pipe = [
  pipeline({ association_id: '1', candidate_id: 'p1', mandate_id: 'a', name: 'Divya Wadhiya', status: 'active', stage: 'r1', phone: '+91 98765 43210', email: 'divya@example.com' }),
  pipeline({ association_id: '2', candidate_id: 'p1', mandate_id: 'b', name: 'Divya Wadhiya', status: 'rejected', mandate_title: 'Plant Head' }),
  pipeline({ association_id: '3', candidate_id: 'p2', mandate_id: 'a', name: 'Divya Nair', status: 'selected', joining_date: '2026-12-10' }),
  pipeline({ association_id: '4', candidate_id: 'p3', mandate_id: 'e', name: 'Ravi Menon', status: 'offered', mandate_title: 'COO' }),
];
const ctx: ToolCtx = { mandates: rows, pipeline: pipe, today: TODAY, stageLabel: (k) => k };

describe('the dashboard in the chat', () => {
  const r = dashboardTool(ctx, { tasksToday: 6, tasksOverdue: 2 });
  it('carries the same numbers as the dashboard', () => {
    const k = mandateKpis(rows); const t = (l: string) => r.tiles!.find((x) => x.label === l)?.value;
    expect(t('Open mandates')).toBe(String(k.open)); expect(t('Overdue')).toBe(String(k.overdue)); expect(t('Idle')).toBe(String(k.idle)); expect(t('Tasks today')).toBe('6'); expect(t('Tasks overdue')).toBe('2');
    expect(r.bars!.find((b) => b.title === 'Mandates by health')!.rows.reduce((a, x) => a + x.value, 0)).toBe(rows.length);
  });
  it('lists what needs attention (overdue first) with links, and links to the full dashboard', () => {
    const s = r.sections!.find((x) => x.title === 'Needs attention')!; expect(s.items[0].text).toContain('COO'); expect(s.items.every((i) => i.href?.startsWith('/mandates/'))).toBe(true); expect(r.links).toEqual([{ label: 'Open the full dashboard', href: '/' }]);
  });
  it('nothing in what is kept for the AI holds a phone number or an e-mail address', () => { const d = digestOf(r) + JSON.stringify(r.data); expect(d).not.toMatch(/\+91|@example/); });
});

describe('finding a candidate by name', () => {
  it('every word must be in the name; the exact name first; one entry per person with all their mandates', () => {
    expect(findPeople(pipe, 'divya').map((p) => p.name)).toEqual(['Divya Nair', 'Divya Wadhiya']);
    const d = findPeople(pipe, 'wadhiya divya'); expect(d).toHaveLength(1); expect(d[0].rows).toHaveLength(2);
    expect(findPeople(pipe, 'Divya Wadhiya')[0].candidate_id).toBe('p1'); expect(findPeople(pipe, 'zzz')).toEqual([]); expect(findPeople(pipe, '  ')).toEqual([]);
  });
});

const fit = scoreFit({ jdText: JD_CFO, cvText: CV_CFO_STRONG, now: new Date('2026-12-01T00:00:00Z'), candidate: { designation: 'Chief Financial Officer', current_location: 'Mumbai' }, mandate: { title: 'Chief Financial Officer', location: 'Mumbai' } });
const ai = { hidden_strengths: [{ point: 'Ran a carve-out', evidence: '', found: true, source: 'cv' }], gaps_not_in_cv: ['US compliance'], risks: [{ risk: 'Seniority gap', severity: 'high', evidence: '', found: false, source: null, how_to_test: 'Ask for the biggest team led' }] } as unknown as FitReading;
const guide = { opening: 'Open with the carve-out.', hooks: ['Scope of the role'], questions: [{ question: 'How many people did you lead?', why_ask: 'scale', listen_for: 'numbers', red_flag_answer: 'vague', targets: 'seniority' }], verify_facts: ['Dates at the last employer'],
  commercials: { ask_about: ['CTC split'], watch_outs: ['Notice of 90 days'] }, likely_objections: [{ objection: 'Too junior', response: 'Show the scope' }], close: 'Agree the next step.' } as CallGuide;

describe('interview prep', () => {
  it('uses everything that exists: guide, AI read and built-in score, without repeating a question', () => {
    const r = interviewPrep({ who: 'Divya Wadhiya', mandate: 'CFO', fit, ai, guide, findings: [{ topic: 'Notice period', answer: '60 days, negotiable' }], href: '/talent/p1' });
    expect(r.ok).toBe(true); const t = (n: string) => r.sections!.find((s) => s.title.startsWith(n));
    expect(t('Open with')!.items[0].text).toBe('Open with the carve-out.'); expect(t('Questions to ask')!.items[0].text).toBe('How many people did you lead?'); expect(t('Questions to ask')!.items.length).toBeGreaterThan(3);
    expect(t('Probe')!.items.map((i) => i.text).join(' ')).toMatch(/US compliance/); expect(t('Probe')!.items.map((i) => i.text).join(' ')).toMatch(/Risk \(high\)/);
    expect(t('Already settled')!.items[0].text).toBe('Notice period'); expect(t('Pay')!.items.map((i) => i.text)).toContain('Watch out: Notice of 90 days');
    const qs = t('Questions to ask')!.items.map((i) => i.text.toLowerCase().slice(0, 50)); expect(new Set(qs).size).toBe(qs.length);
    expect(r.sections![0].copy).toMatch(/Questions to ask/);
  });
  it('works from the built-in score alone, and says what would make it sharper', () => {
    const r = interviewPrep({ who: 'Divya', mandate: 'CFO', fit, ai: null, guide: null, findings: [], href: '/x' }); expect(r.ok).toBe(true); expect(r.facts![0].value).toMatch(/AI deep read and the call guide/); expect(r.sections!.some((s) => s.title.startsWith('Questions'))).toBe(true);
  });
  it('with nothing stored it says so, points to the candidate page, and invents nothing', () => {
    const r = interviewPrep({ who: 'Divya', mandate: 'CFO', fit: null, ai: null, guide: null, findings: [], href: '/talent/p1' }); expect(r.ok).toBe(false); expect(r.sections).toBeUndefined(); expect(r.links![0].href).toBe('/talent/p1'); expect(r.summary).toMatch(/nothing to prepare/);
  });
  it('what the AI is sent afterwards leaves out nothing that was on screen only', () => {
    const r = interviewPrep({ who: 'D', mandate: 'CFO', fit, ai, guide, findings: [], href: '/x' }); expect(digestOf(r).length).toBeLessThanOrEqual(4000);
  });
});

describe('search strategy', () => {
  const jd = { keywords: { titles: ['CFO', 'Finance Director'], must_skills: ['IFRS', 'Treasury'], adjacent_skills: ['FP&A'], tools_and_standards: ['SAP'], target_companies: ['Tata Power'], exclude: ['intern'] }, boolean_strings: ['("CFO" OR "Finance Director") AND IFRS'],
    talent_pools: [{ kind: 'sector', value: 'Listed power utilities', why: 'same regulation' }], questions_for_hiring_manager: ['Is a Big-4 background needed?'] } as unknown as JdReading;
  it('from the AI reading of the JD', () => {
    const r = searchStrategy({ mandate: 'CFO — Acme', href: '/mandates/a', jd, builtin: null }); expect(r.ok).toBe(true);
    const names = r.sections!.map((s) => s.title); expect(names).toEqual(expect.arrayContaining(['Job titles to search', 'Must-have skills', 'Target companies', 'Boolean strings', 'Settle with the hiring manager first']));
    expect(r.sections![0].copy).toMatch(/IFRS/); expect(r.summary).toMatch(/AI reading/);
  });
  it('from the built-in keyword finder when there is no AI read', () => {
    const set = suggestKeywords({ title: 'Chief Financial Officer', location: 'Mumbai', company: 'Acme', jdText: JD_CFO });
    const r = searchStrategy({ mandate: 'CFO', href: '/m', jd: null, builtin: set }); expect(r.ok).toBe(true); expect(r.sections!.some((s) => s.title === 'Boolean string')).toBe(true); expect(r.summary).toMatch(/built-in keyword finder/);
  });
  it('with only a title it says so plainly; with nothing at all it sends the recruiter to the mandate', () => {
    const t = searchStrategy({ mandate: 'CFO', href: '/mandates/a', jd: null, builtin: suggestKeywords({ title: 'Chief Financial Officer', jdText: null }) }); expect(t.ok).toBe(true); expect(t.summary).toMatch(/job title only/); expect(t.summary).toMatch(/no job description/);
    const r = searchStrategy({ mandate: 'CFO', href: '/mandates/a', jd: null, builtin: null }); expect(r.ok).toBe(false); expect(r.links![0].href).toBe('/mandates/a');
  });
});
