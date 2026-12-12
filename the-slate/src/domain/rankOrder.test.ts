import { describe, it, expect } from 'vitest';
import { rankRows, standingOf } from './rankOrder';

describe('ranking by fit takes the hiring manager\'s decisions into account', () => {
  it('who is still in the process, who left on their own, who was turned down', () => {
    expect(standingOf('active', null)).toBe('live'); expect(standingOf('selected', null)).toBe('live'); expect(standingOf('offered', null)).toBe('live'); expect(standingOf('joined', null)).toBe('live');
    expect(standingOf('rejected', 'Profile mismatch')).toBe('turned_down');
    expect(standingOf('dropped', 'Other: Rejected by the Hiring Manager')).toBe('turned_down'); expect(standingOf('dropped', 'Other: Role Mismatch')).toBe('turned_down');
    expect(standingOf('dropped', 'Candidate withdrew')).toBe('left'); expect(standingOf('dropped', 'Accepted another offer')).toBe('left'); expect(standingOf('dropped', null)).toBe('left');
  });
  it('a high score does not lift someone the hiring manager turned down above the people still in it', () => {
    const rows = [
      { n: 'turned down, 81', status: 'dropped' as const, reason: 'Other: Rejected by the Hiring Manager', score: 81 }, { n: 'withdrew, 76', status: 'dropped' as const, reason: 'Candidate withdrew', score: 76 },
      { n: 'took another offer, 71', status: 'dropped' as const, reason: 'Accepted another offer', score: 71 }, { n: 'in process, 60', status: 'active' as const, reason: null, score: 60 }, { n: 'rejected, 57', status: 'rejected' as const, reason: 'Profile mismatch', score: 57 },
    ];
    const out = rankRows(rows, (r) => ({ status: r.status, closedReason: r.reason, score: r.score })).map((r) => r.n);
    expect(out).toEqual(['in process, 60', 'withdrew, 76', 'took another offer, 71', 'turned down, 81', 'rejected, 57']);
  });
  it('within a group the fit decides; unscored rows go last; ties keep their order', () => {
    const rows = [{ n: 'a', status: 'active' as const, score: null }, { n: 'b', status: 'active' as const, score: 70 }, { n: 'c', status: 'active' as const, score: 70 }, { n: 'd', status: 'active' as const, score: 90 }];
    expect(rankRows(rows, (r) => ({ status: r.status, closedReason: null, score: r.score })).map((r) => r.n)).toEqual(['d', 'b', 'c', 'a']);
  });
});
