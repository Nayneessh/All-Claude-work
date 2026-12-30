import { describe, expect, it } from 'vitest';
import { effortOf, matchCategory, readTaskLines } from './taskLines';

const TODAY = '2026-12-28'; // a Monday
const CATS = ['Calls', 'Sourcing', 'Client', 'Admin', 'Interviews'];
const read = (t: string) => readTaskLines(t, TODAY, CATS);

describe('"Task name - Time - Effort - Category"', () => {
  it('reads one line into a task', () => {
    const r = read('Call Rahul Sharma - 4pm - easy - Calls')!; expect(r.tasks).toHaveLength(1);
    expect(r.tasks[0]).toMatchObject({ title: 'Call Rahul Sharma', due_time: '16:00', start_date: TODAY, difficulty: 'easy', category: 'Calls', newCategory: false, repeat: 'once' });
  });
  it('reads several lines at once, with bullets and numbers', () => {
    const r = read('1. Review 5 CVs - 11:30 - focus - Sourcing\n- Send JD to Infinx - tomorrow 3pm - moderate - Client\n• Update tracker - 6 pm - easy - Admin')!;
    expect(r.tasks.map((t) => [t.title, t.due_time, t.start_date, t.difficulty, t.category])).toEqual([
      ['Review 5 CVs', '11:30', TODAY, 'focus', 'Sourcing'], ['Send JD to Infinx', '15:00', '2026-12-29', 'moderate', 'Client'], ['Update tracker', '18:00', TODAY, 'easy', 'Admin']]);
  });
  it('the order of the parts does not matter, and any part may be left out', () => {
    expect(read('Source CFO profiles - Sourcing - extra focus - 10am')!.tasks[0]).toMatchObject({ category: 'Sourcing', difficulty: 'extra_focus', due_time: '10:00' });
    expect(read('Chase feedback - Client - easy')!.tasks[0]).toMatchObject({ category: 'Client', difficulty: 'easy', due_time: null });
    expect(read('Interview prep - Friday - 2pm - focus')!.tasks[0]).toMatchObject({ start_date: '2027-01-01', due_time: '14:00', difficulty: 'focus', category: null });
  });
  it('a length is a length, not a time', () => { expect(read('Draft the note - 45 min - easy - Admin')!.tasks[0]).toMatchObject({ est_minutes: 45, due_time: null }); expect(read('Deep work - 1.5 hours - focus')!.tasks[0].est_minutes).toBe(90); });
  it('a time range gives the start and the length', () => {
    expect(read('Panel interview - 10am - 11:30am - focus - Interviews')!.tasks[0]).toMatchObject({ due_time: '10:00', est_minutes: 90, category: 'Interviews' });
    expect(read('Client call - 10-11am - moderate - Client')!.tasks[0]).toMatchObject({ due_time: '10:00', est_minutes: 60 });
  });
  it('repeats are understood', () => { expect(read('Pipeline review - every Mon 10am - focus - Admin')!.tasks[0]).toMatchObject({ repeat: 'custom', rec_days: [1], due_time: '10:00' }); });
  it('a category close to one of yours is matched to yours; an unknown one is kept as typed and flagged', () => {
    expect(read('Ring Priya - 4pm - easy - call')!.tasks[0]).toMatchObject({ category: 'Calls', newCategory: false });
    expect(read('Ring Priya - 4pm - easy - Networking')!.tasks[0]).toMatchObject({ category: 'Networking', newCategory: true });
  });
  it('extra parts are kept as notes instead of being thrown away', () => { expect(read('Call Dev - 4pm - easy - Calls - bring the offer letter')!.tasks[0].notes).toBe('bring the offer letter'); });
  it('effort words in other forms', () => { expect(effortOf('Extra Focus')).toBe('extra_focus'); expect(effortOf('easy effort')).toBe('easy'); expect(effortOf('high')).toBe('focus'); expect(effortOf('medium')).toBe('moderate'); expect(effortOf('calls')).toBeNull(); });
});

describe('what is and is not a request to add tasks', () => {
  it('"add tasks:" with a list', () => {
    const r = read('Add these tasks to my slate:\nCall Rahul - 4pm - easy - Calls\nReview CVs - 5pm - focus - Sourcing')!; expect(r.explicit).toBe(true); expect(r.tasks).toHaveLength(2);
  });
  it('"add task" with one plain sentence uses the sentence reader', () => {
    const r = read('Add task: call Rahul tomorrow at 4pm easy')!; expect(r.tasks[0]).toMatchObject({ title: 'call Rahul', start_date: '2026-12-29', due_time: '16:00', difficulty: 'easy' });
  });
  it('a bare list that looks like tasks is recognised without a header', () => { expect(read('Call Rahul - 4pm - easy - Calls\nReview CVs - 5pm - focus - Sourcing')!.tasks).toHaveLength(2); });
  it('ordinary questions are NOT tasks', () => {
    for (const q of ['list all open mandates', 'what is a good boolean string for a CFO - finance - Mumbai?', 'who is joining soon', 'status of VP Sales - Acme', 'prep me for my interview with Divya', 'keywords for the plant head role']) expect(read(q)).toBeNull();
  });
  it('a line with no name is skipped, and the rest still go through', () => {
    const r = read('Add tasks:\n- 4pm - easy - Calls\nCall Dev - 5pm - easy - Calls')!; expect(r.tasks.map((t) => t.title)).toEqual(['Call Dev']); expect(r.skipped).toHaveLength(1);
  });
  it('up to 200 tasks from one message, a runaway paste is stopped there', () => { const r = read(`Add tasks:\n${Array.from({ length: 210 }, (_, i) => `Task ${i} - 4pm - easy - Calls`).join('\n')}`)!; expect(r.tasks).toHaveLength(200); expect(r.skipped).toHaveLength(10); });
});
describe('matching a typed category to the list', () => {
  it('exact, prefix and containing', () => { expect(matchCategory('sourcing', CATS)).toBe('Sourcing'); expect(matchCategory('Interview', CATS)).toBe('Interviews'); expect(matchCategory('admin work', CATS)).toBe('Admin'); expect(matchCategory('x', CATS)).toBeNull(); expect(matchCategory('Calls', [])).toBeNull(); });
});
