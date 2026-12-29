import { describe, expect, it } from 'vitest';
import { asksForOffer } from '../offer';
import { readTaskBatch } from './taskBatch';
import { readTaskLines } from './taskLines';

const TODAY = '2026-12-29';
const MSG = `Put all the below tasks in The Slate. Starting from 11 AM until 7:30 PM today. Roughly give 30 mins to each task. Efforts I have mentioned so carry on as guided.
   1. Quick meeting with Aniket - focus
   2. Quick connect Nelson & Dinesh- focus
   3. Interview - Divya - CHRO office US Rec - extra focus
   4. Coordination with Pinky - focus
   5. Called Bipul - easy 
   6. Call with Nelson - extra focus
   7. Quick meeting with Meenakshi - extra focus
   8. Meeting with Biswajit, Aniket - extra focus
   9. Send invite to Mehul & Meenakshi - moderate
   10. Speak to Jaidit about Dinesh & Mapping - moderate
   11. Send invite to Ram & Ninad - moderate
   12. Send invoice to AP team & Ninad - easy
   13. Send mapping to Mr. Pant - focus
   14. Interview coordination - moderate
   15. Screening with Aniket - focus
   16. Prepare offer proposal for Dinesh - focus
   17. Contract signing - Nikhil - moderate`;

describe('a list of tasks laid out in a time window', () => {
  const b = readTaskBatch(MSG, TODAY)!;
  it('is recognised, and is not an offer request even though one line says "Prepare offer proposal"', () => { expect(b).not.toBeNull(); expect(asksForOffer(MSG)).toBe(false); });
  it('17 tasks, one after another from 11:00 to 19:30, 30 minutes each, today', () => {
    expect(b.tasks).toHaveLength(17); expect(b.skipped).toEqual([]); expect(b.tasks[0]).toMatchObject({ title: 'Quick meeting with Aniket', due_time: '11:00', est_minutes: 30, start_date: TODAY, difficulty: 'focus' });
    expect(b.tasks[16]).toMatchObject({ title: 'Contract signing - Nikhil', due_time: '19:00', est_minutes: 30, difficulty: 'moderate' });
    expect(b.tasks.map((t) => t.due_time)).toEqual(Array.from({ length: 17 }, (_, i) => `${String(11 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`));
    expect(b.notes[0]).toBe('17 tasks laid out one after another, 11:00 AM to 7:30 PM today, 30 min each.'); expect(b.notes).toHaveLength(1); // it fits exactly: nothing to warn about
  });
  it('each effort is the one written; a title keeps its own dashes and names', () => {
    expect(b.tasks.map((t) => t.difficulty)).toEqual(['focus', 'focus', 'extra_focus', 'focus', 'easy', 'extra_focus', 'extra_focus', 'extra_focus', 'moderate', 'moderate', 'moderate', 'easy', 'focus', 'moderate', 'focus', 'focus', 'moderate']);
    expect(b.tasks[2].title).toBe('Interview - Divya - CHRO office US Rec'); expect(b.tasks[1].title).toBe('Quick connect Nelson & Dinesh'); expect(b.tasks[15].title).toBe('Prepare offer proposal for Dinesh'); expect(b.tasks.every((t) => t.category === null && t.reminder_time === null)).toBe(true);
  });
  it('other windows and lengths: 45 minutes each from 2 pm tomorrow; the day does not fit; too many for the window', () => {
    const t = readTaskBatch('Add these tasks to my slate tomorrow, starting at 2 pm, 45 minutes each\n- Call A - easy\n- Call B - focus\n- Call C', TODAY)!;
    expect(t.tasks.map((x) => [x.due_time, x.est_minutes, x.start_date])).toEqual([['14:00', 45, '2026-12-30'], ['14:45', 45, '2026-12-30'], ['15:30', 45, '2026-12-30']]); expect(t.notes.join(' ')).toMatch(/1 task has no effort|1 task has no effort written/);
    const over = readTaskBatch('Put these tasks in the slate from 9 AM until 11 AM, 30 mins each\n1. a1 - easy\n2. a2 - easy\n3. a3 - easy\n4. a4 - easy\n5. a5 - easy', TODAY)!; expect(over.notes.join(' ')).toMatch(/need until 11:30 AM, which is past your 11:00 AM end/);
    const night = readTaskBatch('Schedule these tasks today from 11 pm, 1 hour each\n1. x - easy\n2. y - easy\n3. z - easy', TODAY)!; expect(night.tasks).toHaveLength(1); expect(night.skipped).toHaveLength(2); expect(night.skipped[0].why).toBe('does not fit in the day');
  });
  it('lists that are not a request to be laid out are left to the other readers', () => {
    expect(readTaskBatch('Here are my thoughts\n1. one\n2. two\n3. three', TODAY)).toBeNull(); expect(readTaskBatch('Add tasks:\nCall Rahul - 4pm - easy - Calls\nReview CVs - tomorrow 11am - focus', TODAY)).toBeNull(); // no window: the plain task-line reader's job
    expect(readTaskBatch('Put these tasks in the slate\n1. a - easy\n2. b - easy', TODAY)).toBeNull(); expect(readTaskBatch('what are my tasks today', TODAY)).toBeNull(); expect(readTaskLines('Add tasks:\nCall Rahul - 4pm - easy - Calls', TODAY, ['Calls'])).not.toBeNull();
  });
});

describe('an offer request is told from a task list and from advice', () => {
  it('a long list without any amount is not an offer, even if a line says "prepare offer proposal"', () => { expect(asksForOffer('Tasks\n1. a\n2. Prepare offer proposal for Dinesh - focus\n3. b\n4. c')).toBe(false); });
  it('a short request, or a brief with amounts, still is', () => { expect(asksForOffer('Prepare an offer proposal')).toBe(true); expect(asksForOffer('Prepare offer proposal for Dinesh')).toBe(true); expect(asksForOffer('prepare an offer proposal\nbudget 1.8 Cr\n75% fixed 25% variable\n60% esop 3 years\ncurrent 1.43 Cr fixed and 34 Lac variable')).toBe(true); });
});
