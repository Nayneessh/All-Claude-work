import { supabase, must, friendlyError } from '../lib/supabase';
import { jdStore, cvStore, safeName, docMime } from '../lib/storage';
import { mergeSettings } from '../lib/settings';
import { levelLabel } from '../domain/titleLevel';
import type { Activity, Agency, AppNotification, Candidate, CandidateFile, Comment, ConfigKind, ConfigOption, MandateAgency, MandateDocument, MandateRow, PipelineRow,
  FitScoreFull, FitScoreRow, MandateCriterion, ScreeningFinding, SopDoc, Step, StatusHistory, Task, TaskDone, TaskOverride, MandateAssignment, Recruiter } from '../domain/types';
import type { MandateInput } from '../domain/nl/mandateParser';
import type { CandidateInput } from '../domain/nl/candidateParser';
import type { FunnelRow, ActivityRow } from '../domain/analytics';
import type { DateStr } from '../lib/time';

export interface FlowRaw { candidate_id: string; mandate_id: string | null; from_stage: string | null; to_stage: string; to_status: string; changed_at: string }
const PAGE = 1000;
/** PostgREST caps responses; fetch every page so dashboards never silently truncate. */
async function all<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const chunk = await must(build(from, from + PAGE - 1));
    out.push(...chunk);
    if (chunk.length < PAGE) return out;
  }
}

const titled = (m: MandateRow): MandateRow => ({ ...m, level: levelLabel(m.title) });
export const api = {
  // ---------------------------------------------------------------- mandates
  // the level is read from the job title (no separate hiring level any more); the stored value is left alone in the database
  mandates: async () => (await all<MandateRow>((a, b) => supabase.from('v_mandate_overview').select('*').order('created_at', { ascending: false }).range(a, b))).map(titled),
  mandate: async (id: string) => { const r = (await must(supabase.from('v_mandate_overview').select('*').eq('id', id).maybeSingle())) as MandateRow | null; return r ? titled(r) : null; },
  saveMandate: async (input: Partial<MandateInput> & { id?: string }) => (await must(supabase.rpc('slate_save_mandate', { p: input }))) as string,
  /** Changes only the priority (stored as `urgency`: Low / Medium / High / Critical). Nothing else on the mandate is touched, and it is not counted as activity (the idle clock is not reset). */
  setMandateUrgency: async (id: string, urgency: 'Low' | 'Medium' | 'High' | 'Critical') => { await must(supabase.from('mandates').update({ urgency }).eq('id', id).select('id').single()); },
  setMandateStatus: async (id: string, status: 'active' | 'on_hold' | 'closed' | 'cancelled', note: string | null) => {
    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { status, status_note: note, status_changed_at: now };
    if (status === 'closed') { patch.closed_at = now; patch.close_outcome = 'filled'; patch.close_note = note; }
    else if (status === 'cancelled') { patch.closed_at = now; patch.close_outcome = 'cancelled'; patch.close_note = note; }
    else { patch.closed_at = null; patch.close_outcome = null; patch.close_note = null; }
    await must(supabase.from('mandates').update(patch).eq('id', id).select('id').single());
  },
  companies: () => all<{ id: string; name: string }>((a, b) => supabase.from('companies').select('id,name').order('name').range(a, b)),
  renameCompany: async (id: string, name: string) => { await must(supabase.from('companies').update({ name: name.trim() }).eq('id', id).select('id').single()); },
  agencies: () => all<Agency>((a, b) => supabase.from('agencies').select('*').order('name').range(a, b)),
  /** Which recruiter each mandate is handed to (none = the owner's own). */
  assignments: () => all<MandateAssignment>((a, b) => supabase.from('mandate_assignments').select('mandate_id,member_id,member_name').range(a, b)),
  /** The owner's recruiters (limited-access profiles); a profile sees only itself. */
  recruiters: async () => (await must(supabase.from('slate_members').select('user_id,username').order('username'))) as Recruiter[],
  assignMandate: async (mandateId: string, memberId: string | null) => (await must(supabase.rpc('slate_assign_mandate', { p_mandate: mandateId, p_member: memberId }))) as { assigned: boolean; member?: string },
  mandateAgencies: () => all<MandateAgency>((a, b) => supabase.from('mandate_agencies').select('id,mandate_id,agency_id,shared_at').range(a, b)),
  saveAgency: async (a: Partial<Agency> & { name: string }) => {
    if (a.id) await must(supabase.from('agencies').update({ name: a.name.trim(), kind: a.kind, contact_name: a.contact_name, email: a.email, phone: a.phone, notes: a.notes, active: a.active }).eq('id', a.id).select('id').single());
    else await must(supabase.from('agencies').insert({ name: a.name.trim(), kind: a.kind ?? 'agency', contact_name: a.contact_name, email: a.email, phone: a.phone, notes: a.notes }).select('id').single());
  },
  setShared: async (id: string, shared: boolean) => { await must(supabase.from('mandate_agencies').update({ shared_at: shared ? new Date().toISOString() : null }).eq('id', id).select('id').single()); },
  addMandateAgency: async (mandateId: string, name: string) => {
    const agencyId = (await must(supabase.rpc('slate_upsert_agency', { p_name: name, p_kind: 'consultant' }))) as string;
    await must(supabase.from('mandate_agencies').upsert({ mandate_id: mandateId, agency_id: agencyId, shared_at: new Date().toISOString() }, { onConflict: 'mandate_id,agency_id', ignoreDuplicates: true }).select('id'));
  },
  removeMandateAgency: async (id: string) => { await must(supabase.from('mandate_agencies').delete().eq('id', id).select('id')); },
  documents: (mandateId: string) => must(supabase.from('mandate_documents').select('*').eq('mandate_id', mandateId).order('created_at', { ascending: false })) as Promise<MandateDocument[]>,
  /** Stores the job description; `text` (read on this device) is kept so candidates can be scored against it. Returns the new document's id. */
  uploadJd: async (mandateId: string, userId: string, file: File, text?: string | null) => {
    const path = `${userId}/${mandateId}/${Date.now()}-${safeName(file.name)}`;
    await jdStore.upload(path, file);
    let id: string;
    try {
      id = ((await must(supabase.from('mandate_documents').insert({ mandate_id: mandateId, kind: 'jd', file_name: file.name, path, size: file.size, mime: docMime(file) }).select('id').single())) as { id: string }).id;
    } catch (e) { throw new Error(friendlyError(e)); }
    if (text) await api.saveFileText('jd', id, text).catch(() => undefined); // the score can read the file later if this fails
    return id;
  },
  documentUrl: (path: string, download?: string) => jdStore.url(path, { download }),

  // ---------------------------------------------------------------- candidates
  pipeline: () => all<PipelineRow>((a, b) => supabase.from('v_candidate_pipeline').select('*').order('added_at', { ascending: false }).range(a, b)),
  candidateCount: async () => { const { count, error } = await supabase.from('candidates').select('id', { count: 'exact', head: true }); if (error) throw new Error(friendlyError(error)); return count ?? 0; },
  searchCandidates: async (p: { q?: string; mandate?: string; status?: string; stage?: string; source?: string; location?: string; limit?: number; offset?: number }) => {
    const rows = (await must(supabase.rpc('slate_search_candidates', { p_q: p.q || null, p_mandate: p.mandate || null, p_status: p.status || null, p_stage: p.stage || null,
      p_source: p.source || null, p_location: p.location || null, p_limit: p.limit ?? 24, p_offset: p.offset ?? 0 }))) as { total: number; candidate: Candidate }[];
    return { total: rows.length ? Number(rows[0].total) : 0, rows: rows.map((r) => r.candidate) };
  },
  candidate: async (id: string) => (await must(supabase.from('candidates').select('*').eq('id', id).maybeSingle())) as Candidate | null,
  candidatePipeline: (id: string) => must(supabase.from('v_candidate_pipeline').select('*').eq('candidate_id', id).order('stage_updated_at', { ascending: false })) as Promise<PipelineRow[]>,
  saveCandidate: async (input: Partial<CandidateInput> & { id?: string }) => (await must(supabase.rpc('slate_save_candidate', { p: input }))) as string,
  setStage: async (a: { candidate: string; mandate: string; stage: string; reason?: string; comment?: string; joiningDate?: string | null; offeredCtc?: string | null; joiningStatus?: string | null }) =>
    must(supabase.rpc('slate_set_candidate_stage', { p_candidate: a.candidate, p_mandate: a.mandate, p_stage: a.stage, p_reason: a.reason ?? null, p_comment: a.comment ?? null,
      p_joining_date: a.joiningDate || null, p_offered_ctc: a.offeredCtc || null, p_joining_status: a.joiningStatus || null })),
  setRounds: async (assocId: string, rounds: unknown[]) => { await must(supabase.from('candidate_mandates').update({ rounds }).eq('id', assocId).select('id').single()); },
  setJoining: async (assocId: string, patch: { joining_date?: string | null; joining_status?: string | null; offered_ctc?: string | null }) => { await must(supabase.from('candidate_mandates').update(patch).eq('id', assocId).select('id').single()); },
  associate: async (candidateId: string, mandateId: string) => { await must(supabase.from('candidate_mandates').insert({ candidate_id: candidateId, mandate_id: mandateId }).select('id').single()); },
  history: (candidateId: string) => must(supabase.from('candidate_status_history').select('*').eq('candidate_id', candidateId).order('changed_at', { ascending: false })) as Promise<StatusHistory[]>,
  rawAssociations: (candidateId: string) => must(supabase.from('candidate_mandates').select('id,mandate_id,rounds').eq('candidate_id', candidateId)) as Promise<{ id: string; mandate_id: string; rounds: unknown }[]>,
  files: (candidateId: string) => must(supabase.from('candidate_files').select('*').eq('candidate_id', candidateId).order('created_at', { ascending: false })) as Promise<CandidateFile[]>,
  /** `mandateId` is optional: a CV can be kept for a person who is not linked to any mandate yet. */
  /** Stores the CV; `text` (read on this device) is kept so it can be scored against job descriptions. Returns the new file's id. */
  uploadCv: async (candidateId: string, mandateId: string | null, userId: string, file: File, text?: string | null) => {
    const path = `${userId}/${candidateId}/${Date.now()}-${safeName(file.name)}`;
    await cvStore.upload(path, file);
    const id = ((await must(supabase.from('candidate_files').insert({ candidate_id: candidateId, mandate_id: mandateId, kind: 'cv', file_name: file.name, path, size: file.size, mime: docMime(file) }).select('id').single())) as { id: string }).id;
    if (text) await api.saveFileText('cv', id, text).catch(() => undefined);
    return id;
  },
  // ---------------------------------------------------------------- fit scores (CV vs job description) — computed on this device, stored here
  fileText: async (kind: 'cv' | 'jd', id: string) => {
    const r = (await must(supabase.from(kind === 'cv' ? 'candidate_file_text' : 'mandate_document_text').select('body').eq(kind === 'cv' ? 'file_id' : 'doc_id', id).maybeSingle())) as { body: string } | null;
    return r?.body ?? null;
  },
  saveFileText: async (kind: 'cv' | 'jd', id: string, body: string) => {
    const text = body.slice(0, 2_000_000);
    if (kind === 'cv') await must(supabase.from('candidate_file_text').upsert({ file_id: id, body: text }, { onConflict: 'file_id' }).select('body'));
    else await must(supabase.from('mandate_document_text').upsert({ doc_id: id, body: text }, { onConflict: 'doc_id' }).select('body'));
  },
  latestCv: async (candidateId: string) => (await must(supabase.from('candidate_files').select('id,file_name,path,created_at').eq('candidate_id', candidateId).eq('kind', 'cv').order('created_at', { ascending: false }).limit(1).maybeSingle())) as { id: string; file_name: string; path: string; created_at: string } | null,
  currentJd: async (mandateId: string) => (await must(supabase.from('mandate_documents').select('id,file_name,path,created_at').eq('mandate_id', mandateId).eq('kind', 'jd').eq('is_current', true).maybeSingle())) as { id: string; file_name: string; path: string; created_at: string } | null,
  /** The newest CV of each of these candidates (id only) — to tell who has a CV and whether a score is still based on it. */
  cvIds: async (candidateIds: string[]) => {
    const out = new Map<string, string>(); if (!candidateIds.length) return out;
    for (let i = 0; i < candidateIds.length; i += 80) { // in chunks: a long list of ids would not fit in one request address
      const rows = (await must(supabase.from('candidate_files').select('id,candidate_id,created_at').in('candidate_id', candidateIds.slice(i, i + 80)).eq('kind', 'cv').order('created_at', { ascending: false }))) as { id: string; candidate_id: string }[];
      for (const r of rows) if (!out.has(r.candidate_id)) out.set(r.candidate_id, r.id);
    }
    return out;
  },
  mandateScores: (mandateId: string) => must(supabase.from('candidate_scores').select('candidate_id,mandate_id,score,band,engine,cv_file_id,jd_doc_id,inputs_key,computed_at').eq('mandate_id', mandateId)) as Promise<FitScoreRow[]>,
  candidateScores: (candidateId: string) => must(supabase.from('candidate_scores').select('*').eq('candidate_id', candidateId)) as Promise<FitScoreFull[]>,
  fit: async (candidateId: string, mandateId: string) => (await must(supabase.from('candidate_scores').select('*').eq('candidate_id', candidateId).eq('mandate_id', mandateId).maybeSingle())) as FitScoreFull | null,
  // extra criteria for a mandate (beyond the JD) and the recruiter's findings after a screening call — both feed the score
  criteria: (mandateId: string) => must(supabase.from('mandate_criteria').select('id,mandate_id,text,importance,position').eq('mandate_id', mandateId).order('position')) as Promise<MandateCriterion[]>,
  saveCriteria: async (mandateId: string, list: { text: string; importance: 'must' | 'important' | 'nice' }[]) => (await must(supabase.rpc('slate_save_mandate_criteria', { p_mandate: mandateId, p: list }))) as number,
  findings: (candidateId: string, mandateId: string) => must(supabase.from('screening_findings').select('id,candidate_id,mandate_id,key,topic,kind,verdict,magnitude,answer,updated_at').eq('candidate_id', candidateId).eq('mandate_id', mandateId).order('created_at')) as Promise<ScreeningFinding[]>,
  mandateFindings: (mandateId: string) => must(supabase.from('screening_findings').select('id,candidate_id,mandate_id,key,topic,kind,verdict,magnitude,answer,updated_at').eq('mandate_id', mandateId)) as Promise<ScreeningFinding[]>,
  saveFinding: async (f: { candidate_id: string; mandate_id: string; key: string; topic: string; kind: 'skill' | 'general'; verdict: ScreeningFinding['verdict']; magnitude: number; answer: string }) => { await must(supabase.from('screening_findings').upsert(f, { onConflict: 'candidate_id,mandate_id,key' }).select('id')); },
  deleteFinding: async (id: string) => { await must(supabase.from('screening_findings').delete().eq('id', id).select('id')); },
  saveFit: async (r: Omit<FitScoreFull, 'computed_at'>) => { await must(supabase.from('candidate_scores').upsert({ ...r, computed_at: new Date().toISOString() }, { onConflict: 'candidate_id,mandate_id' }).select('score')); },
  cvUrl: (path: string, download?: string) => cvStore.url(path, { download }),

  // ---------------------------------------------------------------- comments / steps / activity
  comments: (f: { mandateId?: string; candidateId?: string }) => {
    let q = supabase.from('comments').select('*').order('created_at', { ascending: false }).limit(200);
    if (f.candidateId) q = q.eq('candidate_id', f.candidateId); else if (f.mandateId) q = q.eq('mandate_id', f.mandateId);
    return must(q) as Promise<Comment[]>;
  },
  addComment: async (c: { mandateId: string | null; candidateId?: string | null; body: string }) => { await must(supabase.from('comments').insert({ mandate_id: c.mandateId, candidate_id: c.candidateId ?? null, body: c.body.trim() }).select('id').single()); },
  steps: (f: { mandateId?: string; candidateId?: string }) => {
    let q = supabase.from('steps').select('id,scope,mandate_id,candidate_id,seq,phase,title,hint,status,due_date,follow_up_date,note,completed_at,is_adhoc').order('seq');
    if (f.candidateId) q = q.eq('candidate_id', f.candidateId); else if (f.mandateId) q = q.eq('mandate_id', f.mandateId).eq('scope', 'mandate');
    return must(q) as Promise<Step[]>;
  },
  /** A checklist step the recruiter adds to a candidate (it belongs to one of the candidate's mandates). */
  addStep: async (a: { mandateId: string; candidateId: string; title: string; dueDate?: string | null; seq: number }) => { await must(supabase.from('steps').insert({ scope: 'candidate', mandate_id: a.mandateId, candidate_id: a.candidateId, seq: a.seq, phase: 'Added by you', title: a.title.trim(), is_adhoc: true, status: 'todo', due_date: a.dueDate || null }).select('id').single()); },
  deleteStep: async (id: string) => { await must(supabase.from('steps').delete().eq('id', id).select('id').single()); },
  setStep: async (id: string, patch: { status?: Step['status']; due_date?: string | null; note?: string | null }) => {
    const p: Record<string, unknown> = { ...patch };
    if (patch.status) p.completed_at = patch.status === 'done' ? new Date().toISOString() : null;
    await must(supabase.from('steps').update(p).eq('id', id).select('id').single());
  },
  activities: (mandateId: string) => must(supabase.from('recruitment_activities').select('id,mandate_id,candidate_id,kind,meaningful,summary,detail,occurred_at').eq('mandate_id', mandateId).order('occurred_at', { ascending: false }).limit(100)) as Promise<Activity[]>,
  activitySummary: async (sinceIso: string) => ((await must(supabase.rpc('slate_activity_summary', { p_since: sinceIso }))) as ActivityRow[]),
  /** Every status/stage change, reduced to what the dashboards plot (trends and the "ever reached" funnel). Paged so nothing is silently cut off. */
  flowRaw: () => all<FlowRaw>((a, b) => supabase.from('candidate_status_history').select('candidate_id,mandate_id,from_stage,to_stage,to_status,changed_at').order('changed_at').order('id').range(a, b)),
  funnel: async (mandate?: string) => (await must(supabase.rpc('slate_funnel', { p_mandate: mandate ?? null }))) as FunnelRow[],

  // ---------------------------------------------------------------- config / settings
  config: async () => { await must(supabase.rpc('slate_ensure_defaults')); return all<ConfigOption>((a, b) => supabase.from('config_options').select('id,kind,key,label,sort_order,active,meta').order('sort_order').range(a, b)); },
  saveConfig: async (o: { id?: string; kind: ConfigKind; label: string; key?: string; sort_order?: number; active?: boolean; meta?: Record<string, unknown> }) => {
    if (o.id) await must(supabase.from('config_options').update({ label: o.label.trim(), sort_order: o.sort_order, active: o.active, meta: o.meta }).eq('id', o.id).select('id').single());
    else await must(supabase.from('config_options').insert({ kind: o.kind, key: o.key!, label: o.label.trim(), sort_order: o.sort_order ?? 100, meta: o.meta ?? {} }).select('id').single());
  },
  // ---------------------------------------------------------------- AI reader (stored results; see docs/AI.md)
  aiReview: async (mandateId: string, kind: 'jd' | 'fit' | 'call', candidateId?: string | null) => {
    const q = supabase.from('ai_reviews').select('id,kind,inputs_key,result,meta,created_by,updated_at').eq('mandate_id', mandateId).eq('kind', kind);
    return (await must(candidateId ? q.eq('candidate_id', candidateId).maybeSingle() : q.is('candidate_id', null).maybeSingle())) as { id: string; kind: string; inputs_key: string; result: unknown; meta: Record<string, unknown>; created_by: string | null; updated_at: string } | null;
  },
  /** The AI score of every candidate of a mandate that has been deep-read. */
  aiFits: async (mandateId: string) => (await must(supabase.from('ai_reviews').select('candidate_id, inputs_key, score:result->rubric_score, band:result->>band').eq('mandate_id', mandateId).eq('kind', 'fit'))) as { candidate_id: string; inputs_key: string; score: number | null; band: string | null }[],
  /** The AI score and confidence of one candidate on each mandate that has been deep-read. */
  aiFitsOfCandidate: async (candidateId: string) => (await must(supabase.from('ai_reviews').select('mandate_id, score:result->rubric_score, confidence:result->>confidence').eq('candidate_id', candidateId).eq('kind', 'fit'))) as { mandate_id: string; score: number | null; confidence: string | null }[],
  saveAiReview: async (kind: 'jd' | 'fit' | 'call', mandateId: string, candidateId: string | null, key: string, result: unknown, meta: unknown) =>
    (await must(supabase.rpc('slate_save_ai_review', { p_kind: kind, p_mandate: mandateId, p_candidate: candidateId, p_key: key, p_result: result, p_meta: meta }))) as string,
  settingsRaw: async (dataUid?: string | null) => (await must(dataUid ? supabase.from('app_settings').select('data').eq('user_id', dataUid).maybeSingle() : supabase.from('app_settings').select('data').maybeSingle())) as { data: unknown } | null,
  saveSettings: async (userId: string, current: unknown, patch: Record<string, unknown>) => {
    await must(supabase.from('app_settings').upsert({ user_id: userId, data: mergeSettings(current, patch) }, { onConflict: 'user_id' }).select('user_id').single());
  },

  // ---------------------------------------------------------------- The Slate
  tasks: () => all<Task>((a, b) => supabase.from('slate_tasks').select('*').is('archived_at', null).order('sort_order').order('created_at').range(a, b)),
  done: (from: DateStr, to: DateStr) => all<TaskDone>((a, b) => supabase.from('slate_done').select('task_id,day,completed_at,undone_at').gte('day', from).lte('day', to).range(a, b)),
  overrides: (from: DateStr, to: DateStr) => all<TaskOverride>((a, b) => supabase.from('slate_overrides').select('id,task_id,day,new_day,start_time,sched_minutes').or(`and(day.gte.${from},day.lte.${to}),and(new_day.gte.${from},new_day.lte.${to})`).range(a, b)),
  saveTask: async (t: Partial<Task> & { title: string }) => {
    const row = {
      title: t.title.trim(), parent_id: t.parent_id ?? null, repeat: t.repeat ?? 'once', start_date: t.start_date, due_time: t.due_time ?? null, notes: t.notes ?? null,
      difficulty: t.difficulty ?? 'moderate', est_minutes: t.est_minutes ?? 30, category: t.category ?? null, reminder_time: t.reminder_time ?? null, followup_minutes: t.followup_minutes ?? null,
      rec_days: t.repeat === 'custom' ? t.rec_days : null, rec_every_weeks: t.rec_every_weeks ?? 1, end_date: t.end_date ?? null, xp: t.xp ?? 10,
    };
    if (t.id) { const patch: Record<string, unknown> = { ...row }; if (t.sched_minutes !== undefined) patch.sched_minutes = t.sched_minutes; return must(supabase.from('slate_tasks').update(patch).eq('id', t.id).select('id').single()); }
    return must(supabase.from('slate_tasks').insert(row).select('id').single());
  },
  /** Many tasks in ONE request: either every task is created or none is. Returns how many. */
  saveTasks: async (list: (Partial<Task> & { title: string })[]): Promise<number> => {
    if (!list.length) return 0;
    const rows = list.map((t) => ({ title: t.title.trim(), parent_id: null, repeat: t.repeat ?? 'once', start_date: t.start_date, due_time: t.due_time ?? null, notes: t.notes ?? null, difficulty: t.difficulty ?? 'moderate',
      est_minutes: t.est_minutes ?? 30, category: t.category?.trim() || null, reminder_time: t.reminder_time ?? null, followup_minutes: t.followup_minutes ?? null, rec_days: t.repeat === 'custom' ? t.rec_days : null, rec_every_weeks: 1, end_date: null, xp: t.xp ?? 10 }));
    const data = (await must(supabase.from('slate_tasks').insert(rows).select('id'))) as { id: string }[];
    return data.length;
  },
  setTaskDate: async (id: string, date: DateStr) => { await must(supabase.from('slate_tasks').update({ start_date: date }).eq('id', id).select('id').single()); },
  archiveTask: async (id: string, archived: boolean) => { await must(supabase.from('slate_tasks').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id').single()); },
  setDone: async (task: string, day: DateStr, done: boolean) => { await must(supabase.rpc('slate_set_task_done', { p_task: task, p_day: day, p_done: done })); },
  moveTask: async (a: { task: string; day: DateStr; newDay: DateStr; start: string; minutes: number; scope: 'this' | 'series' }) =>
    must(supabase.rpc('slate_move_task', { p_task: a.task, p_day: a.day, p_new_day: a.newDay, p_start: a.start, p_minutes: a.minutes, p_scope: a.scope })),

  // ---------------------------------------------------------------- delete (permanent; one atomic database function per kind, then the stored files)
  /** What a delete would remove — for the confirmation dialog. */
  deletePreview: async (kind: 'candidate' | 'mandate' | 'task' | 'agency', id: string) => (await must(supabase.rpc('slate_delete_preview', { p_kind: kind, p_id: id }))) as Record<string, number | string>,
  /** Deletes the person and everything of theirs; returns how many stored files could not be removed. */
  deleteCandidate: async (id: string) => {
    const r = (await must(supabase.rpc('slate_delete_candidate', { p_id: id }))) as { name: string; cv_paths: string[] };
    return { name: r.name, filesLeft: await cvStore.remove(r.cv_paths) };
  },
  deleteMandate: async (id: string, withCandidates: boolean) => {
    const r = (await must(supabase.rpc('slate_delete_mandate', { p_id: id, p_with_candidates: withCandidates }))) as { name: string; jd_paths: string[]; cv_paths: string[]; candidates_deleted: number };
    return { name: r.name, candidates: r.candidates_deleted, filesLeft: (await jdStore.remove(r.jd_paths)) + (await cvStore.remove(r.cv_paths)) };
  },
  unlinkCandidate: async (candidate: string, mandate: string) => { await must(supabase.rpc('slate_unlink_candidate', { p_candidate: candidate, p_mandate: mandate })); },
  deleteDocument: async (kind: 'cv' | 'jd', id: string) => { const path = (await must(supabase.rpc('slate_delete_document', { p_kind: kind, p_id: id }))) as string; return (kind === 'cv' ? cvStore : jdStore).remove([path]); },
  deleteTask: async (id: string) => (await must(supabase.rpc('slate_delete_task', { p_id: id }))) as { tasks: number; completions: number },
  deleteAgency: async (id: string) => (await must(supabase.rpc('slate_delete_agency', { p_id: id }))) as { name: string; mandates: number },
  /** A company with no mandates (the database refuses otherwise, so a company in use can never be removed by accident). */
  deleteCompany: async (id: string) => { await must(supabase.from('companies').delete().eq('id', id).select('id')); },
  deleteComment: async (id: string) => { await must(supabase.from('comments').delete().eq('id', id).select('id')); },
  /** Everything stored about one candidate or mandate as one JSON document (file contents excluded) — offered before a delete. */
  exportRecord: async (kind: 'candidate' | 'mandate', id: string) => {
    const stamp = { exported_at: new Date().toISOString(), note: 'A copy taken before deleting. Stored files (CV / JD) are not included; their names are.' };
    if (kind === 'candidate') {
      const [candidate, pipeline, history, comments, files, steps, findings] = await Promise.all([api.candidate(id), api.candidatePipeline(id), api.history(id), api.comments({ candidateId: id }), api.files(id), api.steps({ candidateId: id }), must(supabase.from('screening_findings').select('mandate_id,topic,kind,verdict,magnitude,answer,updated_at').eq('candidate_id', id))]);
      return { ...stamp, kind, candidate, pipeline, history, comments, files: files.map((f) => ({ file_name: f.file_name, size: f.size, created_at: f.created_at })), steps, screening_findings: findings };
    }
    const [mandate, pipe, documents, comments, steps, criteria, findings] = await Promise.all([api.mandate(id), api.pipeline(), api.documents(id), api.comments({ mandateId: id }), api.steps({ mandateId: id }), api.criteria(id), api.mandateFindings(id)]);
    return { ...stamp, kind, mandate, candidates: pipe.filter((p) => p.mandate_id === id), documents: documents.map((d) => ({ file_name: d.file_name, kind: d.kind, size: d.size, created_at: d.created_at })), comments, steps, extra_criteria: criteria, screening_findings: findings };
  },

  // ---------------------------------------------------------------- notifications, SOP, push, audit, backups
  notifications: () => must(supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(60)) as Promise<AppNotification[]>,
  markRead: async (ids: string[]) => { if (ids.length) await must(supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids).select('id')); },
  /** Inserts an in-app notification once (the unique dedupe key is shared with the server job). Returns true only if THIS call created it. */
  localNotice: async (n: { kind: string; title: string; body?: string; link?: string; dedupe: string }): Promise<boolean> => {
    const { data, error } = await supabase.from('notifications').upsert({ kind: n.kind, title: n.title, body: n.body ?? null, link: n.link ?? null, dedupe_key: n.dedupe }, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }).select('id');
    if (error) throw new Error(friendlyError(error));
    return (data?.length ?? 0) > 0;
  },
  sop: async () => (await must(supabase.rpc('slate_ensure_sop'))) as SopDoc,
  saveSop: async (id: string, body: string, expectedUpdatedAt: string) => {
    const { data, error } = await supabase.from('sop_documents').update({ body }).eq('id', id).eq('updated_at', expectedUpdatedAt).select('id,title,body,updated_at');
    if (error) throw new Error(friendlyError(error));
    return (data?.[0] ?? null) as SopDoc | null; // null => someone else changed it
  },
  sopRevisions: (sopId: string) => must(supabase.from('sop_revisions').select('id,body,saved_at').eq('sop_id', sopId).order('saved_at', { ascending: false }).limit(20)) as Promise<{ id: string; body: string; saved_at: string }[]>,
  audit: (limit = 100) => must(supabase.from('audit_log').select('id,table_name,row_id,action,changes,at').order('at', { ascending: false }).limit(limit)) as Promise<{ id: number; table_name: string; row_id: string | null; action: string; changes: unknown; at: string }[]>,
  backups: () => must(supabase.from('backup_runs').select('*').order('started_at', { ascending: false }).limit(15)) as Promise<{ id: string; started_at: string; finished_at: string | null; status: string; path: string | null; size_bytes: number | null; row_counts: Record<string, number>; verified: boolean; error: string | null }[]>,
  vapidKey: async () => (await must(supabase.rpc('slate_vapid_public_key'))) as string | null,
  savePush: async (sub: { endpoint: string; p256dh: string; auth: string; userAgent: string }) => { await must(supabase.from('push_subscriptions').upsert({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, user_agent: sub.userAgent }, { onConflict: 'endpoint' }).select('id')); },
  pushCount: async () => { const { count } = await supabase.from('push_subscriptions').select('id', { count: 'exact', head: true }); return count ?? 0; },
};

/** Every table a user owns, for the "download everything" export. */
export const EXPORT_TABLES = ['mandate_criteria', 'screening_findings', 'companies', 'agencies', 'mandates', 'mandate_agencies', 'mandate_documents', 'candidates', 'candidate_mandates', 'candidate_status_history', 'candidate_files', 'comments',
  'steps', 'reminders', 'recruitment_activities', 'config_options', 'slate_tasks', 'slate_done', 'slate_overrides', 'sop_documents', 'notifications', 'app_settings', 'audit_log'] as const;
export async function exportEverything(): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const t of EXPORT_TABLES) out[t] = await all<unknown>((a, b) => supabase.from(t).select('*').range(a, b));
  return out;
}
