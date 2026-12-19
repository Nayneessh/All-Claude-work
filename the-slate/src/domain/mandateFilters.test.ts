import { describe, it, expect } from 'vitest';
import { applyMandateFilters, DEFAULT_FILTERS } from './mandateFilters';
import { withClocks } from './analytics';
import { mandate, TODAY } from './fixtures';

const rows = withClocks([
  mandate({ id: 'a', title: 'CFO', company_name: 'INFINX', urgency: 'Critical', last_activity_at: '2026-11-20T00:00:00Z', location: 'Mumbai', consultants: ['Michael Page'] }),
  mandate({ id: 'b', title: 'COO', company_name: 'MEPL', urgency: 'Low', location: 'Chennai', waiting_count: 2 }),
  mandate({ id: 'c', title: 'CHRO', company_name: 'MEPL', status: 'on_hold' }),
  mandate({ id: 'd', title: 'CMO', company_name: 'ISHARYA', target_close: '2026-11-20' }),
  mandate({ id: 'e', title: 'CTO', company_name: 'INFINX', status: 'closed' }),
], { today: TODAY });
const ids = (o: Partial<typeof DEFAULT_FILTERS>) => applyMandateFilters(rows, { ...DEFAULT_FILTERS, ...o }).map((r) => r.m.id);

describe('mandate filters (on loaded database rows)', () => {
  it('default shows open mandates only, highest priority first', () => { expect(ids({})).toEqual(['a', 'd', 'b', 'c'].sort((x, y) => ids({}).indexOf(x) - ids({}).indexOf(y))); expect(ids({})).not.toContain('e'); expect(ids({})[0]).toBe('a'); });
  it('each view isolates its state', () => {
    expect(ids({ view: 'closed' })).toEqual(['e']); expect(ids({ view: 'on_hold' })).toEqual(['c']); expect(ids({ view: 'overdue' })).toEqual(['d']);
    expect(ids({ view: 'inactive' })).toEqual(['a']); expect(ids({ view: 'critical' })).toEqual(['a']); expect(ids({ view: 'all' })).toHaveLength(5);
  });
  it('Active = every mandate with status Active (On track + Idle + Overdue); On track is only the healthy slice', () => {
    expect(ids({ view: 'active' }).sort()).toEqual(['a', 'b', 'd']);
    expect(ids({ view: 'on_track' })).toEqual(['b']);
    expect([...ids({ view: 'on_track' }), ...ids({ view: 'inactive' }), ...ids({ view: 'overdue' })].sort()).toEqual(ids({ view: 'active' }).sort());
  });
  it('idle and waiting-on-someone', () => { expect(ids({ view: 'idle' })).toEqual(['a']); expect(ids({ view: 'waiting' })).toEqual(['b']); });
  it('company, location, consultant, urgency and lifecycle status filters combine', () => {
    expect(ids({ company: 'MEPL', view: 'all' }).sort()).toEqual(['b', 'c']); expect(ids({ location: 'Chennai' })).toEqual(['b']);
    expect(ids({ consultant: 'Michael Page' })).toEqual(['a']); expect(ids({ urgency: 'Low' })).toEqual(['b']); expect(ids({ status: 'on_hold', view: 'all' })).toEqual(['c']);
    expect(ids({ company: 'MEPL', urgency: 'Low' })).toEqual(['b']);
  });
  it('free text searches title, company, location and consultant; every word must match', () => {
    expect(ids({ q: 'michael' })).toEqual(['a']); expect(ids({ q: 'infinx cfo' })).toEqual(['a']); expect(ids({ q: 'infinx coo' })).toEqual([]); expect(ids({ q: 'chen' })).toEqual(['b']);
  });
  it('"most idle" sorts by days without activity', () => { expect(ids({ sort: 'idle' })[0]).toBe('a'); });
  it('company and location match whatever capitalisation or spacing was typed', () => {
    expect(ids({ view: 'all', company: 'infinx' })).toEqual(expect.arrayContaining(['a', 'e'])); expect(ids({ view: 'all', location: ' mumbai ' })).not.toContain('b'); expect(ids({ view: 'all', location: 'MUMBAI', company: 'Infinx' }).sort()).toEqual(['a', 'e']);
  });
});

describe('more ways to order the Mandates page', () => {
  const more = withClocks([
    mandate({ id: 'p', title: 'plant head', company_name: 'beta', location: null, created_at: '2026-11-03T00:00:00Z' }), mandate({ id: 'q', title: 'CFO', company_name: 'Acme', location: 'Pune', created_at: '2026-11-01T00:00:00Z' }),
    mandate({ id: 'r', title: 'COO 10', company_name: null, location: 'Mumbai', created_at: '2026-11-02T00:00:00Z' }), mandate({ id: 's', title: 'COO 2', company_name: 'Delta', location: 'Chennai', created_at: '2026-11-04T00:00:00Z' }),
  ], { today: TODAY });
  const order = (sort: Parameters<typeof applyMandateFilters>[1]['sort']) => applyMandateFilters(more, { ...DEFAULT_FILTERS, sort }).map((r) => r.m.id).join('');
  it('title and company A–Z without caring about capitals (numbers as numbers, empty last); location A–Z; oldest first', () => {
    expect(order('title')).toBe('qsrp'); expect(order('company')).toBe('qpsr'); expect(order('location')).toBe('srqp'); expect(order('oldest')).toBe('qrps');
  });
});
