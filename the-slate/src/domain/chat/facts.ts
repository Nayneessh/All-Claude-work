import type { JdReading } from '../../../supabase/functions/slate-ai/logic';
import { MAX_FACTS } from '../../../supabase/functions/slate-ai/chat';
import { execCall, type ExecEnv, type Outcome } from './exec';
import { digestOf } from './tools';
import { radar, signalsText } from '../signals';

/**
 * THE RECORDS THE ASSISTANT MAY WRITE FROM. When a free-form message goes to the AI, it can carry a short digest of what is on the recruiter's screen, so the model can
 * brief, plan, draft and recommend ("write a client update for this mandate", "plan my day") instead of only fetching lists. The digest is built from the SAME look-ups
 * that fill the chat's cards — names, titles, companies, places, stages, statuses, scores, task titles and times — so it holds nothing that the recruiter is not looking
 * at: never a phone number, an e-mail address, pay, a notice period, a CV, a note or a comment. The server removes identifiers once more and masks the name of a
 * confidential client.
 */
const TASKISH = /\b(task|tasks|plan|day|today|tomorrow|overdue|schedule|agenda|calendar|slate|to-?do|time-?block|prioriti[sz]e)\b/i;
const OVERVIEWISH = /\b(brief|briefing|summar\w*|attention|priorit\w*|overview|snapshot|status|pipeline|week|focus|behind|risk\w*|health|idle|how (am|are) (i|we)|where do (i|we) stand|what should i|what next|monday|morning)\b/i;

/** The words that ask for a view of the future, an opinion on risk or a steer. */
const PREDICTISH = /\b(predict\w*|forecast\w*|will (it|this|that|they|he|she|the|my|our|we|i)|going to (close|join|slip|fill)|close by|fill by|likely|chance|probab\w*|risk\w*|on time|slip\w*|drop\w*|counsel\w*|advis\w*|advice|worried|nervous|hesitat\w*|radar|outlook|what should i do|first)\b/i;

const take = (parts: string[], title: string, o: Outcome) => { if (o.kind === 'result' && o.result.ok) parts.push(`## ${title}\n${digestOf(o.result)}`); };

/** Which part of the portal a question needs, decided by the app (never by the model): the page that is open, plus tasks or the dashboard when the words ask for them. */
export async function gatherFacts(question: string, env: ExecEnv): Promise<string> {
  const parts: string[] = []; const { candidateId, mandateId } = env.focus;
  try { const notes = (await env.data.memory?.().catch(() => []))?.slice(0, 40) ?? []; if (notes.length) parts.push(`## WHAT YOU HAVE LEARNED ABOUT THIS RECRUITER (follow these)\n${notes.map((n) => `- ${n.replace(/\s+/g, ' ').slice(0, 300)}`).join('\n').slice(0, 2400)}`); } catch { /* no notes */ }
  try {
    if (candidateId) {
      const o = await execCall('get_candidate', {}, env);
      if (o.kind === 'result' && o.result.ok) take(parts, 'THE CANDIDATE ON SCREEN', o);
      else { const c = await env.data.candidateBasic?.(candidateId).catch(() => null); if (c) parts.push(`## THE CANDIDATE ON SCREEN\n${c.name}${c.role ? ` — ${c.role}` : ''}${c.location ? `; based in ${c.location}` : ''}. Not on any mandate yet.`); } // someone in the Talent Pool who is on no mandate has no pipeline row
    }
    if (mandateId) {
      const m = env.ctx.mandates.find((x) => x.m.id === mandateId);
      take(parts, 'THE MANDATE ON SCREEN', await execCall('get_mandate', {}, env));
      if (m) {
        take(parts, 'CANDIDATES ON THIS MANDATE', await execCall('list_candidates', { mandate: m.m.title, status: 'all', limit: 20 }, env));
        const scores = await env.data.mandateScores?.(mandateId).catch(() => []) ?? [];
        if (scores.length) { const name = new Map(env.ctx.pipeline.filter((p) => p.mandate_id === mandateId).map((p) => [p.candidate_id, p.name])); const lines = scores.filter((s) => name.has(s.candidate_id)).slice(0, 20).map((s) => `- ${name.get(s.candidate_id)}: AI read ${s.ai ?? 'not read yet'}`); if (lines.length) parts.push(`## AI SCORES (out of 100)\n${lines.join('\n')}`); }
        const jd = (await env.data.strategy(mandateId).catch(() => null))?.jd; if (jd) parts.push(jdBrief(jd));
      }
    }
    // the app's own predictions (arithmetic on the recruiter's records, no model): always attached for the page that is open, and for the whole desk when the question is about the future, risk or priorities
    const rad = radar(env.ctx.mandates, env.ctx.pipeline, env.ctx.today);
    const mine = candidateId ? rad.joiners.filter((j) => j.candidateId === candidateId) : [];
    const sig = signalsText({ mandate: mandateId ? rad.mandates.find((x) => x.id === mandateId) ?? null : null, joining: mine, radar: (!candidateId && !mandateId && OVERVIEWISH.test(question)) || PREDICTISH.test(question) ? rad : null });
    if (sig) parts.push(sig);
    if (TASKISH.test(question)) { take(parts, 'TASKS TODAY', await execCall('list_tasks', { when: 'today' }, env)); take(parts, 'TASKS OVERDUE', await execCall('list_tasks', { when: 'overdue' }, env)); }
    if (OVERVIEWISH.test(question) || (TASKISH.test(question) && !candidateId && !mandateId)) take(parts, 'THE DASHBOARD', await execCall('dashboard', {}, env));
  } catch { /* whatever could be gathered is still useful; the question goes without the rest */ }
  return parts.join('\n\n').slice(0, MAX_FACTS);
}

/** The AI reading of the job description, in a few lines (only when one was made): what the role is and what must be true. */
export function jdBrief(jd: Pick<JdReading, 'headline' | 'must_haves'>): string {
  const musts = jd.must_haves.slice(0, 6).map((x) => `- ${x.item}`).join('\n');
  return `## THE JOB IN BRIEF (from the AI reading of the job description)\n${jd.headline}${musts ? `\nMust-haves:\n${musts}` : ''}`;
}

/** Names of clients that must not leave the app (confidential mandates). */
export const confidentialNames = (env: ExecEnv): string[] => [...new Set(env.ctx.mandates.filter((x) => x.m.confidential && x.m.company_name && x.m.company_name.trim().length >= 3).map((x) => x.m.company_name!.trim()))].slice(0, 12);
