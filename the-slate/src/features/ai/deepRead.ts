// The AI reader's actions, shared by the cards and the "read the rest" button: each one reads the documents on this device, asks the server, and stores the checked result.
import { api } from '../../data/api';
import { aiKey, callNotesOf, fitPayload, jdPayload, mergeRubric } from '../../domain/ai/payload';
import type { FitReading, JdReading } from '../../../supabase/functions/slate-ai/logic';
import type { MandateRow } from '../../domain/types';
import { textOf } from '../fit/scoring';
import { runAi } from './aiClient';

type Doc = { id: string; path: string; file_name: string };
export type Crit = { text: string; importance: string };
const saidOf = (findings: { key: string; topic: string; answer: string }[]) => findings.filter((f) => f.answer.trim());
export const jdKeyOf = (docId: string, criteria: Crit[]): string => aiKey(docId, criteria.map((c) => `${c.text}~${c.importance}`).sort().join('|'));
/** What a deep read depends on besides the CV and the job description: the rubric, the saved findings and the recruiter's comments. `base` is the key WITHOUT the call notes — if only the notes changed, the AI read can be refreshed on its own. */
export const fitBaseKeyOf = (jdDocId: string, cvId: string, rubric: { criterion: string; importance: string }[]): string => aiKey(jdDocId, cvId, rubric.map((x) => `${x.criterion}~${x.importance}`).join('|'));
export const notesKeyOf = (said: { key: string; answer: string }[], notes: string[] = []): string => aiKey(said.map((f) => `${f.key}~${f.answer}`).sort().join('|'), notes.join('␞'));
export const fitKeyOf = (jdDocId: string, cvId: string, rubric: { criterion: string; importance: string }[], said: { key: string; answer: string }[], notes: string[] = []): string =>
  aiKey(jdDocId, cvId, rubric.map((x) => `${x.criterion}~${x.importance}`).join('|'), said.map((f) => `${f.key}~${f.answer}`).sort().join('|'), ...(notes.length ? [notes.join('␞')] : []));

/** Reads the job description with the AI and stores the result. */
export async function readJd(mandate: MandateRow, jdDoc: Doc, criteria: Crit[], today: string): Promise<JdReading> {
  const text = await textOf('jd', jdDoc); if (!text || text.trim().length < 80) throw new Error('The job description has no readable text (it may be a scan). Upload a text PDF or a Word file.');
  const notes = (await api.comments({ mandateId: mandate.id })).filter((c) => !c.candidate_id).map((c) => c.body);
  const out = await runAi<JdReading>('jd', jdPayload(mandate, text, criteria, notes, today));
  await api.saveAiReview('jd', mandate.id, null, jdKeyOf(jdDoc.id, criteria), out.result, out.meta); return out.result;
}

/** The deep read of one candidate's CV against the job description (the JD is read first when it has not been). Stores the result. */
export async function deepRead(o: { mandate: MandateRow; jdDoc: Doc; criteria: Crit[]; candidateId: string; today: string; step?: (s: string) => void }): Promise<FitReading> {
  const { mandate, jdDoc, criteria, candidateId, today } = o; const step = o.step ?? (() => undefined);
  const [cand, cv, findings, jdRev, comments] = await Promise.all([api.candidate(candidateId), api.latestCv(candidateId), api.findings(candidateId, mandate.id), api.aiReview(mandate.id, 'jd'), api.comments({ candidateId })]);
  if (!cand) throw new Error('The candidate could not be found.'); if (!cv) throw new Error(`${cand.name} has no CV on file.`);
  step('Reading the job description and the CV…');
  const [jdText, cvText] = await Promise.all([textOf('jd', jdDoc), textOf('cv', cv)]);
  if (!jdText || jdText.trim().length < 80) throw new Error('The job description has no readable text.'); if (!cvText || cvText.trim().length < 80) throw new Error(`${cand.name}'s CV has no readable text (it may be a scan or a photo).`);
  let jd = (jdRev?.result ?? null) as JdReading | null;
  if (!jd) { step('Step 1 of 2 — diagnosing the job description…'); jd = await readJd(mandate, jdDoc, criteria, today); }
  const rubric = mergeRubric(jd, criteria); const said = saidOf(findings); const notes = callNotesOf(comments, candidateId, mandate.id);
  step(jdRev ? 'Reading the CV against the rubric…' : 'Step 2 of 2 — reading the CV against the rubric…');
  const out = await runAi<FitReading>('fit', fitPayload(mandate, cand, jdText, cvText, rubric, criteria, said.map((f) => ({ topic: f.topic, answer: f.answer })), today, notes));
  // the meta remembers what the read was made from, so a later change to ONLY the call notes can be told apart from a change to the CV or the JD
  await api.saveAiReview('fit', mandate.id, candidateId, fitKeyOf(jdDoc.id, cv.id, rubric, said, notes), out.result, { ...out.meta, base_key: fitBaseKeyOf(jdDoc.id, cv.id, rubric), notes_key: notesKeyOf(said, notes), notes_used: said.length + notes.length }); return out.result;
}
