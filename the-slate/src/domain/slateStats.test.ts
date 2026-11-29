import { describe, expect, it } from 'vitest';
import { task, TODAY } from './fixtures';
import { slateTrend } from './slateStats';
import type { TaskDone } from './types';

const done = (task_id: string, day: string): TaskDone => ({ task_id, day, completed_at: `${day}T05:00:00Z`, undone_at: null });

describe('slateTrend', () => {
  const daily = task({ id: 'd', repeat: 'daily', start_date: '2026-09-01', difficulty: 'focus', est_minutes: 30, sched_minutes: 45 });
  it('counts planned and done per day over the window', () => {
    const t = slateTrend([daily], [], [done('d', '2026-11-28'), done('d', '2026-11-27'), done('d', '2026-11-20')], TODAY, 30);
    expect(t.days).toHaveLength(30); expect(t.days[29].day).toBe(TODAY); expect(t.planned).toBe(30); expect(t.done).toBe(3); expect(t.pct).toBe(10);
    expect(t.days[29]).toMatchObject({ planned: 1, done: 1, pct: 100, minutesDone: 45, estDone: 30 });
  });
  it('compares with the window before it', () => {
    const t = slateTrend([daily], [], [done('d', '2026-11-28'), done('d', '2026-10-10'), done('d', '2026-10-11'), done('d', '2026-10-12')], TODAY, 30);
    expect(t.prevDone).toBe(3); expect(t.prevPct).toBe(10); expect(t.done).toBe(1);
  });
  it('weights effort by difficulty and ignores reopened ticks', () => {
    const easy = task({ id: 'e', repeat: 'daily', start_date: '2026-09-01', difficulty: 'easy' });
    const reopened: TaskDone = { ...done('e', '2026-11-27'), undone_at: '2026-11-27T06:00:00Z' };
    const t = slateTrend([daily, easy], [], [done('d', '2026-11-28'), done('e', '2026-11-28'), reopened], TODAY, 30);
    expect(t.byDifficulty.find((x) => x.key === 'focus')!.value).toBe(1); expect(t.byDifficulty.find((x) => x.key === 'easy')!.value).toBe(1); expect(t.points).toBe(25);
  });
  it('is empty and safe with no tasks', () => {
    const t = slateTrend([], [], [], TODAY, 30); expect(t.planned).toBe(0); expect(t.pct).toBe(0); expect(t.prevPct).toBeNull(); expect(t.heat).toEqual([]);
  });
  it('a moved occurrence is counted on the day it is shown', () => {
    const once = task({ id: 'o', repeat: 'once', start_date: '2026-11-20' });
    const t = slateTrend([once], [{ id: 'x', task_id: 'o', day: '2026-11-20', new_day: '2026-11-25', start_time: '10:00', sched_minutes: 90 }], [done('o', '2026-11-20')], TODAY, 30);
    expect(t.days.find((d) => d.day === '2026-11-25')!.planned).toBe(1); expect(t.days.find((d) => d.day === '2026-11-20')!.planned).toBe(0);
  });
});
