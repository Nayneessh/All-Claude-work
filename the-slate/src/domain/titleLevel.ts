/**
 * The level of a hiring mandate is read from its TITLE — there is no separate "hiring level" to fill in. The title is the designation and the level.
 * "VP - Investor Relations & CSR" → VP · "Engineering Head - Data Centre" → Director / Head / GM · "Manager/ Senior Manager - Recruitment" → Senior Manager (the highest named).
 * Only the role part of the title counts ("Project Manager - CHRO's Office" is a manager's job, not a CXO's): the part before the first " - ", "–", "," or "(" is read first;
 * the rest only when that part names no level.
 */
export interface TitleLevel { rank: number; label: string }
const BANDS: { rank: number; label: string; re: RegExp }[] = [
  { rank: 9, label: 'CXO / MD', re: /\b(?:chief\s+(?!engineer|architect|scientist|manager|designer|technologist|surveyor|accountant|inspector|of staff)\w+|ceo|cfo|coo|cto|cio|cdo|chro|cmo|cpo|cso|cxo|c-?suite|managing\s+director|md|founder|co-?founder|chairman|chairperson|owner)\b/i },
  { rank: 8, label: 'President / SVP', re: /(?<!vice[\s-])\bpresident\b|\b(?:svp|evp|senior\s+vice\s+president|executive\s+vice\s+president|executive\s+director|whole[\s-]?time\s+director)\b/i },
  { rank: 7, label: 'VP', re: /(?<!assistant\s|associate\s)\bvice[\s-]?president\b|\b(?:vp|senior\s+director)\b/i },
  { rank: 6, label: 'Director / Head / GM', re: /(?<!associate\s|assistant\s|deputy\s)\bdirector\b|\b(?:head|gm|country\s+manager|chief\s+(?:engineer|architect|scientist)|principal\s+director)\b|(?<!assistant\s|deputy\s)\bgeneral\s+manager\b/i },
  { rank: 5, label: 'AVP / DGM / Associate Director', re: /\b(?:avp|assistant\s+vice[\s-]?president|associate\s+vice[\s-]?president|dgm|deputy\s+general\s+manager|associate\s+director|deputy\s+director)\b/i },
  { rank: 4, label: 'Senior Manager / AGM', re: /\b(?:senior\s+manager|sr\.?\s+manager|agm|assistant\s+general\s+manager|group\s+manager|senior\s+program(?:me)?\s+manager)\b/i },
  { rank: 3, label: 'Manager', re: /(?<!assistant\s|deputy\s)\bmanager\b|\b(?:team\s+lead(?:er)?|supervisor)\b/i },
  { rank: 2, label: 'Senior / Lead', re: /\b(?:senior|sr\.?|lead|principal|staff|specialist|architect|assistant\s+manager|deputy\s+manager)\b/i },
  { rank: 1, label: 'Executive / Engineer', re: /\b(?:executive|engineer|analyst|officer|associate|consultant|developer|coordinator|assistant|representative|administrator)\b/i },
  { rank: 0, label: 'Trainee / Intern', re: /\b(?:trainee|intern|apprentice)\b/i },
];

function read(segment: string): TitleLevel | null {
  let best: TitleLevel | null = null;
  for (const b of BANDS) if (b.re.test(segment) && (!best || b.rank > best.rank)) best = { rank: b.rank, label: b.label };
  return best;
}
/** The level a job title names, or null when it names none ("Data Platforms"). */
export function titleLevel(title: string | null | undefined): TitleLevel | null {
  const t = (title ?? '').replace(/\s+/g, ' ').trim(); if (!t) return null;
  const parts = t.split(/\s[-–—]\s|[,(|:]/).map((x) => x.trim()).filter(Boolean);
  for (const p of parts) { const r = read(p); if (r) return r; }
  return null;
}
export const levelLabel = (title: string | null | undefined): string | null => titleLevel(title)?.label ?? null;
