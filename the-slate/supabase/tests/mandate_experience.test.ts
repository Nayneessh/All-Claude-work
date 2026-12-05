import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { A, B, as, failure, freshDb } from './harness';

let db: PGlite;
const rpc = <T = unknown>(uid: string, sql: string, params: unknown[] = []) => as(db, uid, async () => (await db.query<T>(sql, params)).rows);
const save = async (uid: string, p: object) => (await rpc<{ id: string }>(uid, `select public.slate_save_mandate($1::jsonb) id`, [JSON.stringify(p)]))[0].id;
const view = async (uid: string, id: string) => (await rpc<{ level: string | null; exp_min: number | null; exp_max: number | null; title: string }>(uid, `select title, level, exp_min, exp_max from public.v_mandate_overview where id = $1`, [id]))[0];

beforeAll(async () => { db = await freshDb(); await rpc(A, `select public.slate_ensure_defaults()`); await rpc(B, `select public.slate_ensure_defaults()`); });

describe('mandate form (5 Dec 2026): an experience range, and no more hiring level', () => {
  it('saves the range, returns it through the overview, and either end may be empty', async () => {
    const m = await save(A, { title: 'E1 CFO', company: 'E1 Corp', exp_min: 5, exp_max: 10 }); expect(await view(A, m)).toMatchObject({ exp_min: 5, exp_max: 10, level: null });
    const m2 = await save(A, { title: 'E2 CFO', company: 'E2 Corp', exp_min: 8, exp_max: null }); expect(await view(A, m2)).toMatchObject({ exp_min: 8, exp_max: null });
    const m3 = await save(A, { title: 'E3 CFO', company: 'E3 Corp' }); expect(await view(A, m3)).toMatchObject({ exp_min: null, exp_max: null });
  });
  it('rejects an impossible range', async () => {
    expect((await failure(save(A, { title: 'E4', company: 'E4 Corp', exp_min: 10, exp_max: 5 })))?.message ?? '').toMatch(/mandates_exp_range|check/i);
    expect((await failure(save(A, { title: 'E5', company: 'E5 Corp', exp_min: 70 })))?.message ?? '').toMatch(/mandates_exp_range|check/i);
  });
  it('editing without a "level" key leaves the old level untouched (existing data is never blanked); sending null clears the range', async () => {
    const m = await save(A, { title: 'E6 CFO', company: 'E6 Corp', level: 'CXO / C-suite', exp_min: 5, exp_max: 10 });
    await save(A, { id: m, title: 'E6 CFO (edited)', company: 'E6 Corp', exp_min: 6, exp_max: 12 }); // the new form sends no level
    expect(await view(A, m)).toMatchObject({ title: 'E6 CFO (edited)', level: 'CXO / C-suite', exp_min: 6, exp_max: 12 });
    await save(A, { id: m, title: 'E6 CFO (edited)', company: 'E6 Corp', exp_min: null, exp_max: null }); expect(await view(A, m)).toMatchObject({ level: 'CXO / C-suite', exp_min: null, exp_max: null });
    await save(A, { id: m, title: 'E6 CFO (edited)', company: 'E6 Corp' }); expect(await view(A, m)).toMatchObject({ level: 'CXO / C-suite' }); // keys absent: nothing changes
  });
  it('an older caller that still sends a level keeps working', async () => {
    const m = await save(A, { title: 'E7 CFO', company: 'E7 Corp', level: 'Director' }); expect(await view(A, m)).toMatchObject({ level: 'Director' });
    await save(A, { id: m, title: 'E7 CFO', company: 'E7 Corp', level: '' }); expect((await view(A, m)).level).toBeNull(); // an explicit empty value still clears it, as before
  });
  it('stays private: another user cannot read or change it', async () => {
    const m = await save(A, { title: 'E8 CFO', company: 'E8 Corp', exp_min: 3, exp_max: 4 });
    expect(await rpc(B, `select 1 from public.v_mandate_overview where id = $1`, [m])).toHaveLength(0);
    expect((await failure(save(B, { id: m, title: 'hijack', company: 'x', exp_min: 1 })))?.message ?? '').toMatch(/not found|permission|row-level/i);
  });
});
