import { describe, expect, it } from 'vitest';
import { withClocks } from './analytics';
import { closeHistory, dayLoad, joiningSignal, mandateSignal, noticeDays, radar, signalsText } from './signals';
import { mandate, pipeline, TODAY } from './fixtures';

const clocks = (rows: ReturnType<typeof mandate>[]) => withClocks(rows, { today: TODAY, tz: 'Asia/Kolkata', inactivityDays: 7, nearCloseDays: 7 });

describe('reading a notice period', () => {
  it('days, weeks, months, immediate, a bare number — and nothing it cannot read', () => {
    expect(noticeDays('90 days')).toBe(90); expect(noticeDays('3 months')).toBe(90); expect(noticeDays('2 weeks')).toBe(14); expect(noticeDays('Immediate')).toBe(0); expect(noticeDays('serving notice')).toBe(0); expect(noticeDays('60')).toBe(60); expect(noticeDays('1.5 months')).toBe(45);
    expect(noticeDays('')).toBeNull(); expect(noticeDays(null)).toBeNull(); expect(noticeDays('soon')).toBeNull();
  });
});

describe('how long your filled searches took', () => {
  it('uses only filled searches with both dates; says so when there are none', () => {
    expect(closeHistory([mandate()]).n).toBe(0); expect(closeHistory([mandate()]).medianDays).toBeNull();
    const h = closeHistory([mandate({ status: 'closed', close_outcome: 'filled', started_on: '2026-10-01', closed_at: '2026-10-31T00:00:00Z' }), mandate({ status: 'closed', close_outcome: 'filled', started_on: '2026-09-01', closed_at: '2026-10-21T00:00:00Z' }), mandate({ status: 'closed', close_outcome: 'cancelled', started_on: '2026-09-01', closed_at: '2026-09-02T00:00:00Z' })]);
    expect(h).toEqual({ n: 2, medianDays: 40, fastest: 30, slowest: 50 });
  });
});

describe('a mandate signal', () => {
  const none = closeHistory([]);
  it('an empty pipeline cannot be forecast, and says why', () => {
    const s = mandateSignal(clocks([mandate({ candidate_live: 0, candidate_total: 0 })])[0], none, TODAY);
    expect(s.shape).toBe('empty'); expect(s.expectedBy).toBeNull(); expect(s.pace).toBe('unknown'); expect(s.basis).toMatch(/nobody in the pipeline/); expect(s.risk).not.toBe('low'); expect(s.next).toMatch(/Source and screen/);
  });
  it('with too little history it says so and falls back to the 30-day clock; it is never "medium" confidence on thin data', () => {
    const s = mandateSignal(clocks([mandate()])[0], none, TODAY); expect(s.basis).toMatch(/Too few filled searches/); expect(s.basis).toMatch(/rule of thumb, not a promise/); expect(s.confidence).toBe('low'); expect(s.expectedBy).not.toBeNull();
  });
  it('learns from your own history once there are three filled searches, and medium confidence from five', () => {
    const five = Array.from({ length: 5 }, (_, i) => mandate({ id: `h${i}`, status: 'closed', close_outcome: 'filled', started_on: '2026-01-01', closed_at: '2026-03-02T00:00:00Z' })); const h = closeHistory(five);
    expect(h.n).toBe(5); const s = mandateSignal(clocks([mandate({ started_on: '2026-11-10' })])[0], h, TODAY); expect(s.basis).toMatch(/Your 5 filled searches took 60 days/); expect(s.confidence).toBe('medium'); expect(s.expectedBy! >= TODAY).toBe(true);
    expect(mandateSignal(clocks([mandate()])[0], closeHistory(five.slice(0, 3)), TODAY).confidence).toBe('low');
  });
  it('a thin pipeline is not allowed to close faster than it can: the estimate is never in the past, and is pushed out', () => {
    const s = mandateSignal(clocks([mandate({ candidate_live: 1, started_on: '2026-10-01', target_close: '2026-12-31' })])[0], none, TODAY); expect(s.shape).toBe('thin'); expect(s.expectedBy! >= '2026-12-26').toBe(true); expect(s.reasons.some((r) => /thin pipeline/.test(r.text))).toBe(true);
  });
  it('someone selected means a closing stretch, with a good reason listed', () => {
    const s = mandateSignal(clocks([mandate({ selected_count: 1, offered_count: 1, candidate_live: 3 })])[0], none, TODAY); expect(s.shape).toBe('closing'); expect(s.reasons.some((r) => r.tone === 'good')).toBe(true); expect(s.next).toMatch(/Protect the offer/);
  });
  it('overdue and idle searches are high risk and named in plain words', () => {
    const s = mandateSignal(clocks([mandate({ target_close: '2026-11-20', last_activity_at: '2026-11-01T00:00:00Z' })])[0], none, TODAY); expect(s.risk).toBe('high'); expect(s.pace).toBe('behind'); expect(s.reasons.map((r) => r.text).join(' ')).toMatch(/past the target close date/); expect(s.reasons.map((r) => r.text).join(' ')).toMatch(/No meaningful activity for/);
  });
  it('waiting on the client for two weeks is called out and drives the next step', () => {
    const s = mandateSignal(clocks([mandate({ waiting_on: 'the hiring manager', waiting_since: '2026-11-10' })])[0], none, TODAY); expect(s.reasons.some((r) => /Waiting on the hiring manager for 18 days/.test(r.text) && r.tone === 'bad')).toBe(true); expect(s.next).toMatch(/Chase the hiring manager/);
  });
  it('a finished search is finished', () => { const s = mandateSignal(clocks([mandate({ status: 'closed', close_outcome: 'filled' })])[0], none, TODAY); expect(s.pace).toBe('done'); expect(s.risk).toBe('low'); });
});

describe('a joining signal', () => {
  it('only for people selected or offered', () => { expect(joiningSignal(pipeline({ status: 'active' }), TODAY)).toBeNull(); expect(joiningSignal(pipeline({ status: 'joined' }), TODAY)).toBeNull(); expect(joiningSignal(pipeline({ status: 'offered' }), TODAY)).not.toBeNull(); });
  it('a long notice, an offer with no date, and an offer below expectation add up to high risk — and no figure is shown', () => {
    const j = joiningSignal(pipeline({ status: 'offered', notice_period: '90 days', stage_updated_at: '2026-11-10T00:00:00Z', expected_ctc: '1.5 crore', offered_ctc: '1.2 crore' }), TODAY)!;
    expect(j.risk).toBe('high'); expect(j.reasons.map((r) => r.text).join(' ')).toMatch(/long notice period \(90 days\)/); expect(j.reasons.map((r) => r.text).join(' ')).toMatch(/out 18 days with no joining date/); expect(j.reasons.map((r) => r.text).join(' ')).toMatch(/below what they said they expect/);
    expect(j.reasons.map((r) => r.text).join(' ')).not.toMatch(/crore|lakh|lac|\d{2,}\s?(l|cr)\b/i); expect(j.next.length).toBeGreaterThan(10);
  });
  it('a confirmed joining date with the pay met is low risk', () => {
    const j = joiningSignal(pipeline({ status: 'offered', notice_period: '30 days', stage_updated_at: '2026-11-25T00:00:00Z', joining_date: '2026-12-20', joining_status: 'confirmed', expected_ctc: '1.2 crore', offered_ctc: '1.3 crore' }), TODAY)!; expect(j.risk).toBe('low'); expect(j.score).toBe(0); expect(j.reasons.every((r) => r.tone === 'good')).toBe(true);
  });
  it('a joining date that passed, and a joining in days that is not confirmed', () => {
    expect(joiningSignal(pipeline({ status: 'selected', joining_date: '2026-11-20', joining_status: 'expected', stage_updated_at: '2026-11-19T00:00:00Z' }), TODAY)!.reasons.some((r) => /passed 8 days ago/.test(r.text) && r.tone === 'bad')).toBe(true);
    expect(joiningSignal(pipeline({ status: 'offered', joining_date: '2026-12-05', joining_status: 'expected', stage_updated_at: '2026-11-25T00:00:00Z' }), TODAY)!.reasons.some((r) => /Joining in 7 days but not confirmed/.test(r.text))).toBe(true);
  });
});

describe('the load of a day', () => {
  it('compares planned minutes with a 7.5-hour day', () => {
    expect(dayLoad(300).level).toBe('balanced'); expect(dayLoad(450).level).toBe('heavy'); expect(dayLoad(600).level).toBe('overloaded'); expect(dayLoad(600).pct).toBe(133); expect(dayLoad(800).level).toBe('overloaded'); expect(dayLoad(120).level).toBe('light'); expect(dayLoad(480, 3).text).toMatch(/plus 3 overdue tasks/); expect(dayLoad(90).text).toMatch(/1 h 30 min planned/);
  });
});

describe('the radar and its text for the assistant', () => {
  const mcs = clocks([mandate({ id: 'a', title: 'Idle one', target_close: '2026-11-20', last_activity_at: '2026-11-01T00:00:00Z' }), mandate({ id: 'b', title: 'Fine one', candidate_live: 5, last_activity_at: '2026-11-27T00:00:00Z' })]);
  const pipe = [pipeline({ association_id: 'x', status: 'offered', notice_period: '90 days', name: 'Meera Nair', stage_updated_at: '2026-11-01T00:00:00Z' })];
  it('ranks the riskiest search first and lists people at risk', () => { const r = radar(mcs, pipe, TODAY); expect(r.mandates[0].title).toBe('Idle one'); expect(r.joiners[0].name).toBe('Meera Nair'); });
  it('the text for the assistant names the reasons and carries no contact detail or pay figure', () => {
    const r = radar(mcs, pipe, TODAY); const t = signalsText({ radar: r, mandate: r.mandates[0], joining: r.joiners });
    expect(t).toMatch(/RADAR/); expect(t).toMatch(/Idle one/); expect(t).toMatch(/Meera Nair/); expect(t).toMatch(/only basis for any prediction/); expect(t).not.toMatch(/@|\+91|\b\d{10}\b/);
  });
});
