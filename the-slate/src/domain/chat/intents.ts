import type { MC } from '../analytics';
import type { PipelineRow } from '../types';
import { findPeople } from './extra';
import type { Focus } from './exec';
import { findMandates } from './tools';

/**
 * The requests the chat understands WITHOUT any AI: the dashboard, a search plan for a mandate, interview prep for a candidate, one candidate's details, the recruiter's tasks.
 * `exact` means the words clearly name what is wanted (a mandate or person the data has, or the one open on screen); anything less goes to the AI planner when it is switched on.
 */
export interface Intent { name: 'dashboard' | 'search_strategy' | 'interview_prep' | 'get_candidate' | 'list_tasks'; args: Record<string, string>; exact: boolean }

const flat = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();
const has = (t: string, re: RegExp) => re.test(t);
const STOP = new Set(('a an the of for in on at to from with by and or me my mine us our please can could would you i we want need show give get tell see view find about this that these those it its as into now today just also any some all every is are was were be do does did have has had will shall should may might must not no yes how what which who whom whose where when why '
  + 'prep prepare preparation interview interviews call calls round screening discussion meeting questions question points point talking probe probing brief ask asking candidate candidates person profile details detail info information role mandate mandates position job search strategy keywords keyword boolean string strings plan sourcing find source dashboard snapshot overview next before start starting quick list tasks task agenda schedule calendar todo todos')
  .split(' '));

const PREP = /\b(prep(are|ped)?|interview (points|prep|questions|guide|plan|notes)|talking points|what (should|do|shall) i (ask|probe|cover|say)|things to (ask|probe)|brief me|get me ready|probe (into|on)|questions? (to ask|for))\b/;
const STRATEGY = /\b(keywords?|key words|search (strategy|plan|string|terms)|boolean( strings?| search)?|sourcing (plan|strategy)|where (do|can|should|to) i (find|source|look|search)|how (do|should|can) i (find|source|search for)|talent pools?)\b/;
const DASH = /\b(dashboard|snapshot|how are we doing|where do we stand|big picture|scoreboard)\b/;
const TASKS = /\b(my )?(tasks?|to-?dos?|agenda|schedule|calendar)\b/;
const ABOUT = /\b(who is|tell me about|details (of|on|for)|profile of|info (on|about)|show me|summary of|how is|status of)\b/;
const ADD = /\b(add|create|put|log|enter|remind|schedule (a|an|the|these|new|task|tasks|call|calls|meeting|follow))\b/;

/** The person (as the data has them) named in a sentence: the full name as a phrase, else a unique match on one of its words. */
export function personIn(text: string, pipeline: PipelineRow[]): { name: string; unique: boolean } | null {
  const t = ` ${flat(text)} `; const seen = new Map<string, string>();
  for (const p of pipeline) if (!seen.has(p.candidate_id)) seen.set(p.candidate_id, p.name);
  const full = [...seen.values()].filter((n) => flat(n).length >= 4 && t.includes(` ${flat(n)} `)).sort((a, b) => b.length - a.length);
  if (full.length) return { name: full[0], unique: true };
  const words = flat(text).split(' ').filter((w) => w.length >= 3 && !STOP.has(w)); const found = new Set<string>(); const hits: string[] = [];
  for (const w of words) for (const p of findPeople(pipeline, w)) { if (!found.has(p.candidate_id)) { found.add(p.candidate_id); hits.push(p.name); } }
  if (hits.length === 1) return { name: hits[0], unique: true };
  if (hits.length > 1) return { name: words.find((w) => findPeople(pipeline, w).length > 0) ?? words[0], unique: false };
  return null;
}
/** The mandate (title or company) named in a sentence, as the words that matched. */
function mandateIn(text: string, mandates: MC[]): string | null {
  const words = flat(text).split(' ').filter((w) => w.length >= 2 && !STOP.has(w)); if (!words.length) return null;
  for (let n = Math.min(5, words.length); n >= 1; n--) for (let i = 0; i + n <= words.length; i++) { const q = words.slice(i, i + n).join(' '); if (findMandates(mandates, q).length) return q; }
  return null;
}

export function routeIntent(text: string, ctx: { mandates: MC[]; pipeline: PipelineRow[] }, focus: Focus = {}): Intent | null {
  const t = flat(text); if (!t) return null;
  if (has(t, DASH) && !has(t, STRATEGY)) return { name: 'dashboard', args: {}, exact: true };
  if (has(t, TASKS) && !has(t, ADD) && !has(t, PREP) && !has(t, STRATEGY)) {
    const when = has(t, /\b(overdue|late|pending|missed)\b/) ? 'overdue' : has(t, /\b(tomorrow)\b/) ? 'tomorrow' : has(t, /\b(week|next 7)\b/) ? 'week' : 'today';
    if (has(t, /\b(my|show|list|what|which|how many|do i have|due)\b/)) return { name: 'list_tasks', args: { when }, exact: true };
  }
  if (has(t, PREP)) {
    const who = personIn(text, ctx.pipeline); const self = /\b(this|him|her|them)\b/.test(t) && !!focus.candidateId;
    if (who) return { name: 'interview_prep', args: { candidate: who.name }, exact: who.unique };
    if (self || focus.candidateId) return { name: 'interview_prep', args: { candidate: 'this candidate' }, exact: true };
  }
  if (has(t, STRATEGY)) {
    const m = mandateIn(text, ctx.mandates); if (m) return { name: 'search_strategy', args: { mandate: m }, exact: true };
    if (focus.mandateId) return { name: 'search_strategy', args: { mandate: 'this mandate' }, exact: true };
  }
  if (has(t, ABOUT) && !has(t, /\b(mandates?|roles?|positions?)\b/)) { const who = personIn(text, ctx.pipeline); if (who) return { name: 'get_candidate', args: { name: who.name }, exact: who.unique }; }
  return null;
}
