/**
 * OFFER ARITHMETIC — done by code, never by a language model. A free AI model can write a good offer letter but it cannot be trusted to split 1.80 Cr by 75 / 25 or to
 * spot that the result is a pay cut on the fixed part; this file does the sums, the AI (when used at all) only words them.
 *
 * All money is in Lac (1 Cr = 100 Lac). The company rules: a budget for cash pay (fixed + variable), the share of it that is fixed, and an ESOP grant worth a share of the FIXED pay that
 * vests equally over some years, over and above the budget.
 */
export interface OfferBrief {
  /** the cash budget (fixed + variable), Lac */ budget?: number;
  /** % of the budget that is fixed (variable is the rest) */ fixedPct?: number; variablePct?: number;
  /** the ESOP grant as % of the FIXED pay */ esopPct?: number; /** years the grant vests over, equally */ esopYears?: number;
  /** what the candidate draws now, Lac */ current: { fixed?: number; variable?: number; total?: number };
}
export interface OfferLine { fixed: number; variable: number; cash: number; fixedPctOfCash: number; esopGrant: number; esopPerYear: number; perYear: number; overYears: number }
export interface OfferCalc {
  rule: OfferLine;
  /** the same budget with the fixed pay matched to what the candidate draws now — only when the rule's fixed pay is lower than that; it departs from the fixed / variable rule, so it needs approval */
  parity: (OfferLine & { variablePctOfCash: number }) | null;
  /** the current package as given (fixed + variable; the stated total is checked against it) */
  now: { fixed: number | null; variable: number | null; cash: number | null; statedTotal: number | null; totalDiffers: boolean };
  /** change of the rule offer against what is drawn now (Lac and %), null when the current figure is not known */
  vs: { fixed: Chg | null; variable: Chg | null; cash: Chg | null; perYear: Chg | null };
  /** one-off sum that would close the gap in fixed pay if the rule is kept (a joining bonus, outside the budget) */
  fixedGap: number;
  years: number | null;
}
export interface Chg { lac: number; pct: number }

const r2 = (n: number) => Math.round(n * 100) / 100;
const chg = (offer: number, now: number | null): Chg | null => (now === null || now <= 0 ? null : { lac: r2(offer - now), pct: r2(((offer - now) / now) * 100) });

function line(fixed: number, budget: number, esopPct: number | undefined, years: number | undefined, horizon: number): OfferLine {
  const variable = r2(budget - fixed); const esopGrant = r2(fixed * ((esopPct ?? 0) / 100)); const esopPerYear = years && esopPct ? r2(esopGrant / years) : 0;
  return { fixed: r2(fixed), variable, cash: r2(budget), fixedPctOfCash: r2((fixed / budget) * 100), esopGrant, esopPerYear, perYear: r2(budget + esopPerYear), overYears: r2(budget * horizon + esopGrant) };
}

/** `null` when the brief cannot be worked out (the budget or the fixed / variable split is missing). */
export function computeOffer(b: OfferBrief): OfferCalc | null {
  const fixedPct = b.fixedPct ?? (b.variablePct !== undefined ? 100 - b.variablePct : undefined);
  if (!b.budget || b.budget <= 0 || fixedPct === undefined || fixedPct <= 0 || fixedPct > 100) return null;
  const horizon = b.esopYears && b.esopYears > 0 ? b.esopYears : 3; const rule = line((b.budget * fixedPct) / 100, b.budget, b.esopPct, b.esopYears, horizon);
  const cf = b.current.fixed ?? null; const cv = b.current.variable ?? null; const cash = cf !== null && cv !== null ? r2(cf + cv) : b.current.total ?? null; const stated = b.current.total ?? null;
  const gap = cf !== null && cf > rule.fixed ? r2(cf - rule.fixed) : 0;
  const parity = gap > 0 && cf !== null && cf < b.budget ? { ...line(cf, b.budget, b.esopPct, b.esopYears, horizon), variablePctOfCash: r2(((b.budget - cf) / b.budget) * 100) } : null;
  return {
    rule, parity, years: b.esopYears ?? null, fixedGap: gap,
    now: { fixed: cf, variable: cv, cash, statedTotal: stated, totalDiffers: cf !== null && cv !== null && stated !== null && Math.abs(cf + cv - stated) > 0.5 },
    vs: { fixed: chg(rule.fixed, cf), variable: chg(rule.variable, cv), cash: chg(rule.cash, cash), perYear: chg(rule.perYear, cash) },
  };
}

// ------------------------------------------------------------------------------------------------ reading the brief from what the recruiter typed
export interface OfferRead { brief: OfferBrief; /** what is still needed, in plain words */ missing: string[]; /** things typed that do not add up */ notes: string[] }

const UNIT = String.raw`(?:crores?|crs?|cr|lakhs?|lacs?|lpa|l)`;
const AMOUNT = new RegExp(String.raw`(?:rs\.?|inr|₹)?\s*(\d+(?:[.,]\d+)*)\s*(${UNIT})(?![a-z])`, 'gi');
const toLac = (num: string, unit: string): number => {
  const clean = /^\d+,\d{1,2}$/.test(num) ? num.replace(',', '.') : num.replace(/,/g, ''); const v = parseFloat(clean);
  return r2(/^(cr|crs|crore|crores)$/i.test(unit) ? v * 100 : v);
};
const amountsIn = (s: string) => [...s.matchAll(AMOUNT)].map((m) => ({ lac: toLac(m[1], m[2]), at: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const CURRENT = /\b(current(ly)?|drawing|draws?|presently|at present|earning|earns|existing|right now|today|taking|getting)\b/i;
const BUDGET = /\b(budget|ceiling|maximum|max|can (?:go|offer|stretch|spend)|offer up to|up to)\b/i;

/** Words that ask for an offer to be prepared ("offer proposal", "prepare an offer", "ctc structure"…). "offered" and "offers" are not asking. */
export const OFFER_ASK = /\b(offer (?:proposal|letter|structure|package|breakup|break-up|sheet|note|design)|(?:prepare|create|make|draft|build|design|work out|put together|structure|calculate)\b[^.\n]{0,25}\boffer\b|(?:salary|ctc|compensation|pay) (?:structure|breakup|break-up|proposal|package)\b)/i;
const QUESTION = /^\s*(how|what|why|when|which|should|can|could|does|do|is|are|who)\b/i;

/** Does this message ask for an offer to be worked out? (A bare question about offers — "how do I handle an offer?" — is not one.) */
export function asksForOffer(text: string): boolean {
  if (!OFFER_ASK.test(text)) return false;
  const hasFigures = amountsIn(text).length > 0 || /%/.test(text);
  if (QUESTION.test(text) && !hasFigures) return false;
  // one of the lines of a longer list of tasks or notes ("16. Prepare offer proposal for Dinesh - focus") is not a request to work out an offer: a request is short, or it carries the figures
  const lines = text.split(/\n/).filter((l) => l.trim()).length; if (!hasFigures && (lines > 3 || text.length > 240)) return false;
  return true;
}

export function readOfferBrief(text: string): OfferRead {
  const clauses = text.split(/\n+|(?<=[.;!?])\s+(?=[A-Z0-9(])/).map((c) => c.trim()).filter(Boolean);
  const brief: OfferBrief = { current: {} }; const notes: string[] = [];
  for (const c of clauses) {
    const esop = /\besop/i.test(c); const amts = amountsIn(c); const isCurrent = CURRENT.test(c) && !/\bbudget\b/i.test(c);
    if (!isCurrent && amts.length && BUDGET.test(c)) brief.budget ??= amts[0].lac; // "Our budget is 1.80 Crore (fixed + variable), ESOPs over and above" is a budget clause even though it names ESOPs
    if (esop) {
      const pct = c.match(/(\d{1,3}(?:\.\d+)?)\s*%/); if (pct && brief.esopPct === undefined) brief.esopPct = parseFloat(pct[1]);
      const yrs = c.match(/(\d+(?:\.\d+)?|one|two|three|four|five)\s*(?:years?|yrs?)\b/i); if (yrs && brief.esopYears === undefined) brief.esopYears = WORDS[yrs[1].toLowerCase()] ?? parseFloat(yrs[1]);
      continue; // an ESOP clause says "60% of the fixed CTC": that 60 is not the fixed share
    }
    if (isCurrent && amts.length) {
      let stray: number | null = null;
      amts.forEach((a, i) => {
        const after = c.slice(a.end, i + 1 < amts.length ? amts[i + 1].at : undefined); const before = c.slice(Math.max(0, a.at - 24), a.at);
        const tag = after.match(/^\s*(?:as|in|of|is|towards|for)?\s*(?:the\s+)?(fix\w*|var\w*)/i)?.[1] ?? before.match(/(fix\w*|var\w*)\s*(?:ctc|pay|part|component|portion)?\s*(?:is|of|at|:|=|-)?\s*$/i)?.[1];
        if (tag && /^fix/i.test(tag)) brief.current.fixed ??= a.lac; else if (tag && /^var/i.test(tag)) brief.current.variable ??= a.lac; else stray ??= a.lac;
      });
      if (stray !== null) brief.current.total ??= stray;
      continue;
    }
    const pair = c.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(?:of\s+)?(?:the\s+)?(?:total\s+)?(?:ctc\s+)?(?:is\s+|as\s+|in\s+)?(fix\w*|var\w*)/gi);
    for (const m of pair ?? []) { const p = m.match(/(\d{1,3}(?:\.\d+)?)\s*%[\s\S]*?(fix|var)/i); if (!p) continue; if (/^fix/i.test(p[2])) brief.fixedPct ??= parseFloat(p[1]); else brief.variablePct ??= parseFloat(p[1]); }
    const slash = c.match(/(\d{1,3})\s*[/:]\s*(\d{1,3})/); if (slash && /fix|var/i.test(c) && brief.fixedPct === undefined && brief.variablePct === undefined && +slash[1] + +slash[2] === 100) brief.fixedPct = +slash[1];
  }
  if (brief.fixedPct !== undefined && brief.variablePct !== undefined && Math.abs(brief.fixedPct + brief.variablePct - 100) > 0.01) notes.push(`The fixed (${brief.fixedPct}%) and variable (${brief.variablePct}%) shares do not add up to 100% — I used the fixed share.`);
  const missing: string[] = [];
  if (!brief.budget) missing.push('the budget for cash pay (fixed + variable), e.g. “budget 1.80 Crore”');
  if (brief.fixedPct === undefined && brief.variablePct === undefined) missing.push('the fixed / variable split, e.g. “75% fixed, 25% variable”');
  return { brief, missing, notes };
}
