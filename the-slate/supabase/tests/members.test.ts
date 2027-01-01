import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { A, B, as, failure, freshDb, q } from './harness';

/** Limited-access profiles: what a member (SUBJECT_01) can and cannot do, proven on a real Postgres with the production migrations. */
const M = '33333333-3333-4333-8333-333333333333';
let db: PGlite; let mandate: string; let cand: string; let cand2: string;
const rpc = <T = unknown>(uid: string, sql: string, params: unknown[] = []) => as(db, uid, async () => (await db.query<T>(sql, params)).rows);
const save = async (uid: string, fn: string, obj: object) => (await rpc<{ id: string }>(uid, `select public.${fn}($1::jsonb) id`, [JSON.stringify(obj)]))[0].id;
const count = async (uid: string, table: string, where = 'true') => Number((await rpc<{ n: string }>(uid, `select count(*) n from public.${table} where ${where}`))[0].n);

beforeAll(async () => {
  db = await freshDb();
  await db.exec(`insert into public.allowed_emails (email) values ('subject_01@members.example.test'); insert into auth.users (id, email) values ('${M}', 'subject_01@members.example.test');
    insert into public.slate_members (user_id, owner_id, username) values ('${M}', '${A}', 'SUBJECT_01')`);
  await rpc(A, `select public.slate_ensure_defaults()`); await rpc(B, `select public.slate_ensure_defaults()`);
  mandate = await save(A, 'slate_save_mandate', { title: 'Plant Head', company: 'Acme Steel', location: 'Pune', positions: 1 });
  cand = await save(A, 'slate_save_candidate', { name: 'Owner Candidate', current_company: 'Foo Ltd', mandate_id: mandate });
  await rpc(A, `insert into public.comments (mandate_id, body) values ($1, 'mandate note by the owner')`, [mandate]);
  await rpc(A, `insert into public.slate_tasks (title, start_date) values ('owner private task', current_date)`);
  await rpc(B, `select public.slate_save_candidate('{"name":"Someone Else"}')`);
});

describe('members: what a member can read', () => {
  it('sees the owner\'s mandates, candidates, stages, comments and history — and nothing of another account', async () => {
    expect(await count(M, 'mandates')).toBe(1); expect(await count(M, 'candidates')).toBe(1); expect(await count(M, 'candidate_mandates')).toBe(1);
    expect(await count(M, 'config_options')).toBeGreaterThan(10); expect(await count(M, 'comments')).toBe(1);
    expect(await count(M, 'recruitment_activities')).toBeGreaterThan(0); expect(await count(M, 'candidate_status_history')).toBeGreaterThan(0);
    expect((await rpc<{ title: string }>(M, `select title from public.v_mandate_overview`))[0].title).toBe('Plant Head');
    expect(await count(M, 'candidates', `name = 'Someone Else'`)).toBe(0);
  });
  it('the funnel and the candidate search work for a member exactly as for the owner', async () => {
    const own = await rpc(A, `select stage_key, reached, current_count from public.slate_funnel(null)`); const mem = await rpc(M, `select stage_key, reached, current_count from public.slate_funnel(null)`);
    expect(mem.length).toBeGreaterThan(5); expect(mem).toEqual(own);
    expect((await rpc<{ total: string }>(M, `select total from public.slate_search_candidates('owner', null, null, null, null, null, 10, 0) limit 1`))[0]?.total).toBeDefined();
  });
  it('nothing is private to the owner except what the member was not given: audit log, SOP, the owner\'s tasks', async () => {
    expect(await count(M, 'audit_log')).toBe(0); expect(await count(M, 'sop_documents')).toBe(0); expect(await count(M, 'slate_tasks')).toBe(0);
    expect(await count(A, 'slate_tasks')).toBe(1);
  });
  it('a member cannot read the members table of anyone else, nor change it', async () => {
    expect(await count(M, 'slate_members')).toBe(1); expect(await count(A, 'slate_members'), 'the owner must NOT see the members table: the app decides who is a profile by reading it, so an owner with one recruiter would look like that recruiter').toBe(0); expect(await count(B, 'slate_members'), 'another account sees none').toBe(0);
    for (const sql of [`insert into public.slate_members (user_id, owner_id, username) values ('${B}', '${M}', 'EVIL_01')`, `update public.slate_members set owner_id = '${B}'`, `delete from public.slate_members`])
      expect(await failure(rpc(M, sql)), sql).not.toBeNull();
  });
});

describe('members: mandates and settings are read-only', () => {
  it('cannot create, edit, delete or move a mandate, however they try', async () => {
    expect(await failure(rpc(M, `select public.slate_save_mandate('{"title":"Mine now"}')`))).not.toBeNull();
    expect(await failure(rpc(M, `insert into public.mandates (title, company) values ('Sneaky', 'X')`))).not.toBeNull();
    expect(await failure(rpc(M, `insert into public.mandates (user_id, title, company) values ('${A}', 'Sneaky', 'X')`))).not.toBeNull();
    await rpc(M, `update public.mandates set title = 'Changed', urgency = 'Low'`); await rpc(M, `delete from public.mandates`);
    expect((await q<{ title: string; urgency: string }>(db, `select title, urgency from public.mandates`))[0].title).toBe('Plant Head');
    expect(await failure(rpc(M, `select public.slate_save_mandate($1::jsonb)`, [JSON.stringify({ id: mandate, title: 'Hijacked' })]))).not.toBeNull();
    expect(await failure(rpc(M, `select public.slate_delete_mandate($1, false)`, [mandate]))).not.toBeNull();
    expect((await q(db, `select 1 from public.mandates where title = 'Plant Head'`)).length).toBe(1);
  });
  it('cannot edit criteria, agencies, companies, stage names or the settings', async () => {
    for (const sql of [`insert into public.config_options (kind, key, label) values ('source', 'x', 'X')`, `insert into public.agencies (name) values ('Evil Agency')`, `insert into public.companies (name) values ('Evil Co')`,
      `insert into public.app_settings (data) values ('{}')`, `select public.slate_upsert_agency('Evil Agency')`, `select public.slate_save_mandate_criteria($1::uuid, '[{"text":"x","importance":"must"}]')`.replace('$1', `'${mandate}'`)])
      expect(await failure(rpc(M, sql)), sql).not.toBeNull();
    await rpc(M, `update public.config_options set label = 'Hacked'`); await rpc(M, `delete from public.config_options`);
    expect(await count(A, 'config_options', `label = 'Hacked'`)).toBe(0); expect(await count(A, 'config_options')).toBeGreaterThan(10);
  });
  it('slate_ensure_defaults seeds nothing for a member', async () => {
    await rpc(M, `select public.slate_ensure_defaults()`); expect((await q(db, `select 1 from public.config_options where user_id = '${M}'`)).length).toBe(0);
  });
});

describe('members: the talent pool is theirs to add to and edit', () => {
  it('adding a candidate puts it in the OWNER\'s workspace (the owner sees it), and the audit log says who did it', async () => {
    cand2 = await save(M, 'slate_save_candidate', { name: 'Added By Member', current_company: 'Bar Ltd', mandate_id: mandate });
    expect((await q<{ user_id: string }>(db, `select user_id from public.candidates where id = '${cand2}'`))[0].user_id).toBe(A);
    expect((await q<{ user_id: string }>(db, `select user_id from public.candidate_mandates where candidate_id = '${cand2}'`))[0].user_id).toBe(A);
    expect(await count(A, 'candidates', `id = '${cand2}'`)).toBe(1);
    const log = await q<{ user_id: string; actor: string }>(db, `select user_id, actor from public.audit_log where table_name = 'candidates' and row_id = '${cand2}'`);
    expect(log).toEqual([{ user_id: A, actor: M }]);
    expect((await q(db, `select 1 from public.recruitment_activities where candidate_id = '${cand2}' and user_id = '${A}'`)).length).toBeGreaterThan(0);
  });
  it('can edit a candidate\'s profile, move the stage and see the history', async () => {
    await save(M, 'slate_save_candidate', { id: cand, name: 'Owner Candidate', current_company: 'Foo Ltd', designation: 'Head Ops', current_ctc: '50 lakhs' });
    expect((await q<{ designation: string }>(db, `select designation from public.candidates where id = '${cand}'`))[0].designation).toBe('Head Ops');
    await rpc(M, `select public.slate_set_candidate_stage($1, $2, 'r1', null, 'Good call')`, [cand, mandate]);
    expect((await q<{ stage: string }>(db, `select stage from public.candidate_mandates where candidate_id = '${cand}'`))[0].stage).toBe('r1');
    expect((await q(db, `select 1 from public.comments where candidate_id = '${cand}' and body = 'Good call' and user_id = '${A}'`)).length).toBe(1);
    expect(await failure(rpc(M, `select public.slate_set_candidate_stage($1, $2, 'rejected')`, [cand, mandate]))).not.toBeNull(); // a reason is still required
    await rpc(M, `select public.slate_set_candidate_stage($1, $2, 'rejected', 'Salary too high')`, [cand, mandate]);
  });
  it('can add a comment on a candidate, but not on a mandate, and cannot delete comments', async () => {
    await rpc(M, `insert into public.comments (mandate_id, candidate_id, body) values ($1, $2, 'Second call booked')`, [mandate, cand]);
    expect((await q<{ user_id: string }>(db, `select user_id from public.comments where body = 'Second call booked'`))[0].user_id).toBe(A);
    expect(await failure(rpc(M, `insert into public.comments (mandate_id, body) values ($1, 'note on the mandate')`, [mandate]))).not.toBeNull();
    await rpc(M, `delete from public.comments`); expect(await count(A, 'comments')).toBeGreaterThanOrEqual(3);
  });
  it('can store a fit score, record a finding (and remove it again) and keep a checklist step on a candidate', async () => {
    await rpc(M, `insert into public.candidate_scores (candidate_id, mandate_id, score, band, result, engine) values ($1, $2, 72, 'good', '{}', 'fit-4')`, [cand, mandate]);
    expect((await q<{ user_id: string }>(db, `select user_id from public.candidate_scores where candidate_id = '${cand}'`))[0].user_id).toBe(A);
    await rpc(M, `insert into public.screening_findings (candidate_id, mandate_id, key, topic, kind, verdict, magnitude, answer) values ($1, $2, 'k', 'Topic', 'skill', 'confirmed', 1, 'answer')`, [cand, mandate]);
    await rpc(M, `delete from public.screening_findings`); expect(await count(A, 'screening_findings')).toBe(0);
    await rpc(M, `insert into public.steps (scope, mandate_id, candidate_id, seq, title) values ('candidate', $1, $2, 1, 'Send the JD')`, [mandate, cand]);
    await rpc(M, `update public.steps set status = 'done'`); expect((await q<{ status: string }>(db, `select status from public.steps where title = 'Send the JD'`))[0].status).toBe('done');
    expect(await failure(rpc(M, `insert into public.steps (scope, mandate_id, seq, title) values ('mandate', $1, 1, 'Mandate step')`, [mandate]))).not.toBeNull();
  });
  it('cannot delete a candidate, a CV, a link or a score, directly or through the delete functions', async () => {
    await rpc(M, `delete from public.candidates`); await rpc(M, `delete from public.candidate_mandates`); await rpc(M, `delete from public.candidate_scores`);
    expect(await count(A, 'candidates')).toBe(2); expect(await count(A, 'candidate_mandates')).toBe(2); expect(await count(A, 'candidate_scores')).toBe(1);
    for (const sql of [`select public.slate_delete_candidate($1)`, `select public.slate_unlink_candidate($1, '${mandate}')`]) expect(await failure(rpc(M, sql, [cand])), sql).not.toBeNull();
    expect(await count(A, 'candidates')).toBe(2); expect(await count(A, 'candidate_mandates')).toBe(2);
  });
  it('cannot give a row away: no row can be moved out of the owner\'s workspace or created in the member\'s own', async () => {
    expect(await failure(rpc(M, `update public.candidates set user_id = '${M}'`))).not.toBeNull(); // refused outright, not silently ignored
    expect(await count(A, 'candidates')).toBe(2); expect(await count(M, 'candidates', `user_id = '${M}'`)).toBe(0);
    await rpc(M, `insert into public.candidates (user_id, name) values ('${M}', 'Private by trick')`);
    expect((await q<{ user_id: string }>(db, `select user_id from public.candidates where name = 'Private by trick'`))[0].user_id).toBe(A);
    expect(await failure(rpc(M, `insert into public.candidates (user_id, name) values ('${B}', 'Into another account')`))).toBeNull(); // forced to the owner, never to B
    expect(await count(B, 'candidates', `name = 'Into another account'`)).toBe(0);
  });
});

describe('members: the Slate is their own', () => {
  it('a member adds, edits, completes and deletes their own tasks; the owner never sees them and they never see the owner\'s', async () => {
    await rpc(M, `insert into public.slate_tasks (title, start_date) values ('member task', current_date)`);
    const id = (await rpc<{ id: string }>(M, `select id from public.slate_tasks`))[0].id;
    expect(await count(M, 'slate_tasks')).toBe(1); expect(await count(A, 'slate_tasks', `title = 'member task'`)).toBe(0);
    await rpc(M, `update public.slate_tasks set title = 'member task (edited)' where id = $1`, [id]);
    await rpc(M, `select public.slate_set_task_done($1, current_date, true)`, [id]); expect(await count(M, 'slate_done')).toBe(1); expect(await count(A, 'slate_done')).toBe(0);
    await rpc(M, `select public.slate_delete_task($1)`, [id]); expect(await count(M, 'slate_tasks')).toBe(0); expect(await count(A, 'slate_tasks')).toBe(1);
  });
  it('the owner\'s tasks cannot be reached by the member by id either', async () => {
    const ownerTask = (await rpc<{ id: string }>(A, `select id from public.slate_tasks`))[0].id;
    await rpc(M, `update public.slate_tasks set title = 'stolen' where id = $1`, [ownerTask]); await rpc(M, `delete from public.slate_tasks where id = $1`, [ownerTask]);
    expect(await failure(rpc(M, `select public.slate_delete_task($1)`, [ownerTask]))).not.toBeNull();
    expect((await q<{ title: string }>(db, `select title from public.slate_tasks where id = '${ownerTask}'`))[0].title).toBe('owner private task');
  });
});

describe('members: files', () => {
  const put = (uid: string, bucket: string, name: string) => failure(rpc(uid, `insert into storage.objects (bucket_id, name) values ($1, $2)`, [bucket, name]));
  beforeAll(async () => {
    await db.exec(`insert into storage.objects (bucket_id, name) values ('cvs', '${A}/c1/cv.pdf'), ('jds', '${A}/m1/jd.pdf'), ('cvs', '${B}/c9/other.pdf')`);
  });
  it('a member reads the owner\'s JDs and CVs, not another account\'s', async () => {
    const n = async (b: string) => Number((await rpc<{ n: string }>(M, `select count(*) n from storage.objects where bucket_id = $1`, [b]))[0].n);
    expect(await n('cvs')).toBe(1); expect(await n('jds')).toBe(1);
  });
  it('a member can add a CV to the owner\'s folder, but not a JD, and cannot write elsewhere', async () => {
    expect(await put(M, 'cvs', `${A}/c2/new.pdf`)).toBeNull();
    expect(await put(M, 'jds', `${A}/m1/new-jd.pdf`)).not.toBeNull(); expect(await put(M, 'cvs', `${B}/c9/x.pdf`)).not.toBeNull();
  });
  it('a member cannot delete or replace a file', async () => {
    await rpc(M, `delete from storage.objects where bucket_id = 'cvs'`); await rpc(M, `update storage.objects set name = 'x/y.pdf' where bucket_id = 'cvs'`);
    expect((await q(db, `select 1 from storage.objects where name = '${A}/c1/cv.pdf'`)).length).toBe(1);
  });
});

describe('AI results are stored once and shared', () => {
  const save = (uid: string, kind: string, m: string, c: string | null, key: string, result: object) => rpc<{ id: string }>(uid, `select public.slate_save_ai_review($1, $2, $3, $4, $5::jsonb, '{"model":"x"}') id`, [kind, m, c, key, JSON.stringify(result)]);
  it('the owner saves a JD diagnosis and a candidate reading; saving again replaces, it does not add', async () => {
    await save(A, 'jd', mandate, null, 'k1', { headline: 'one' }); await save(A, 'jd', mandate, null, 'k2', { headline: 'two' });
    await save(A, 'fit', mandate, cand, 'f1', { summary: 'first' });
    expect(await count(A, 'ai_reviews')).toBe(2); expect((await q<{ inputs_key: string }>(db, `select inputs_key from public.ai_reviews where kind = 'jd'`))[0].inputs_key).toBe('k2');
  });
  it('a limited-access profile reads them, adds and replaces them inside the owner\'s workspace, and cannot delete them', async () => {
    expect(await count(M, 'ai_reviews')).toBe(2);
    await save(M, 'call', mandate, cand, 'c1', { opening: 'by member' }); await save(M, 'fit', mandate, cand, 'f2', { summary: 'by member' });
    const rows = await q<{ kind: string; user_id: string; created_by: string; inputs_key: string }>(db, `select kind, user_id, created_by, inputs_key from public.ai_reviews order by kind`);
    expect(rows.map((r) => r.user_id)).toEqual([A, A, A]); expect(rows.find((r) => r.kind === 'call')?.created_by).toBe(M); expect(rows.find((r) => r.kind === 'fit')?.inputs_key).toBe('f2');
    await rpc(M, `delete from public.ai_reviews`); expect(await count(A, 'ai_reviews')).toBe(3);
  });
  it('another account sees none, and nobody can store a result against someone else\'s mandate or candidate', async () => {
    expect(await count(B, 'ai_reviews')).toBe(0);
    expect(await failure(save(B, 'jd', mandate, null, 'x', { headline: 'x' }))).not.toBeNull();
    expect(await failure(save(M, 'fit', mandate, '00000000-0000-4000-8000-000000000000', 'x', { s: 1 }))).not.toBeNull();
    expect(await failure(save(A, 'jd', mandate, cand, 'x', { s: 1 }))).not.toBeNull(); // a JD diagnosis belongs to the mandate, not a candidate
  });
  it('deleting a candidate removes what was stored about them, and the delete still works', async () => {
    const c3 = await save(A, 'fit', mandate, cand2, 'f9', { summary: 'x' }); expect(c3).toHaveLength(1);
    await rpc(A, `select public.slate_delete_candidate($1)`, [cand2]); expect(await count(A, 'ai_reviews', `candidate_id = '${cand2}'`)).toBe(0); expect(await count(A, 'ai_reviews')).toBe(3);
  });
});

describe('members: the owner is unaffected', () => {
  it('the owner still creates, edits and deletes everything of their own, and still cannot see another account', async () => {
    const m2 = await save(A, 'slate_save_mandate', { title: 'Another Mandate', company: 'Acme Steel' });
    await save(A, 'slate_save_mandate', { id: m2, title: 'Another Mandate (edited)' });
    await rpc(A, `select public.slate_delete_mandate($1, false)`, [m2]);
    expect(await count(A, 'mandates')).toBe(1); expect(await count(A, 'candidates', `name = 'Someone Else'`)).toBe(0);
    expect(await count(A, 'audit_log')).toBeGreaterThan(5); expect(await count(B, 'mandates')).toBe(0);
  });
});

describe('assigning a mandate to a recruiter', () => {
  it('the owner assigns, re-assigns and clears; the recruiter and the owner both see it; the name travels with the row', async () => {
    expect((await rpc<{ r: { assigned: boolean; member: string } }>(A, `select public.slate_assign_mandate($1, $2) r`, [mandate, M]))[0].r).toEqual({ assigned: true, member: 'SUBJECT_01' });
    expect(await count(A, 'mandate_assignments')).toBe(1); expect(await count(M, 'mandate_assignments')).toBe(1);
    expect((await rpc<{ member_name: string }>(M, `select member_name from public.mandate_assignments`))[0].member_name).toBe('SUBJECT_01');
    expect((await rpc<{ r: { assigned: boolean } }>(A, `select public.slate_assign_mandate($1, null) r`, [mandate]))[0].r).toEqual({ assigned: false }); expect(await count(A, 'mandate_assignments')).toBe(0);
  });
  it('a recruiter can neither assign nor write the table directly; nobody else can assign on the owner\'s mandate; the owner lists their recruiters through a function, never through the table', async () => {
    expect((await failure(rpc(M, `select public.slate_assign_mandate($1, $2)`, [mandate, M])))?.message ?? '').toMatch(/Only the owner/);
    expect((await failure(rpc(M, `insert into public.mandate_assignments (mandate_id, member_id, member_name) values ($1, $2, 'SUBJECT_01')`, [mandate, M])))?.message ?? '').toMatch(/row-level|violat|permission/i);
    expect((await failure(rpc(B, `select public.slate_assign_mandate($1, $2)`, [mandate, M])))?.message ?? '').toMatch(/Not your mandate/);
    expect((await failure(rpc(A, `select public.slate_assign_mandate($1, $2)`, [mandate, B])))?.message ?? '').toMatch(/Not one of your recruiters/);
    expect((await rpc<{ username: string }>(A, `select username from public.slate_my_recruiters()`)).map((r) => r.username)).toEqual(['SUBJECT_01']); expect(await rpc(B, `select * from public.slate_my_recruiters()`)).toHaveLength(0); expect(await rpc(M, `select * from public.slate_my_recruiters()`), 'a profile has no recruiters of its own').toHaveLength(0); expect(await count(A, 'slate_members')).toBe(0); expect(await count(B, 'slate_members')).toBe(0);
  });
  it('deleting the mandate removes its assignment; the assignment never leaks to another account', async () => {
    await rpc(A, `select public.slate_assign_mandate($1, $2)`, [mandate, M]); expect(await count(B, 'mandate_assignments')).toBe(0);
    const tmp = await save(A, 'slate_save_mandate', { title: 'Temp', company: 'Tmp Co' }); await rpc(A, `select public.slate_assign_mandate($1, $2)`, [tmp, M]); expect(await count(A, 'mandate_assignments')).toBe(2);
    await rpc(A, `select public.slate_delete_mandate($1, false)`, [tmp]); expect(await count(A, 'mandate_assignments')).toBe(1);
    await rpc(A, `select public.slate_assign_mandate($1, null)`, [mandate]);
  });
});

describe('what the assistant has learned', () => {
  it('each person keeps their own notes; another account, and the owner vs a recruiter, never read each other\'s', async () => {
    await rpc(A, `insert into public.ai_memory (kind, text) values ('preference', 'Always write offers as 75 percent fixed and 25 percent variable')`); await rpc(M, `insert into public.ai_memory (text) values ('Keep messages under 60 words')`);
    expect(await count(A, 'ai_memory')).toBe(1); expect(await count(M, 'ai_memory')).toBe(1); expect(await count(B, 'ai_memory')).toBe(0);
    expect((await rpc<{ text: string }>(A, `select text from public.ai_memory`))[0].text).toMatch(/75 percent fixed/);
  });
  it('a note cannot be written for someone else, is trimmed, must be a real sentence, and can be deleted only by its owner', async () => {
    expect((await failure(rpc(M, `insert into public.ai_memory (user_id, text) values ('${A}', 'forged note for the owner')`)))?.message ?? '').toMatch(/row-level|violat/i);
    expect((await failure(rpc(A, `insert into public.ai_memory (text) values ('no')`)))?.message ?? '').toMatch(/check|violat/i);
    await rpc(A, `insert into public.ai_memory (text) values ('   padded note   ')`); expect((await rpc<{ text: string }>(A, `select text from public.ai_memory where text like '%padded%'`))[0].text).toBe('padded note');
    await rpc(M, `delete from public.ai_memory where text like '%padded%'`); expect(await count(A, 'ai_memory', `text like '%padded%'`)).toBe(1);
    await rpc(A, `delete from public.ai_memory where text like '%padded%'`); expect(await count(A, 'ai_memory', `text like '%padded%'`)).toBe(0);
  });
  it('at most 100 notes each, and an update is not possible (a note is replaced, not edited in place)', async () => {
    await rpc(B, `insert into public.ai_memory (text) select 'note number ' || g from generate_series(1, 100) g`); expect(await count(B, 'ai_memory')).toBe(100);
    expect((await failure(rpc(B, `insert into public.ai_memory (text) values ('one too many')`)))?.message ?? '').toMatch(/100 notes/);
    expect((await failure(rpc(B, `update public.ai_memory set text = 'changed'`)))?.message ?? '').toMatch(/permission|denied/i);
  });
});
