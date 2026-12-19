import type { MC } from '../analytics';
import type { MandateView } from '../mandateFilters';
import type { ToolName } from './tools';
import { findMandates } from './tools';

/**
 * QUICK ANSWERS — the chat box's reader for plain questions, without any AI.
 * It turns "list all open mandates", "critical mandates in Mumbai", "status of VP Sales", "who is joining this month", "selected candidates for Acme"
 * into one of the chat's tools. `exact` is true when every word of the question was understood: then the answer needs no AI at all (instant and free);
 * otherwise the question goes to Claude when it is switched on, and this reading is the fallback when it is not.
 */
export interface Routed { name: ToolName; input: Record<string, unknown>; exact: boolean }

const flat = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();
const has = (words: string[], set: ReadonlySet<string>) => words.some((w) => set.has(w));
const S = (s: string): ReadonlySet<string> => new Set(s.split(' '));

const MANDATE_W = S('mandate mandates role roles position positions requirement requirements opening openings job jobs vacancy vacancies assignment assignments search searches');
const CAND_W = S('candidate candidates people person profile profiles applicant applicants shortlist shortlisted');
const JOIN_W = S('joining joiners joiner joins join doj');
const OVERVIEW_W = S('overview summary snapshot stats statistics numbers dashboard');
const STATUS_W = S('status update updates progress details detail');
const FILLER = S(`a an the of for in on at to from with by and or me my mine us our please can could would you i we want need show list give display see view check find get fetch pull tell is are was were be been being there any some
  all every total number count how many much what whats which who whom whose where when about that this these those it its as into any currently now today right just also only more less than`);
const VIEW_W: Record<string, MandateView> = { open: 'open', active: 'active', ongoing: 'open', live: 'open', closed: 'closed', filled: 'closed', idle: 'idle', inactive: 'idle', stalled: 'idle', stuck: 'idle', overdue: 'overdue', late: 'overdue', delayed: 'overdue', waiting: 'waiting', critical: 'critical', urgent: 'critical' };
const PRIORITY_W: Record<string, string> = { high: 'High', medium: 'Medium', low: 'Low' };
const STATUS_WORDS: Record<string, string> = { selected: 'selected', offered: 'offered', joined: 'joined', rejected: 'rejected', dropped: 'dropped', shortlisted: 'selected', live: 'live' };
const IGNORE_AFTER = S('priority priorities urgency level status state hold on');

const phrase = (t: string, p: string) => ` ${t} `.includes(` ${p} `);

export function routeQuestion(text: string, ctx: { mandates: MC[] }): Routed | null {
  const t = flat(text); if (!t) return null;
  let words = t.split(' ');

  // places and companies the data actually has, found as whole phrases ("in mumbai", "at tata power")
  const companies = [...new Set(ctx.mandates.map((x) => x.m.company_name).filter((c): c is string => !!c))].map(flat).filter((c) => c.length >= 3).sort((a, b) => b.length - a.length);
  const places = [...new Set(ctx.mandates.map((x) => x.m.location).filter((c): c is string => !!c))].map(flat).filter((c) => c.length >= 3).sort((a, b) => b.length - a.length);
  const strip = (p: string) => { words = flat(` ${words.join(' ')} `.replace(` ${p} `, ' ')).split(' ').filter(Boolean); };
  let company: string | undefined; let location: string | undefined;
  for (const c of companies) if (phrase(words.join(' '), c)) { company = c; strip(c); break; }
  for (const p of places) if (phrase(words.join(' '), p)) { location = p; strip(p); break; }
  const originalCase = (flatName: string, pick: (m: MC) => string | null | undefined) => ctx.mandates.map((x) => pick(x)).find((v) => v && flat(v) === flatName) ?? flatName;

  const rest = (extra: Iterable<string> = []) => { const drop = new Set(extra); return words.filter((w) => !FILLER.has(w) && !drop.has(w)); };

  // ---- who is joining
  if (has(words, JOIN_W)) {
    const n = t.match(/\b(\d{1,3})\s*days?\b/); const days = n ? Number(n[1]) : /\bweek\b/.test(t) ? 7 : /\bquarter\b/.test(t) ? 90 : 30;
    const left = rest([...JOIN_W, 'soon', 'upcoming', 'next', 'week', 'month', 'quarter', 'days', 'day', 'coming', 'expected', 'due', 'candidates', 'candidate', 'people', 'new', 'hires', 'hire', 'joiner']).filter((w) => !/^\d+$/.test(w));
    return { name: 'upcoming_joiners', input: { days }, exact: left.length === 0 };
  }

  // ---- numbers at a glance (only when no list of mandates / candidates is asked for)
  if (has(words, OVERVIEW_W) && !has(words, MANDATE_W) && !has(words, CAND_W)) return { name: 'get_overview', input: {}, exact: rest(OVERVIEW_W).length === 0 };
  if (!has(words, MANDATE_W) && !has(words, CAND_W) && !has(words, STATUS_W) && /\b(how many|total)\b/.test(t) && rest(['how', 'many', 'total']).length === 0) return { name: 'get_overview', input: {}, exact: true };

  // ---- candidates
  if (has(words, CAND_W)) {
    let status: string | undefined; const known = new Set<string>(CAND_W);
    for (const w of words) if (STATUS_WORDS[w]) { status = STATUS_WORDS[w]; known.add(w); }
    if (phrase(t, 'on hold')) { status = 'on_hold'; known.add('hold'); }
    if (phrase(t, 'in process') || phrase(t, 'in progress')) { status = 'active'; known.add('process'); known.add('progress'); }
    const left = rest([...known, 'on', 'hold', 'pipeline', 'pipelines']);
    const subject = left.join(' ');
    const input: Record<string, unknown> = {}; if (status) input.status = status;
    if (subject) { if (findMandates(ctx.mandates, subject).length) input.mandate = subject; else if (company) input.mandate = company; else input.search = subject; }
    else if (company) input.mandate = company;
    return { name: 'list_candidates', input, exact: left.length === 0 || (!!input.mandate && findMandates(ctx.mandates, String(input.mandate)).length > 0) };
  }

  // ---- the status of one mandate: "status of VP Sales", "how is the CFO search going", "tell me about the Acme role"
  const askedStatus = has(words, STATUS_W) || /\bhow (is|are|s)\b/.test(t) || /\btell me about\b/.test(t) || /\bwhere are we\b/.test(t);
  if (askedStatus && !(has(words, MANDATE_W) && !company && !location && rest([...STATUS_W, ...MANDATE_W]).length === 0 && /\b(all|every|my)\b/.test(t))) {
    const subject = rest([...STATUS_W, ...MANDATE_W, 'going', 'doing', 'progressing', 'how', 'tell', 'where']).join(' ');
    if (subject && findMandates(ctx.mandates, subject).length) return { name: 'get_mandate', input: { query: subject }, exact: true };
    if (!subject && !company && !location) return { name: 'list_mandates', input: { view: 'open' }, exact: true };
    if (company || location) return { name: 'list_mandates', input: { view: 'open', ...(company ? { company: originalCase(company, (x) => x.m.company_name) } : {}), ...(location ? { location: originalCase(location, (x) => x.m.location) } : {}) }, exact: !subject };
    return { name: 'get_mandate', input: { query: subject }, exact: false };
  }

  // ---- lists of mandates
  let view: MandateView | undefined; let priority: string | undefined; const known = new Set<string>(MANDATE_W);
  for (const w of words) { if (VIEW_W[w] && !(w === 'live' && has(words, CAND_W))) { view = view ?? VIEW_W[w]; known.add(w); } }
  if (phrase(t, 'on hold') || phrase(t, 'on-hold') || /\bheld\b/.test(t) || phrase(t, 'paused')) { view = 'on_hold'; known.add('hold'); known.add('paused'); known.add('held'); }
  if (phrase(t, 'near close') || phrase(t, 'closing soon') || phrase(t, 'about to close')) { view = 'near_close'; for (const w of ['near', 'close', 'closing', 'soon', 'about', 'to']) known.add(w); }
  if (phrase(t, 'on track')) { view = 'on_track'; known.add('track'); }
  if (phrase(t, 'closed') && phrase(t, 'cancelled')) view = 'closed';
  for (const w of words) if (PRIORITY_W[w] && (phrase(t, `${w} priority`) || phrase(t, `${w} urgency`) || phrase(t, `priority ${w}`))) { priority = PRIORITY_W[w]; known.add(w); }
  if (has(words, MANDATE_W) || view || priority || company || location) {
    const left = rest([...known, ...IGNORE_AFTER, 'priority', 'urgency']);
    const input: Record<string, unknown> = { view: view ?? (priority || company || location ? 'open' : 'open') };
    if (priority) input.priority = priority; if (company) input.company = originalCase(company, (x) => x.m.company_name); if (location) input.location = originalCase(location, (x) => x.m.location);
    // a leftover that names a mandate is a search; any other leftover means we did not understand everything
    if (left.length) { const subject = left.join(' '); if (findMandates(ctx.mandates, subject).length) { input.search = subject; return { name: 'list_mandates', input, exact: true }; } return { name: 'list_mandates', input, exact: false }; }
    return { name: 'list_mandates', input, exact: true };
  }

  // ---- just a name: "VP Sales Mumbai"
  const hits = findMandates(ctx.mandates, t);
  if (hits.length) return { name: 'get_mandate', input: { query: t }, exact: false };
  return null;
}

export const EXAMPLES = ['List all open mandates', 'Critical mandates', 'Which mandates are idle?', 'Who is joining soon?', 'Status of <mandate name>', 'Selected candidates'];
