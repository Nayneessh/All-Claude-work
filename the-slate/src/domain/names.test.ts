import { describe, expect, it } from 'vitest';
import { agingBy, withClocks } from './analytics';
import { candidateNames, eventDays, eventNames, foldStacks, mandateNames, scoped, stateMix, stateStacks, withStackNames, type DashData, type FlowEvent } from './dash';
import { mandate, pipeline, task, TODAY } from './fixtures';
import { slateStats, slateTrend, taskNames } from './slateStats';
import { expandOccurrences } from './recurrence';
import type { TaskDone } from './types';

const rows = withClocks([
  mandate({ id: 'a', title: 'CFO', company_name: 'INFINX', urgency: 'Low', started_on: '2026-10-01', location: 'Mumbai' }),
  mandate({ id: 'b', title: 'Head of Sales', company_name: 'INFINX', urgency: 'Critical', location: 'Mumbai' }),
  mandate({ id: 'c', title: 'Plant Head', company_name: 'Syrma SGS', status: 'on_hold', location: 'Chennai' }),
  mandate({ id: 'd', title: 'CHRO', company_name: 'Tandon Holdings', target_close: '2026-11-20', location: 'Delhi' }), // overdue
  mandate({ id: 'e', title: 'COO', company_name: 'Telcom', status: 'closed', location: 'Pune' }),
], { today: TODAY });

describe('the names behind a number', () => {
  it('lists role titles, most urgent first, with the company as a note', () => {
    const n = mandateNames(rows.filter((x) => x.m.company_name === 'INFINX'));
    expect(n.map((x) => x.text)).toEqual(['Head of Sales', 'CFO']); // Critical before Low
    expect(n[0].sub).toBe('INFINX');
  });
  it('leaves the company off when the chart is already grouped by company', () => { expect(mandateNames(rows, false).every((x) => x.sub === undefined)).toBe(true); });
  it('every company bar lists exactly its own titles, and each status segment only its own', () => {
    const stacks = withStackNames(foldStacks(stateStacks(rows, (m) => m.company_name, '(no company)'), 8), rows, (m) => m.company_name, '(no company)', false);
    for (const r of stacks) { expect(r.items).toHaveLength(r.value); for (const sg of r.stack) expect(sg.items).toHaveLength(sg.value); }
    const infinx = stacks.find((r) => r.label === 'INFINX')!; expect(infinx.items.map((x) => x.text).sort()).toEqual(['CFO', 'Head of Sales']);
    expect(infinx.stack.find((s) => s.key === 'active')!.items.map((x) => x.text).sort()).toEqual(['CFO', 'Head of Sales']);
    expect(stacks.find((r) => r.label === 'Tandon Holdings')!.stack.find((s) => s.key === 'overdue')!.items.map((x) => x.text)).toEqual(['CHRO']);
  });
  it('the folded "Other" bar gathers every title not shown by name', () => {
    const folded = withStackNames(foldStacks(stateStacks(rows, (m) => m.company_name, '(no company)'), 3), rows, (m) => m.company_name, '(no company)', false);
    const other = folded.find((r) => r.key === '__other')!; const shown = folded.filter((r) => r.key !== '__other').flatMap((r) => r.items.map((x) => x.text));
    expect(other.items).toHaveLength(other.value); expect(new Set([...shown, ...other.items.map((x) => x.text)]).size).toBe(rows.length); // nothing lost, nothing counted twice
  });
  it('each health slice lists as many titles as its count', () => { for (const s of stateMix(rows)) expect(mandateNames(rows.filter((x) => x.clock.state === s.key))).toHaveLength(s.value); });
  it('aging rows carry the open mandates with their age, oldest first, and never a closed one', () => {
    const a = agingBy(rows, 'company'); expect(a.flatMap((x) => x.mandates.map((m) => m.text))).not.toContain('COO');
    for (const r of a) { expect(r.mandates).toHaveLength(r.count); expect(r.mandates.map((m) => m.days)).toEqual([...r.mandates.map((m) => m.days)].sort((x, y) => y - x)); }
    expect(a.find((x) => x.label === 'INFINX')!.mandates[0]).toMatchObject({ text: 'CFO', days: 58 });
  });
  it('lists people by name with the mandate as a note', () => {
    const n = candidateNames([pipeline({ name: 'Zoya', mandate_title: 'CFO' }), pipeline({ name: 'Asha Rao', mandate_title: 'COO' })]);
    expect(n).toEqual([{ text: 'Asha Rao', sub: 'COO' }, { text: 'Zoya', sub: 'CFO' }]);
    expect(candidateNames([pipeline({ name: 'Asha Rao' })], false)).toEqual([{ text: 'Asha Rao' }]);
  });
});

describe('names behind a point in time always match the count beside it', () => {
  const flow: FlowEvent[] = [
    { day: '2026-11-26', from_stage: 'r2', to_stage: 'offered', to_status: 'offered', mandate_id: 'a', candidate_id: 'p1', stage_move: true },
    { day: '2026-11-27', from_stage: 'r2', to_stage: 'offered', to_status: 'offered', mandate_id: 'b', candidate_id: 'p2', stage_move: true },
    { day: '2026-11-27', from_stage: 'offered', to_stage: 'joined', to_status: 'joined', mandate_id: 'b', candidate_id: 'p2', stage_move: true },
  ];
  const data: DashData = { mandates: rows.map((x) => x.m), pipeline: [pipeline({ candidate_id: 'p1', mandate_id: 'a', name: 'Asha Rao', added_at: '2026-11-25T05:00:00Z' }), pipeline({ candidate_id: 'p2', association_id: 'a2', mandate_id: 'b', name: 'Bala', added_at: '2026-11-26T05:00:00Z' })], flow, links: [], agencies: [], activity: [], sample: false };
  const s = scoped(data, rows, {});
  it('opened mandates, added candidates, offers and joinings', () => {
    const ev = eventDays(s, 'Asia/Kolkata');
    for (const key of ['opened', 'candidates', 'offered', 'joined'] as const) {
      const from = '2026-11-01', to = TODAY; const inWin = ev[key].filter((d) => d >= from && d <= to).length;
      expect(eventNames(s, key, from, to, 'Asia/Kolkata'), key).toHaveLength(inWin);
    }
    expect(eventNames(s, 'offered', '2026-11-27', '2026-11-27').map((x) => x.text)).toEqual(['Bala']); // that day only
    expect(eventNames(s, 'joined', '2026-11-27', '2026-11-27')[0]).toMatchObject({ text: 'Bala', sub: 'Head of Sales' });
    expect(eventNames(s, 'moves', '2026-11-01', TODAY)).toEqual([]); // series with no natural name list stay empty
  });
});

describe('the tasks behind the Slate charts', () => {
  const daily = task({ id: 'd', title: 'Pipeline review', repeat: 'daily', start_date: '2026-09-01', difficulty: 'focus' });
  const once = task({ id: 'o', title: 'Call Infinx', repeat: 'once', start_date: '2026-11-27', difficulty: 'easy' });
  const done = (task_id: string, day: string): TaskDone => ({ task_id, day, completed_at: `${day}T05:00:00Z`, undone_at: null });
  const ticks = [done('d', '2026-11-28'), done('d', '2026-11-27'), done('d', '2026-11-26'), done('o', '2026-11-27')];
  it('Effort mix: each slice lists the tasks completed at that difficulty, and the list agrees with the count', () => {
    const t = slateTrend([daily, once], [], ticks, TODAY, 30);
    const weight = (sub?: string) => (sub && /times$/.test(sub) ? parseInt(sub, 10) : 1); // "3 times" counts three occurrences, a date counts one
    for (const x of t.byDifficulty) expect(x.items.reduce((n, i) => n + weight(i.sub), 0), x.key).toBe(x.value); // the names always add up to the number on the slice
    const focus = t.byDifficulty.find((x) => x.key === 'focus')!; expect(focus.value).toBe(3);
    expect(focus.items).toEqual([{ text: 'Pipeline review', sub: '3 times' }]); // a repeating task is listed once, with how many times
    expect(t.byDifficulty.find((x) => x.key === 'easy')!.items).toEqual([{ text: 'Call Infinx', sub: '27 Nov' }]); // a one-off shows its date
    expect(t.byDifficulty.find((x) => x.key === 'moderate')!.items).toEqual([]);
  });
  it('a reopened tick is not listed', () => {
    const t = slateTrend([once], [], [{ ...done('o', '2026-11-27'), undone_at: '2026-11-27T07:00:00Z' }], TODAY, 30);
    expect(t.byDifficulty.every((x) => x.items.length === 0)).toBe(true); expect(t.doneNames).toEqual([]);
  });
  it('every day lists the tasks planned and completed that day', () => {
    const t = slateTrend([daily, once], [], ticks, TODAY, 30); const d27 = t.days.find((x) => x.day === '2026-11-27')!;
    expect(d27.plannedNames.map((x) => x.text).sort()).toEqual(['Call Infinx', 'Pipeline review']); expect(d27.doneNames.map((x) => x.text).sort()).toEqual(['Call Infinx', 'Pipeline review']);
    expect(t.days.find((x) => x.day === TODAY)!.doneNames).toEqual([{ text: 'Pipeline review', sub: 'Focus' }]);
  });
  it('the week bars name every task of the day with whether it is done', () => {
    const w = slateStats([daily, once], [], ticks, TODAY, 1).week.find((x) => x.day === '2026-11-27')!;
    expect(w.items.sort((a, b) => a.text.localeCompare(b.text))).toEqual([{ text: 'Call Infinx', sub: 'done' }, { text: 'Pipeline review', sub: 'done' }]);
    expect(slateStats([daily], [], [], TODAY, 1).week.find((x) => x.day === TODAY)!.items).toEqual([{ text: 'Pipeline review', sub: 'to do' }]);
  });
  it('taskNames sorts by frequency then A–Z', () => {
    const occ = expandOccurrences([daily, once], [], [], '2026-11-26', '2026-11-28');
    expect(taskNames(occ).map((x) => x.text)).toEqual(['Pipeline review', 'Call Infinx']);
  });
});
