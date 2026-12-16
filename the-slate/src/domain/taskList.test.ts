import { describe, expect, it } from 'vitest';
import { looksLikeList, planTasks, stripMarker } from './taskList';
import { TODAY } from './fixtures';

describe('list markers', () => {
  it.each([
    ['- Call Rahul', 'Call Rahul'], ['* Call Rahul', 'Call Rahul'], ['• Call Rahul', 'Call Rahul'], ['▪ Call Rahul', 'Call Rahul'], ['– Call Rahul', 'Call Rahul'],
    ['1. Call Rahul', 'Call Rahul'], ['12) Call Rahul', 'Call Rahul'], ['(3) Call Rahul', 'Call Rahul'], ['a) Call Rahul', 'Call Rahul'],
    ['[ ] Call Rahul', 'Call Rahul'], ['[x] Call Rahul', 'Call Rahul'], ['- [ ] Call Rahul', 'Call Rahul'], ['☐ Call Rahul', 'Call Rahul'], ['1. [x] Call Rahul', 'Call Rahul'],
    ['   -   Call   Rahul  ', 'Call Rahul'], ['﻿1. Call Rahul', 'Call Rahul'],
  ])('%s → %s', (raw, want) => { expect(stripMarker(raw)).toBe(want); });
  it('never eats part of the task itself', () => {
    expect(stripMarker('9:30 call Rahul')).toBe('9:30 call Rahul'); expect(stripMarker('9.30 call Rahul')).toBe('9.30 call Rahul'); expect(stripMarker('3.5 hours review')).toBe('3.5 hours review');
    expect(stripMarker('12 Dec board meeting')).toBe('12 Dec board meeting'); expect(stripMarker('A. Kumar to call')).toBe('A. Kumar to call'); expect(stripMarker('-5 deg check')).toBe('-5 deg check');
    expect(stripMarker('2026 budget review')).toBe('2026 budget review');
  });
});

describe('a pasted list becomes separate tasks', () => {
  const list = `Tasks for Monday:
1. Call Rahul Sharma tomorrow at 4 PM
2. Send the JD to Infinx by Friday
3) Review 3 CVs

- [ ] Follow up with Syrma every day at 9 am
•  Prepare the weekly report every Monday
-
tomorrow`;
  const plan = planTasks(list, TODAY);
  it('one task per real line; headings, empties and bare markers are skipped, not turned into tasks', () => {
    expect(plan.tasks.map((t) => t.title)).toEqual(['Call Rahul Sharma', 'Send the JD to Infinx', 'Review 3 CVs', 'Follow up with Syrma', 'Prepare the weekly report']);
    expect(plan.skipped.map((s) => s.why).sort()).toEqual(['empty', 'heading', 'no title']);
  });
  it('each line keeps its own date, time and repeat', () => {
    expect(plan.tasks[0]).toMatchObject({ due_time: '16:00', repeat: 'once' }); expect(plan.tasks[0].start_date).toBe('2026-11-29');
    expect(plan.tasks[3]).toMatchObject({ repeat: 'daily', due_time: '09:00' }); expect(plan.tasks[4]).toMatchObject({ repeat: 'custom', rec_days: [1] });
    expect(plan.tasks[2]).toMatchObject({ repeat: 'once', due_time: null, start_date: TODAY });
  });
  it('windows, mac and mixed line endings', () => { expect(planTasks('a task\r\nb task\rc task\nd task', TODAY).tasks).toHaveLength(4); });
  it('a very long line is shortened and flagged; a huge list is capped', () => {
    const long = planTasks('x'.repeat(300), TODAY).tasks[0]; expect(long.title).toHaveLength(200); expect(long.truncated).toBe(true);
    const many = planTasks(Array.from({ length: 250 }, (_, i) => `task number ${i}`).join('\n'), TODAY); expect(many.tasks).toHaveLength(200); expect(many.skipped.filter((s) => s.why === 'too many')).toHaveLength(50);
  });
  it('empty input plans nothing', () => { expect(planTasks('', TODAY)).toEqual({ tasks: [], skipped: [] }); expect(planTasks('  \n \n', TODAY).tasks).toEqual([]); });
  it('what counts as a list', () => { expect(looksLikeList('one\ntwo')).toBe(true); expect(looksLikeList('one only')).toBe(false); expect(looksLikeList('one\n\n-')).toBe(false); expect(looksLikeList('')).toBe(false); });
});

describe('a pasted list with effort words', () => {
  const list = ['1. Easy: send the JD to Infinx 4 PM', '2. Moderate - review 3 CVs tomorrow 11am', '- focus Draft the mandate note by Friday', '* Map the market extra focus', '[ ] Call Rahul', 'Focus group with Infinx 3pm', 'Focus'].join('\n');
  const plan = planTasks(list, TODAY);
  it('each line gets its own level, the word is taken out of the title, times and dates still read', () => {
    expect(plan.tasks.map((t) => [t.title, t.difficulty])).toEqual([['send the JD to Infinx', 'easy'], ['review 3 CVs', 'moderate'], ['Draft the mandate note', 'focus'], ['Map the market', 'extra_focus'], ['Call Rahul', null], ['Focus group with Infinx', null], ['Focus', null]]);
    expect(plan.tasks[0]).toMatchObject({ due_time: '16:00' }); expect(plan.tasks[1]).toMatchObject({ due_time: '11:00' });
  });
  it('a lone effort word with a time is just a task called that (like "Standup 9:15"), not an effort level without a task', () => { expect(planTasks('Focus 4pm', TODAY).tasks.map((t) => [t.title, t.difficulty, t.due_time])).toEqual([['Focus', null, '16:00']]); });
});
