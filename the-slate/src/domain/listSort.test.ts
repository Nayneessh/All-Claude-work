import { describe, expect, it } from 'vitest';
import { CAND_SORTS, candFilterOn, compareValues, filterCands, nextSort, NO_CAND_FILTER, sortCands, sortRows, textMatches, type CandRow } from './listSort';
import { pipeline } from './fixtures';

describe('sorting rows', () => {
  const rows = [{ n: 'beta', v: 2 }, { n: 'Alpha', v: 10 }, { n: 'gamma', v: null }, { n: 'alpha2', v: 1 }, { n: '', v: 5 }];
  const by = { n: (r: (typeof rows)[0]) => r.n, v: (r: (typeof rows)[0]) => r.v };
  it('text ignores capitals, numbers are numbers', () => {
    expect(sortRows(rows, by, { key: 'n', dir: 'asc' }).map((r) => r.n)).toEqual(['Alpha', 'alpha2', 'beta', 'gamma', '']);
    expect(sortRows(rows, by, { key: 'v', dir: 'asc' }).map((r) => r.v)).toEqual([1, 2, 5, 10, null]);
    expect(compareValues('Round 2', 'Round 10')).toBeLessThan(0);
  });
  it('blanks stay last whichever way you sort, ties keep their order, the input is not changed', () => {
    expect(sortRows(rows, by, { key: 'v', dir: 'desc' }).map((r) => r.v)).toEqual([10, 5, 2, 1, null]);
    expect(sortRows(rows, by, { key: 'n', dir: 'desc' }).map((r) => r.n)).toEqual(['gamma', 'beta', 'alpha2', 'Alpha', '']);
    const same = [{ k: 1, i: 'a' }, { k: 1, i: 'b' }, { k: 1, i: 'c' }]; expect(sortRows(same, { k: (r) => r.k }, { key: 'k', dir: 'desc' }).map((r) => r.i)).toEqual(['a', 'b', 'c']);
    expect(rows[0].n).toBe('beta');
  });
  it('no sort, or a key nobody knows, leaves the page\'s own order', () => { expect(sortRows(rows, by, null)).toEqual(rows); expect(sortRows(rows, by, { key: 'zzz' as 'n', dir: 'asc' })).toEqual(rows); });
  it('a header click: first the natural way, then the other way, then back to the page\'s order', () => {
    let s = nextSort(null, 'n'); expect(s).toEqual({ key: 'n', dir: 'asc' }); s = nextSort(s, 'n'); expect(s).toEqual({ key: 'n', dir: 'desc' }); expect(nextSort(s, 'n')).toBeNull();
    expect(nextSort(null, 'v', 'desc')).toEqual({ key: 'v', dir: 'desc' }); expect(nextSort({ key: 'v', dir: 'desc' }, 'v', 'desc')).toEqual({ key: 'v', dir: 'asc' }); expect(nextSort({ key: 'n', dir: 'desc' }, 'v')).toEqual({ key: 'v', dir: 'asc' });
  });
  it('every word must be in the row', () => { expect(textMatches(['Asha Rao', 'Acme', null], 'rao acme')).toBe(true); expect(textMatches(['Asha Rao'], 'rao xyz')).toBe(false); expect(textMatches(['x'], '  ')).toBe(true); });
});

describe('timestamps sort as moments in time', () => {
  it('a database time with a trimmed trailing zero is not read as a smaller number (".81124" is later than ".243439")', () => {
    expect(compareValues('2026-12-29T06:49:57.243439+00:00', '2026-12-29T06:49:57.81124+00:00')).toBeLessThan(0);
    expect(compareValues('2026-12-29T06:49:57.81124+00:00', '2026-12-29T06:49:57.243439+00:00')).toBeGreaterThan(0);
    const rows = [{ n: 'Mira', t: '2026-12-29T06:49:57.243439+00:00' }, { n: 'Ravi', t: '2026-12-29T06:49:57.81124+00:00' }, { n: 'Asha', t: '2026-12-29T06:49:56.26545+00:00' }];
    expect(sortRows(rows, { added: (r) => r.t }, { key: 'added', dir: 'desc' }).map((r) => r.n)).toEqual(['Ravi', 'Mira', 'Asha']);
  });
  it('the same moment keeps the order the rows came in; "Z" and "+00:00" are the same moment; text that is not a time is unchanged', () => {
    expect(compareValues('2026-12-29T06:49:57.5+00:00', '2026-12-29T06:49:57.500000+00:00')).toBe(0); expect(compareValues('2026-12-29T06:49:57Z', '2026-12-29T06:49:57+00:00')).toBe(0);
    expect(compareValues('Round 2', 'Round 10')).toBeLessThan(0); expect(compareValues('2026-12-29', '2026-12-30')).toBeLessThan(0);
  });
});

describe('the candidates of a mandate', () => {
  const mk = (id: string, o: Record<string, unknown>, score?: number, band?: string): CandRow => ({ c: pipeline({ association_id: id, candidate_id: id, ...o }), score: score === undefined ? undefined : { score, band: band ?? 'good' } });
  const rows = [
    mk('1', { name: 'Zoya Khan', stage: 'r2', status: 'active', source: 'LinkedIn', current_company: 'Beta', stage_updated_at: '2026-12-10T05:00:00Z', added_at: '2026-12-01T05:00:00Z' }, 72, 'good'),
    mk('2', { name: 'asha rao', stage: 'offer', status: 'offered', source: 'Agency', current_company: 'Acme', joining_date: '2026-12-30', stage_updated_at: '2026-12-15T05:00:00Z', added_at: '2026-12-02T05:00:00Z' }, 85, 'strong'),
    mk('3', { name: 'Meera Iyer', stage: 'r1', status: 'rejected', closed_reason: 'Hiring manager did not like the profile', source: 'LinkedIn', current_company: null, stage_updated_at: '2026-12-12T05:00:00Z', added_at: '2026-12-03T05:00:00Z' }, 90, 'strong'),
    mk('4', { name: 'Ravi Menon', stage: 'r1', status: 'active', source: null, current_company: 'Acme', stage_updated_at: '2026-12-01T05:00:00Z', added_at: '2026-12-04T05:00:00Z' }),
    mk('5', { name: 'Sunil Das', stage: 'r1', status: 'dropped', closed_reason: 'Took another offer', source: 'Referral', current_company: 'Delta', stage_updated_at: '2026-12-11T05:00:00Z', added_at: '2026-12-05T05:00:00Z' }, 60, 'possible'),
  ];
  const order = ['r1', 'r2', 'offer']; const ids = (xs: CandRow[]) => xs.map((r) => r.c.candidate_id).join('');
  it('best fit first keeps those turned down last (the 8th-round decision), then fit', () => { expect(ids(sortCands(rows, 'ranked', 'desc', order))).toBe('21453'); });
  it('fit score: highest first, unscored last — flipped it is lowest first, still unscored last', () => { expect(ids(sortCands(rows, 'fit', 'desc', order))).toBe('32154'); expect(ids(sortCands(rows, 'fit', 'asc', order))).toBe('51234'); });
  it('stage follows the pipeline, status goes from furthest on', () => { expect(ids(sortCands(rows, 'stage', 'asc', order))).toBe('34512'); expect(ids(sortCands(rows, 'status', 'asc', order))).toBe('21435'); });
  it('name, company, source, updated, added, joining', () => {
    expect(ids(sortCands(rows, 'name', 'asc', order))).toBe('23451'); expect(ids(sortCands(rows, 'company', 'asc', order))).toBe('24153'); expect(ids(sortCands(rows, 'source', 'asc', order))).toBe('21354');
    expect(ids(sortCands(rows, 'updated', 'desc', order))).toBe('23514'); expect(ids(sortCands(rows, 'added', 'desc', order))).toBe('54321'); expect(ids(sortCands(rows, 'joining', 'asc', order))).toBe('21345');
    expect(ids(sortCands(rows, 'default', 'asc', order))).toBe('12345'); expect(CAND_SORTS.map((s) => s.value)).toContain('joining');
  });
  it('filters: words, stage, status (including "still in the process"), source, fit band', () => {
    const f = (o: Partial<typeof NO_CAND_FILTER>) => ids(filterCands(rows, { ...NO_CAND_FILTER, ...o }));
    expect(f({})).toBe('12345'); expect(f({ q: 'acme' })).toBe('24'); expect(f({ q: 'khan linkedin' })).toBe('1'); expect(f({ stage: 'r1' })).toBe('345'); expect(f({ status: 'active' })).toBe('14'); expect(f({ status: 'live' })).toBe('124');
    expect(f({ status: 'rejected' })).toBe('3'); expect(f({ source: 'LinkedIn' })).toBe('13'); expect(f({ fit: 'strong' })).toBe('23'); expect(f({ fit: 'none' })).toBe('4'); expect(f({ status: 'live', fit: 'strong', stage: 'offer' })).toBe('2');
    expect(candFilterOn(NO_CAND_FILTER)).toBe(false); expect(candFilterOn({ ...NO_CAND_FILTER, q: ' x ' })).toBe(true);
  });
  it('the AI score sorts like the fit score: highest first, people without one last whichever way', () => {
    const rows = [{ ai: 55 }, { ai: null }, { ai: 90 }, {}].map((x, i) => ({ c: { name: `c${i}`, status: 'active', stage: 'r1', closed_reason: null } as never, ...x })) as CandRow[];
    const names = (dir: 'asc' | 'desc') => sortCands(rows, 'ai', dir, []).map((r) => (r.c as unknown as { name: string }).name);
    expect(names('desc')).toEqual(['c2', 'c0', 'c1', 'c3']); expect(names('asc')).toEqual(['c0', 'c2', 'c1', 'c3']); expect(CAND_SORTS.some((x) => x.value === 'ai'), 'one AI score sort, not two: the AI score is the only score').toBe(false); expect(CAND_SORTS.find((x) => x.value === 'fit')!.label).toBe('AI score');
  });
});
