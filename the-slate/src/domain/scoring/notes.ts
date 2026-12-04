import { countEntry } from './match';
import { normalise, prepare, tokenize, type Prepared } from './text';

/**
 * What the recruiter typed after speaking to the candidate, read as evidence — exactly like the CV.
 * Nothing here is a score and nothing is typed in as a number: each sentence of the notes is read for the things the job description
 * (and the mandate's extra criteria) ask about, and for whether the sentence says the candidate HAS it, has it PARTLY, or does NOT have it.
 * It reads words, not meaning (like the rest of the engine), so the report always shows what it understood — rewrite the note if it got it wrong.
 * Deterministic, on the device, no network and no model.
 */
export type Stance = 'yes' | 'partly' | 'no';
export const STANCE_FACTOR: Record<Stance, number> = { yes: 1, partly: 0.5, no: 0 };
export interface NoteIn { key: string; answer: string }
/** Anything that can be searched for in a text: a JD skill, industry, degree or one of the recruiter's extra criteria. */
export type TermLike = Parameters<typeof countEntry>[1] & { label: string };

interface Clause { p: Prepared; commaBefore: boolean[]; /** says nothing about what the candidate has (unsure, unchecked, or about the role) */ unsure: boolean; cues: Cue[] }
export interface PreparedNote { key: string; answer: string; clauses: Clause[] }
type Cue = 'nn' | 'neg' | 'part' | null; // nn = "no / without / none" (negates a thing), neg = "not / never / n't" (negates a verb), part = "limited / some / only …"

// ------------------------------------------------------------------------------------------------ the word lists
const NOUN_NEG = new Set(['no', 'without', 'none', 'nor', 'neither', 'zero', 'nil', 'nothing']);
const VERB_NEG = new Set(['not', 'never', 'nope', 'cannot', 'unable', 'unfamiliar', 'inexperienced', 'unaware', 'lack', 'lacks', 'lacking', 'absent', 'unwilling', 'neither']);
const PARTIAL = new Set(['some', 'limited', 'basic', 'basics', 'little', 'bit', 'partial', 'partially', 'partly', 'exposure', 'exposed', 'familiar', 'familiarity', 'theoretical', 'theory', 'learning', 'beginner', 'shadowed', 'shadowing',
  'assisted', 'supported', 'helped', 'indirect', 'indirectly', 'briefly', 'occasionally', 'rarely', 'minimal', 'superficial', 'surface', 'vague', 'evasive', 'generic', 'hesitant', 'struggled', 'only']);
/** After "not", these soften rather than deny ("not directly" = partly; "not really" / "not at all" = no). */
const SOFTENS_NOT = new Set(['directly', 'fully', 'entirely', 'deeply', 'extensively', 'much', 'heavily', 'exactly', 'completely', 'thoroughly']);
/** "no problem", "no doubt", "not bad" — fixed phrases that are not denials. */
const NO_IDIOM = new Set(['problem', 'problems', 'issue', 'issues', 'worries', 'worry', 'concern', 'concerns', 'doubt', 'doubts', 'hesitation', 'objection', 'objections']);
/** Words that start a new, positive claim after a negation ("no Oracle, has SAP"; "not a job hopper and handled SAP"). */
const POSITIVE = new Set(['has', 'have', 'had', 'having', 'did', 'does', 'is', 'are', 'was', 'were', 'handled', 'led', 'managed', 'worked', 'done', 'implemented', 'built', 'delivered', 'runs', 'owns', 'strong', 'good', 'expert', 'solid', 'extensive', 'deep', 'hands', 'yes', 'also', 'he', 'she', 'they', 'candidate']);
/** "a little over / a bit more than …" is a size, not a softening. */
const QUANTITY = new Set(['over', 'more', 'under', 'less', 'early', 'later', 'longer', 'shorter']);
const JOINERS = new Set(['and', 'also', 'plus', 'then', 'while']);
/** A sentence that says nothing about what the candidate has ("will check", "not sure", "asked about it"): it gives no evidence either way. */
const UNSURE = /\b(?:not sure|unsure|not certain|uncertain|unclear|not clear|maybe|might|possibly|probably|perhaps|to check|will check|needs? to (?:check|verify|confirm|ask)|needs? checking|to verify|yet to (?:confirm|check|verify)|to confirm|tbc|tbd|(?<!no )doubtful|(?<!no )doubt|asked (?:about|him|her|them)|will ask|to ask|pending|(?:could not|couldn't|did not|didn't|not) (?:confirm|verify)|not confirmed|unverified|(?:not|never|nothing) (?:probed|established|stated|specified|known|given|asked|covered|explored|tested|clarified|discussed|mentioned|shared)|untested|unknown|unspecified|first close|close (?:the|this|these)|follow[- ]?up|align (?:this|these|on)|next round|to be (?:discussed|explored|probed|verified|confirmed|checked|clarified)|verify)\b/;
/** What the recruiter said TO the candidate, or about the role, describes the job — it says nothing about what the candidate has. */
const TELLING = /\b(?:we|i) (?:told|explained|shared|pitched|described|stressed|mentioned|said)\b|\b(?:told|explained to|shared with|pitched to) (?:him|her|them|the candidate)\b|\b(?:the|this) (?:role|position|job|mandate|opening)\b|\bour (?:pitch|client|clients|company|role|team)\b|\bwe (?:do|are|have|offer)\b/;
/** A heading that introduces such a section ("What we told him", "About the role"): everything under it is skipped until the next heading. */
const TOLD_HEADING = /\b(?:what|how) (?:we|i) (?:told|said|explained|shared|pitched)\b|\bpitch\b|\babout (?:the|this) (?:role|client|company|position|mandate|job)\b|\b(?:role|position|job) (?:details|description|summary)\b|\bjd\b|\bbrief\b/i;
/** "No data center work at other companies" limits the denial to somewhere else — it is not a denial. */
const LIMITERS = new Set(['other', 'others', 'elsewhere', 'earlier', 'before', 'previously', 'previous', 'recently', 'lately']);
const RELOC_NEG = new Set(['reluctant', 'unwilling', 'hesitant', 'unlikely', 'rooted']);
const RELOC_PART = new Set(['depends', 'conditional', 'if', 'subject', 'provided']);
/** "will relocate only if the package is right" is a condition, not a yes. */
const CONDITION = new Set(['if', 'only', 'depends', 'subject', 'provided', 'unless', 'once', 'when', 'after', 'conditional']);

const SPLIT = /[!?;\n\r]+|(?<!\d)\.|\.(?!\d)|\s+(?:but|however|although|though|whereas|except|apart from|other than)\s+/i;

// ------------------------------------------------------------------------------------------------ reading a note
function cueMap(tokens: string[], extraNeg?: Set<string>, extraPart?: Set<string>): Cue[] {
  const out: Cue[] = new Array(tokens.length).fill(null);
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i]; const next = tokens[i + 1];
    if (w === 'no' && next && NO_IDIOM.has(next)) { i++; continue; }          // "no problem", "no doubt"
    if (w === 'not' && next === 'bad') { i++; continue; }
    if ((w === 'little' || w === 'bit') && next && QUANTITY.has(next)) continue; // "a little over 8 years"
    if (w === 'not' && next && SOFTENS_NOT.has(next)) { out[i] = 'part'; i++; continue; } // "not directly"
    if (NOUN_NEG.has(w)) out[i] = 'nn';
    else if (VERB_NEG.has(w) || /n't$/.test(w) || extraNeg?.has(w)) out[i] = 'neg';
    else if (PARTIAL.has(w) || extraPart?.has(w)) out[i] = 'part';
  }
  return out;
}

function toClause(text: string, extraNeg?: Set<string>, extraPart?: Set<string>): Clause {
  const p = prepare(text); const commaBefore: boolean[] = []; let pending = false;
  const re = /([a-z0-9]+(?:[.&+#'][a-z0-9]+)*[+#]*)|(,)/g; let m: RegExpExecArray | null;
  while ((m = re.exec(p.norm))) { if (m[2]) pending = true; else { commaBefore.push(pending); pending = false; } }
  return { p, commaBefore, unsure: UNSURE.test(p.norm) || TELLING.test(p.norm), cues: cueMap(p.tokens, extraNeg, extraPart) };
}

/** The sentences of a note, line by line; the lines under a "What we told him"-type heading describe the role and are left out. */
function readClauses(text: string, extraNeg?: Set<string>, extraPart?: Set<string>): Clause[] {
  const out: Clause[] = []; let skipping = false;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t) continue;
    if (t.split(/\s+/).length <= 9 && !/[.!?;]\s*$/.test(t)) skipping = TOLD_HEADING.test(t); // a heading
    if (skipping && !(t.split(/\s+/).length <= 9 && !/[.!?;]\s*$/.test(t) && !TOLD_HEADING.test(t))) continue;
    for (const part of t.split(SPLIT)) { const c = part.trim(); if (c) out.push(toClause(c, extraNeg, extraPart)); }
  }
  return out;
}
export function prepareNotes(notes: NoteIn[]): PreparedNote[] {
  return notes.map((n) => ({ key: n.key, answer: n.answer, clauses: readClauses(n.answer) }));
}

/** Where (which word number) the term first appears in the clause; -1 when it does not. */
function firstPos(p: Prepared, e: TermLike): number {
  if (countEntry(p, e) === 0) return -1;
  let best = Infinity;
  for (const ph of e.phrases) {
    const w = ph.length > 1 ? (e.window ?? 2) : 1;
    for (let i = 0; i < p.stems.length && i < best; i++) {
      if (p.stems[i] !== ph[0]) continue; let at = i; let ok = true;
      for (let k = 1; k < ph.length; k++) { let f = -1; for (let j = at + 1; j <= Math.min(p.stems.length - 1, at + w); j++) if (p.stems[j] === ph[k]) { f = j; break; } if (f < 0) { ok = false; break; } at = f; }
      if (ok) { best = i; break; }
    }
  }
  for (const c of e.caps) { const m = new RegExp(`(?<![A-Za-z0-9])${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`).exec(p.raw); if (m) best = Math.min(best, tokenize(normalise(p.raw.slice(0, m.index))).length); }
  return Number.isFinite(best) ? best : 0;
}

/** Does a negation or softening word at `c` reach the word at `i`, or does a new positive claim start in between? */
function reaches(cl: Clause, c: number, i: number, kind: Cue, window: number): boolean {
  if (i - c > window || i <= c) return false;
  const t = cl.p.tokens;
  for (let k = c + 1; k <= i; k++) {
    const startsClaim = POSITIVE.has(t[k]) && (cl.commaBefore[k] || (k > 0 && JOINERS.has(t[k - 1])) || (kind === 'nn' && k > c + 1));
    if (startsClaim && k < i) return false;
  }
  return true;
}

/** What one clause says about the word at `idx`. A cue before it (within a few words) decides; a short answer after it ("SAP: no", "SAP — basic only") does too. */
function stanceAt(cl: Clause, idx: number): Stance | null {
  if (cl.unsure) return null;
  let neg = false; let part = false;
  for (let c = Math.max(0, idx - 8); c < idx; c++) { if ((cl.cues[c] === 'nn' || cl.cues[c] === 'neg') && reaches(cl, c, idx, cl.cues[c], 8)) neg = true; else if (cl.cues[c] === 'part' && reaches(cl, c, idx, 'part', 6)) part = true; }
  if (neg) return cl.p.tokens.slice(idx + 1).some((w) => LIMITERS.has(w)) ? null : 'no';
  if (part) return 'partly';
  // a short answer after the word — "SAP: no", "SAP — basic only" — but only when it ends the sentence (not "strong in SAP and not exposed to Oracle")
  if (idx <= 3) for (let c = Math.max(idx + 1, cl.cues.length - 3); c <= Math.min(idx + 2, cl.cues.length - 1); c++) { if (cl.cues[c] === 'nn' || cl.cues[c] === 'neg') return 'no'; if (cl.cues[c] === 'part') return 'partly'; }
  return 'yes';
}

/** For an answer typed under a question about one particular skill: the first sentence that says something decides ("Yes, 4 years", "No", "Only theory", "Not directly, his team did it"). */
function wholeStance(cl: Clause): Stance | null {
  if (cl.unsure) return null;
  if (cl.cues.some((c) => c === 'nn' || c === 'neg')) return 'no';
  if (cl.cues.some((c) => c === 'part')) return 'partly';
  return cl.p.words > 0 ? 'yes' : null;
}

// ------------------------------------------------------------------------------------------------ what the notes say about …
/**
 * What the notes say about one term, or null when they say nothing about it (then the CV decides). Later sentences correct earlier ones.
 * `key` is the question the note answers: an answer to "what experience do you have with Kafka?" that never repeats the word still counts.
 */
export function stanceForTerm(notes: PreparedNote[], term: TermLike, key: string): Stance | null {
  let result: Stance | null = null;
  for (const n of notes) {
    let mentioned = false;
    for (const cl of n.clauses) { const pos = firstPos(cl.p, term); if (pos < 0) continue; mentioned = true; const s = stanceAt(cl, pos); if (s) result = s; }
    if (!mentioned && n.key === key) for (const cl of n.clauses) { const s = wholeStance(cl); if (s) { result = s; break; } }
  }
  return result;
}

const RELOCATE = /^relocat/; const MOVE = new Set(['move', 'moving', 'shift', 'shifting', 'settle', 'settling']); const MOVE_TO = new Set(['to', 'base', 'city', 'cities', 'location', 'there', 'out', 'across', 'in']);
/** "move to the next round" is not a relocation; "move to Mumbai" is. */
const NOT_A_PLACE = new Set(['the', 'a', 'an', 'next', 'another', 'new', 'this', 'that', 'his', 'her', 'their', 'our', 'my', 'your', 'second', 'third', 'final', 'round', 'stage', 'step', 'phase']);
/** Is the candidate willing to relocate, as the notes put it? (Overrides what the profile says: the call is newer.) */
export function relocationStance(notes: NoteIn[]): Stance | null {
  let result: Stance | null = null;
  for (const n of notes) for (const cl of readClauses(n.answer, RELOC_NEG, RELOC_PART)) {
    const t = cl.p.tokens;
    const idx = t.findIndex((w, i) => RELOCATE.test(w) || (MOVE.has(w) && MOVE_TO.has(t[i + 1] ?? '') && !NOT_A_PLACE.has(t[i + 2] ?? '')));
    if (idx < 0 || cl.unsure) continue;
    if (t.slice(idx + 1, idx + 9).some((w) => CONDITION.has(w))) continue;
    const st = stanceAt(cl, idx); if (st === 'partly') continue; if (st) result = st;
  }
  return result;
}

export interface Reading { yes: string[]; partly: string[]; no: string[]; relocate: Stance | null }
/** What one note says, in terms of the things being compared — shown in the report so the recruiter can see what was understood. */
export function describeNote(note: PreparedNote, terms: TermLike[]): Reading {
  const out: Reading = { yes: [], partly: [], no: [], relocate: relocationStance([{ key: note.key, answer: note.answer }]) }; const seen = new Set<string>();
  for (const t of terms) { if (seen.has(t.label)) continue; const s = stanceForTerm([note], t, `skill:${t.label.toLowerCase()}`); if (s) { seen.add(t.label); out[s].push(t.label); } }
  return out;
}
/** "has SAP, Hyperion · partly: Treasury · does not have: IPO · open to relocating" — or a plain statement that nothing was matched. */
export function readingText(r: Reading, topic: string): string {
  const bits: string[] = [];
  if (r.yes.length) bits.push(`counts as having ${r.yes.join(', ')}`); if (r.partly.length) bits.push(`counts ${r.partly.join(', ')} as partly there`); if (r.no.length) bits.push(`counts ${r.no.join(', ')} as not there`);
  if (r.relocate === 'yes') bits.push('open to relocating'); else if (r.relocate === 'no') bits.push('not willing to relocate');
  return bits.length ? `Read as: ${bits.join('; ')}.` : `Kept as a note on “${topic}” — it names nothing the job description or your extra criteria ask about, so it does not change the score.`;
}

/** The verdict and size stored with a finding (the database keeps both): written by the tool from the words, never typed in, and not used when scoring — the words are read afresh every time. */
export function storedReading(kind: 'skill' | 'general', answer: string): { verdict: 'confirmed' | 'partial' | 'not' | 'neutral'; magnitude: number } {
  if (kind === 'general') return { verdict: 'neutral', magnitude: 0 };
  const cl = prepareNotes([{ key: '', answer }])[0].clauses; let s: Stance | null = null;
  for (const c of cl) { s = wholeStance(c); if (s) break; }
  return { verdict: s === 'yes' ? 'confirmed' : s === 'no' ? 'not' : 'partial', magnitude: 0 };
}
