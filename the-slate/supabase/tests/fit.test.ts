import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { A, B, as, asAnon, failure, freshDb, q } from './harness';

let db: PGlite;
const rpc = <T = unknown>(uid: string, sql: string, params: unknown[] = []) => as(db, uid, async () => (await db.query<T>(sql, params)).rows);
const save = async (uid: string, fn: string, obj: object) => (await rpc<{ id: string }>(uid, `select public.${fn}($1::jsonb) id`, [JSON.stringify(obj)]))[0].id;
const count = async (sql: string) => Number((await q<{ n: string }>(db, `select count(*) n from ${sql}`))[0].n);
const RESULT = JSON.stringify({ engine: 'fit-1', score: 77, reasons: [], approach: [], questions: [], probes: [] });

beforeAll(async () => { db = await freshDb(); await rpc(A, `select public.slate_ensure_defaults()`); await rpc(B, `select public.slate_ensure_defaults()`); });

/** A mandate with a JD, a candidate with a CV, and their texts, for user A. */
async function world(tag: string) {
  const m = await save(A, 'slate_save_mandate', { title: `${tag} CFO`, company: `${tag} Corp` }); const c = await save(A, 'slate_save_candidate', { name: `${tag} Person`, mandate_id: m });
  const [jd] = await rpc<{ id: string }>(A, `insert into public.mandate_documents (mandate_id, kind, file_name, path, size, mime) values ($1,'jd','jd.pdf',$2,100,'application/pdf') returning id`, [m, `${A}/${m}/${tag}-jd.pdf`]);
  const [cv] = await rpc<{ id: string }>(A, `insert into public.candidate_files (candidate_id, mandate_id, kind, file_name, path, size, mime) values ($1,$2,'cv','cv.pdf',$3,100,'application/pdf') returning id`, [c, m, `${A}/${c}/${tag}-cv.pdf`]);
  await rpc(A, `insert into public.mandate_document_text (doc_id, body) values ($1, 'JD text')`, [jd.id]); await rpc(A, `insert into public.candidate_file_text (file_id, body) values ($1, 'CV text')`, [cv.id]);
  await rpc(A, `insert into public.candidate_scores (candidate_id, mandate_id, score, band, result, engine, cv_file_id, jd_doc_id, inputs_key) values ($1,$2,77,'good',$3::jsonb,'fit-1',$4,$5,'k')`, [c, m, RESULT, cv.id, jd.id]);
  return { m, c, jd: jd.id, cv: cv.id };
}

describe('fit scores: private, guarded, and cleaned up with what they belong to', () => {
  it('stores a score and the texts, and only the owner can see them', async () => {
    const w = await world('F1');
    expect((await rpc<{ score: number; band: string }>(A, `select score, band from public.candidate_scores where candidate_id = $1`, [w.c]))[0]).toEqual({ score: 77, band: 'good' });
    expect(await rpc(B, `select 1 from public.candidate_scores where candidate_id = $1`, [w.c])).toHaveLength(0);
    expect(await rpc(B, `select 1 from public.candidate_file_text where file_id = $1`, [w.cv])).toHaveLength(0);
    expect(await rpc(B, `select 1 from public.mandate_document_text where doc_id = $1`, [w.jd])).toHaveLength(0);
    expect((await failure(asAnon(db, () => db.query(`select * from public.candidate_scores`))))?.message ?? '').toMatch(/permission denied/i);
  });
  it('one score per candidate per mandate, kept inside 0–100 and the four bands', async () => {
    const w = await world('F2');
    expect((await failure(rpc(A, `insert into public.candidate_scores (candidate_id, mandate_id, score, band, result, engine) values ($1,$2,50,'weak',$3::jsonb,'fit-1')`, [w.c, w.m, RESULT])))?.message ?? '').toMatch(/duplicate|unique/i);
    await rpc(A, `insert into public.candidate_scores (candidate_id, mandate_id, score, band, result, engine) values ($1,$2,64,'possible',$3::jsonb,'fit-1') on conflict (candidate_id, mandate_id) do update set score = excluded.score, band = excluded.band`, [w.c, w.m, RESULT]);
    expect((await rpc<{ score: number }>(A, `select score from public.candidate_scores where candidate_id = $1`, [w.c]))[0].score).toBe(64);
    expect((await failure(rpc(A, `update public.candidate_scores set score = 101 where candidate_id = $1`, [w.c])))?.message ?? '').toMatch(/check|violat/i);
    expect((await failure(rpc(A, `update public.candidate_scores set band = 'great' where candidate_id = $1`, [w.c])))?.message ?? '').toMatch(/check|violat/i);
  });
  it('a user cannot attach a score or a text to someone else\'s candidate, mandate or file', async () => {
    const w = await world('F3'); const mB = await save(B, 'slate_save_mandate', { title: 'B mandate', company: 'B Corp' });
    expect((await failure(rpc(B, `insert into public.candidate_scores (candidate_id, mandate_id, score, band, result, engine) values ($1,$2,10,'weak',$3::jsonb,'fit-1')`, [w.c, mB, RESULT])))?.message ?? '').toMatch(/Not your|row-level|violat/i);
    expect((await failure(rpc(B, `insert into public.candidate_file_text (file_id, body) values ($1, 'x')`, [w.cv])))?.message ?? '').toMatch(/Not your|violat|duplicate/i);
    expect((await failure(rpc(B, `insert into public.mandate_document_text (doc_id, body) values ($1, 'x')`, [w.jd])))?.message ?? '').toMatch(/Not your|violat|duplicate/i);
    expect((await failure(rpc(A, `insert into public.candidate_scores (user_id, candidate_id, mandate_id, score, band, result, engine) values ($1,$2,$3,10,'weak',$4::jsonb,'fit-1')`, [B, w.c, mB, RESULT])))?.message ?? '').toMatch(/row-level|violat|Not your/i);
  });
  it('deleting a CV removes its text and un-links the score (so it shows as out of date); deleting the JD does the same', async () => {
    const w = await world('F4');
    await rpc(A, `select public.slate_delete_document('cv', $1)`, [w.cv]);
    expect(await count(`public.candidate_file_text where file_id = '${w.cv}'`)).toBe(0); expect((await rpc<{ cv_file_id: string | null }>(A, `select cv_file_id from public.candidate_scores where candidate_id = $1`, [w.c]))[0].cv_file_id).toBeNull();
    await rpc(A, `select public.slate_delete_document('jd', $1)`, [w.jd]);
    expect(await count(`public.mandate_document_text where doc_id = '${w.jd}'`)).toBe(0); expect((await rpc<{ jd_doc_id: string | null }>(A, `select jd_doc_id from public.candidate_scores where candidate_id = $1`, [w.c]))[0].jd_doc_id).toBeNull();
    expect(await count(`public.candidate_scores where candidate_id = '${w.c}'`)).toBe(1); // the score itself stays until it is recomputed
  });
  it('deleting a candidate, or a mandate, removes its scores and their texts', async () => {
    const w1 = await world('F5'); const w2 = await world('F6');
    await rpc(A, `select public.slate_delete_candidate($1)`, [w1.c]);
    expect(await count(`public.candidate_scores where candidate_id = '${w1.c}'`)).toBe(0); expect(await count(`public.candidate_file_text where file_id = '${w1.cv}'`)).toBe(0);
    await rpc(A, `select public.slate_delete_mandate($1, false)`, [w2.m]);
    expect(await count(`public.candidate_scores where mandate_id = '${w2.m}'`)).toBe(0); expect(await count(`public.mandate_document_text where doc_id = '${w2.jd}'`)).toBe(0);
    expect(await count(`public.candidate_file_text where file_id = '${w2.cv}'`)).toBe(1); // the person and their CV stay when only the mandate goes
  });
  it('keeps CV text out of the audit log', async () => {
    await world('F7'); expect(await count(`public.audit_log where changes::text like '%CV text%' or changes::text like '%JD text%'`)).toBe(0);
  });

  it('long texts: what was said on a call, the text of a CV or a job description and an extra criterion are no longer cut at a few thousand characters', async () => {
    const w = await world('G9');
    await rpc(A, `insert into public.screening_findings (candidate_id, mandate_id, key, topic, kind, verdict, answer) values ($1,$2,'skill:treasury','Treasury','skill','confirmed', repeat('call note. ', 30000))`, [w.c, w.m]); // 330,000 characters: a pasted transcript
    expect((await rpc<{ n: number }>(A, `select char_length(answer) as n from public.screening_findings where candidate_id = $1`, [w.c]))[0].n).toBe(330000);
    await rpc(A, `update public.candidate_file_text set body = repeat('cv text. ', 200000) where file_id = $1`, [w.cv]); await rpc(A, `update public.mandate_document_text set body = repeat('jd text. ', 200000) where doc_id = $1`, [w.jd]); // 1,800,000 characters each
    expect((await rpc<{ n: number }>(A, `select char_length(body) as n from public.candidate_file_text where file_id = $1`, [w.cv]))[0].n).toBe(1800000);
    await rpc(A, `insert into public.mandate_criteria (mandate_id, text, importance) values ($1, repeat('Has run a plant. ', 100), 'must')`, [w.m]); expect(await count(`public.mandate_criteria where mandate_id = '${w.m}'`)).toBe(1); // 1,700 characters
    // there is still a ceiling, far above any real document
    expect((await failure(rpc(A, `insert into public.mandate_criteria (mandate_id, text, importance) values ($1, repeat('x', 2001), 'must')`, [w.m])))?.message ?? '').toMatch(/check|violat/i);
    expect((await failure(rpc(A, `update public.candidate_file_text set body = repeat('a', 5000001) where file_id = $1`, [w.cv])))?.message ?? '').toMatch(/check|violat/i);
  });
  it('screening findings: owner-only, one per question, kinds and verdicts kept consistent, cascade with the candidate and the mandate', async () => {
    const w = await world('G1');
    const ins = (uid: string, kind: string, verdict: string, key = 'skill:treasury', extra = '') => rpc(uid, `insert into public.screening_findings (candidate_id, mandate_id, key, topic, kind, verdict, magnitude, answer) values ($1,$2,$3,'Treasury',$4,$5,${extra || 0},'ran it')`, [w.c, w.m, key, kind, verdict]);
    await ins(A, 'skill', 'confirmed');
    expect(await rpc(B, `select 1 from public.screening_findings where candidate_id = $1`, [w.c])).toHaveLength(0);
    expect((await failure(ins(A, 'skill', 'confirmed')))?.message ?? '').toMatch(/duplicate|unique/i); // one per question
    expect((await failure(ins(A, 'skill', 'better', 'skill:x')))?.message ?? '').toMatch(/check|violat/i); // a skill gets a skill verdict
    expect((await failure(ins(A, 'general', 'confirmed', 'q:notice')))?.message ?? '').toMatch(/check|violat/i); // a general finding gets a general verdict
    expect((await failure(ins(A, 'general', 'better', 'q:pay', '11')))?.message ?? '').toMatch(/check|violat/i); // up to 10 points
    await ins(A, 'general', 'worse', 'q:notice', '6');
    const mB = await save(B, 'slate_save_mandate', { title: 'B mandate', company: 'B Corp' });
    expect((await failure(rpc(B, `insert into public.screening_findings (candidate_id, mandate_id, key, topic, kind, verdict) values ($1,$2,'skill:x','x','skill','confirmed')`, [w.c, mB])))?.message ?? '').toMatch(/Not your|row-level|violat/i); // not on someone else's candidate
    expect(await count(`public.screening_findings where candidate_id = '${w.c}'`)).toBe(2);
    await rpc(A, `select public.slate_delete_candidate($1)`, [w.c]); expect(await count(`public.screening_findings where candidate_id = '${w.c}'`)).toBe(0);
  });

  it('extra criteria: saved as a whole list, blank lines dropped, validated, private, removed with the mandate', async () => {
    const w = await world('G2'); const mB = await save(B, 'slate_save_mandate', { title: 'B2', company: 'B Corp' });
    const saveList = (uid: string, m: string, list: unknown) => rpc<{ n: number }>(uid, `select public.slate_save_mandate_criteria($1, $2::jsonb) n`, [m, JSON.stringify(list)]);
    expect((await saveList(A, w.m, [{ text: 'Middle East experience', importance: 'must' }, { text: '  ', importance: 'nice' }, { text: 'Led a turnaround' }]))[0].n).toBe(2);
    expect((await rpc<{ text: string; importance: string; position: number }>(A, `select text, importance, position from public.mandate_criteria where mandate_id = $1 order by position`, [w.m]))).toEqual([{ text: 'Middle East experience', importance: 'must', position: 0 }, { text: 'Led a turnaround', importance: 'important', position: 1 }]);
    expect((await saveList(A, w.m, [{ text: 'Only this', importance: 'nice' }]))[0].n).toBe(1); expect(await count(`public.mandate_criteria where mandate_id = '${w.m}'`)).toBe(1); // replaced, not added to
    expect((await failure(saveList(A, w.m, [{ text: 'x', importance: 'urgent' }])))?.message ?? '').toMatch(/check|violat/i); expect(await count(`public.mandate_criteria where mandate_id = '${w.m}'`)).toBe(1); // a bad list changes nothing
    expect((await failure(saveList(A, w.m, Array.from({ length: 31 }, (_, i) => ({ text: `criterion ${i}`, importance: 'nice' })))))?.message ?? '').toMatch(/At most 30/);
    expect((await failure(saveList(B, w.m, [{ text: 'sneaky', importance: 'must' }])))?.message ?? '').toMatch(/not found/i); // someone else's mandate
    expect((await failure(saveList(B, mB, 'not a list')))?.message ?? '').toMatch(/list/i);
    expect(await rpc(B, `select 1 from public.mandate_criteria where mandate_id = $1`, [w.m])).toHaveLength(0);
    expect((await failure(asAnon(db, () => db.query(`select public.slate_save_mandate_criteria('${w.m}', '[]'::jsonb)`))))?.message ?? '').toMatch(/permission denied/i);
    await rpc(A, `select public.slate_delete_mandate($1, false)`, [w.m]); expect(await count(`public.mandate_criteria where mandate_id = '${w.m}'`)).toBe(0);
  });

  it('the recruiter\'s findings and criteria are audited (unlike the derived scores)', async () => {
    const w = await world('G3'); await rpc(A, `select public.slate_save_mandate_criteria($1, '[{"text":"audit me","importance":"must"}]'::jsonb)`, [w.m]);
    expect(await count(`public.audit_log where table_name = 'mandate_criteria'`)).toBeGreaterThan(0);
  });
});
