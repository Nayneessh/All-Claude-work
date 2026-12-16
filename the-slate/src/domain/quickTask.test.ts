import { describe, it, expect } from 'vitest';
import { parseQuickTask } from './quickTask';

const TODAY = '2026-11-28'; // Saturday
describe('quick task entry', () => {
  it('the example from the brief: "by 4 PM" is a deadline with an earlier reminder', () => {
    const t = parseQuickTask('Complete the Infinx market mapping by 4 PM.', TODAY);
    expect(t).toMatchObject({ title: 'Complete the Infinx market mapping', start_date: TODAY, due_time: '16:00', reminder_time: '15:30', repeat: 'once' });
  });
  it('plain text becomes an untimed task for today with no reminder', () => {
    expect(parseQuickTask('Call the Tandon HR head', TODAY)).toMatchObject({ title: 'Call the Tandon HR head', due_time: null, reminder_time: null, start_date: TODAY, repeat: 'once' });
  });
  it('"at 3:30 pm" is a start time reminded at that time; 24-hour clock works', () => {
    expect(parseQuickTask('Review shortlist at 3:30 pm', TODAY)).toMatchObject({ title: 'Review shortlist', due_time: '15:30', reminder_time: '15:30' });
    expect(parseQuickTask('Standup 09:15', TODAY)).toMatchObject({ title: 'Standup', due_time: '09:15' });
    expect(parseQuickTask('Lunch with Rahul at 12 pm', TODAY).due_time).toBe('12:00'); expect(parseQuickTask('Wake at 12 am', TODAY).due_time).toBe('00:00');
  });
  it('dates: tomorrow, weekday, explicit', () => {
    expect(parseQuickTask('Send JD tomorrow at 10am', TODAY)).toMatchObject({ title: 'Send JD', start_date: '2026-11-29', due_time: '10:00' });
    expect(parseQuickTask('Prepare MIS on Monday', TODAY).start_date).toBe('2026-11-30');
    expect(parseQuickTask('File taxes on 5 Dec', TODAY).start_date).toBe('2026-12-05');
  });
  it('recurrence: daily, weekdays, weekly on chosen days', () => {
    expect(parseQuickTask('Pipeline review every day at 9am', TODAY)).toMatchObject({ title: 'Pipeline review', repeat: 'daily', due_time: '09:00' });
    expect(parseQuickTask('Check inbox weekdays', TODAY)).toMatchObject({ title: 'Check inbox', repeat: 'weekdays' });
    const w = parseQuickTask('Team sync every Tue and Thu', TODAY);
    expect(w).toMatchObject({ repeat: 'custom', rec_days: [2, 4], start_date: '2026-12-01' }); // first matching day on/after today
  });
  it('duration', () => {
    expect(parseQuickTask('Deep work on mapping for 2 hours', TODAY).est_minutes).toBe(120);
    expect(parseQuickTask('Quick call for 15 min', TODAY)).toMatchObject({ title: 'Quick call', est_minutes: 15 });
  });
  it('never returns an empty title', () => { expect(parseQuickTask('tomorrow', TODAY).title).toBe('tomorrow'); });
});

describe('effort word — easy / moderate / focus / extra focus', () => {
  const eff = (s: string) => { const t = parseQuickTask(s, TODAY); return [t.title, t.difficulty, t.due_time] as const; };
  it('in front of the task, with or without a colon or dash', () => {
    expect(eff('Focus: draft the Infinx note')).toEqual(['draft the Infinx note', 'focus', null]);
    expect(eff('Extra focus - review the shortlist')).toEqual(['review the shortlist', 'extra_focus', null]);
    expect(eff('easy call Rahul')).toEqual(['call Rahul', 'easy', null]);
    expect(eff('Moderate: send the JD')).toEqual(['send the JD', 'moderate', null]);
    expect(eff('(extra focus) Map the market')).toEqual(['Map the market', 'extra_focus', null]);
    expect(eff('[Focus] Map the market')).toEqual(['Map the market', 'focus', null]);
  });
  it('at the end of the task, and around a time', () => {
    expect(eff('Review 3 CVs at 4pm focus')).toEqual(['Review 3 CVs', 'focus', '16:00']);
    expect(eff('Call Rahul 4 pm - easy')).toEqual(['Call Rahul', 'easy', '16:00']);
    expect(eff('Pipeline review (extra focus)')).toEqual(['Pipeline review', 'extra_focus', null]);
    expect(eff('Call Rahul easy tomorrow at 10am')).toMatchObject(['Call Rahul', 'easy', '10:00']);
    expect(eff('Focus: call Rahul tomorrow 4pm')).toEqual(['call Rahul', 'focus', '16:00']);
  });
  it('every spelling of the four levels, any case', () => {
    expect(parseQuickTask('EXTRA FOCUS: a', TODAY).difficulty).toBe('extra_focus'); expect(parseQuickTask('extra-focus: a', TODAY).difficulty).toBe('extra_focus'); expect(parseQuickTask('Extra_Focus: a', TODAY).difficulty).toBe('extra_focus');
    expect(parseQuickTask('EASY: a', TODAY).difficulty).toBe('easy'); expect(parseQuickTask('Moderate: a', TODAY).difficulty).toBe('moderate'); expect(parseQuickTask('FOCUS: a', TODAY).difficulty).toBe('focus');
  });
  it('words that are part of the task are not an effort level', () => {
    expect(eff('Focus group with Infinx at 3pm')).toEqual(['Focus group with Infinx', null, '15:00']);
    expect(eff('Focus on the pipeline review')).toEqual(['Focus on the pipeline review', null, null]);
    expect(eff('Block time for focus')).toEqual(['Block time for focus', null, null]);
    expect(eff('Take it easy')).toEqual(['Take it easy', null, null]);
    expect(eff('Review the focus areas')).toEqual(['Review the focus areas', null, null]);
    expect(eff('Call Rahul')).toEqual(['Call Rahul', null, null]); // no word, nothing changes
  });
  it('a line that is only the word keeps it as the title', () => { expect(eff('Focus')).toEqual(['Focus', null, null]); expect(parseQuickTask('Focus tomorrow', TODAY)).toMatchObject({ title: 'Focus', difficulty: null }); });
  it('the hint names the level and its points', () => { expect(parseQuickTask('Focus: a', TODAY).hints).toContain('focus · 20 points'); expect(parseQuickTask('Extra focus: a', TODAY).hints).toContain('extra focus · 30 points'); });
});
