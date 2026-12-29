import { computeOffer, type OfferRead } from '../offer';
import type { ChatSection, ToolResult } from './tools';

/**
 * THE OFFER PROPOSAL AS THE CHAT SHOWS IT. Every number comes from `computeOffer` (code); the sentences are fixed templates filled with those numbers — no AI is involved, so nothing
 * can be mis-added or invented, and the candidate's current pay never leaves the screen.
 */
const trim = (n: number) => String(+n.toFixed(2));
/** Lac below 100, Crore from 100 up ("1.35 Cr", "45 Lac"). */
export const money = (lac: number): string => (Math.abs(lac) >= 100 ? `${(lac / 100).toFixed(2)} Cr` : `${trim(lac)} Lac`);
const signed = (lac: number) => `${lac < 0 ? '−' : '+'}${money(Math.abs(lac))}`;
const pct = (n: number) => `${n < 0 ? '−' : '+'}${trim(Math.abs(n))}%`;
const withPct = (c: { lac: number; pct: number } | null) => (c ? `${signed(c.lac)} (${pct(c.pct)})` : '—');

export const OFFER_EXAMPLE = 'Prepare an offer proposal. Budget 1.80 Crore (fixed + variable), 75% fixed and 25% variable. ESOPs are 60% of the fixed pay, vesting equally over 3 years, over and above the budget. The candidate draws 1.78 Crore: 1.43 Crore fixed and 34 Lac variable.';

export function offerResult(read: OfferRead, who: { first: string | null; role: string | null }): ToolResult {
  const b = read.brief; const c = computeOffer(b);
  if (!c) return { ok: false, summary: `To work out an offer I still need ${read.missing.join(' and ')}. Give me the budget, the fixed / variable split, the ESOP rule if there is one, and what the candidate draws now (fixed and variable), in one message.`,
    sections: [{ title: 'For example, send', items: [{ text: OFFER_EXAMPLE }], copy: OFFER_EXAMPLE, hint: 'Any wording works; amounts need a unit (Cr, Crore, Lac, LPA). Nothing is sent to an AI: the sums are done on your screen.' }], data: { offer: 'needs_details' } };
  const r = c.rule; const p = c.parity; const n = c.now; const years = c.years ?? 3; const hasEsop = r.esopGrant > 0; const fixedPct = r.fixedPctOfCash; const gap = c.fixedGap;
  const first = who.first ?? '[Name]'; const role = who.role ?? '[role]';

  const tiles = [{ label: 'Fixed', value: money(r.fixed), tone: gap > 0 ? ('warn' as const) : undefined }, { label: 'Variable', value: money(r.variable) }, ...(hasEsop ? [{ label: 'ESOPs a year', value: money(r.esopPerYear) }] : []), { label: hasEsop ? 'Total a year' : 'Cash CTC', value: money(hasEsop ? r.perYear : r.cash), tone: 'good' as const }];
  const row = (item: string, offer: string, now: string | null, change: string) => ({ cells: { item, offer, now: now ?? '—', change } });
  const rows = [
    row('Fixed', money(r.fixed), n.fixed !== null ? money(n.fixed) : null, withPct(c.vs.fixed)), row('Variable', money(r.variable), n.variable !== null ? money(n.variable) : null, withPct(c.vs.variable)),
    row('Cash CTC (fixed + variable)', money(r.cash), n.cash !== null ? money(n.cash) : null, withPct(c.vs.cash)),
    ...(hasEsop ? [row(`ESOP grant (${trim(b.esopPct ?? 0)}% of fixed, over ${years} yrs)`, money(r.esopGrant), null, ''), row('ESOPs a year', money(r.esopPerYear), null, ''), row('Total a year (cash + ESOPs)', money(r.perYear), n.cash !== null ? money(n.cash) : null, withPct(c.vs.perYear))] : []),
  ];

  const sections: ChatSection[] = [];
  sections.push({ title: "The offer within the company's rules", hint: 'Worked out by the app from the figures you gave. No AI was used for the sums.', items: [
    { text: `Fixed ${money(r.fixed)} — ${trim(fixedPct)}% of the ${money(r.cash)} cash budget${c.vs.fixed ? (gap > 0 ? `, which is ${money(gap)} BELOW what they draw now (${pct(c.vs.fixed.pct)})` : `, ${signed(c.vs.fixed.lac)} on today's ${money(n.fixed!)}`) : ''}.` },
    { text: `Variable ${money(r.variable)} (${trim(100 - fixedPct)}%)${c.vs.variable ? `, ${signed(c.vs.variable.lac)} (${pct(c.vs.variable.pct)}) on today's ${money(n.variable!)}` : ''}.` },
    { text: `Cash CTC ${money(r.cash)}${c.vs.cash ? ` — ${signed(c.vs.cash.lac)} (${pct(c.vs.cash.pct)}) on what they draw now (${money(n.cash!)})` : ''}.` },
    ...(hasEsop ? [{ text: `ESOPs: a grant worth ${money(r.esopGrant)} (${trim(b.esopPct ?? 0)}% of the fixed pay) vesting equally over ${years} years — ${money(r.esopPerYear)} a year — over and above the cash budget.` },
      { text: `With the ESOPs the package is worth ${money(r.perYear)} a year${c.vs.perYear ? ` (${pct(c.vs.perYear.pct)} on today's cash)` : ''}, and ${money(r.overYears)} over ${years} years.` }] : []),
  ] });

  if (gap > 0 && p && n.fixed !== null) {
    sections.push({ title: 'The problem to fix before you send it', hint: 'A candidate who sees the fixed figure fall reads it as a pay cut, whatever the total.', items: [
      { text: `At the company's ${trim(fixedPct)} / ${trim(100 - fixedPct)} rule the fixed pay is ${money(gap)} lower than today's. Three ways to deal with it, best first:` },
      { text: `1. Ask the company to approve fixed pay at parity — ${money(p.fixed)} fixed, ${money(p.variable)} variable (${trim(p.fixedPctOfCash)} / ${trim(p.variablePctOfCash)})`, sub: `${hasEsop ? `ESOPs become ${money(p.esopGrant)} (${money(p.esopPerYear)} a year), total ${money(p.perYear)} a year. ` : ''}The cash cost is the same ${money(r.cash)}; it only departs from the fixed / variable split, so it needs approval.` },
      { text: `2. Keep ${trim(fixedPct)} / ${trim(100 - fixedPct)} and add a one-time joining bonus of ${money(gap)}`, sub: 'Paid once, outside the CTC and the budget; it makes year one whole. Needs approval.' },
      { text: `3. Keep ${trim(fixedPct)} / ${trim(100 - fixedPct)} and guarantee the first-year variable (${money(r.variable)})`, sub: `Year-one cash is then certain at ${money(r.cash)}${c.vs.cash ? `, ${signed(c.vs.cash.lac)} on today's ${money(n.cash!)}` : ''}. Needs approval.` },
    ] });
  }

  sections.push({ title: 'How to put it to the candidate', items: [
    { text: hasEsop ? `Lead with the whole package: ${money(r.perYear)} a year${c.vs.perYear ? `, ${pct(c.vs.perYear.pct)} on today's cash` : ''} — not with the fixed figure.` : `Lead with the cash CTC of ${money(r.cash)}${c.vs.cash ? `, ${pct(c.vs.cash.pct)} on today's` : ''}.` },
    ...(c.vs.variable && c.vs.variable.lac > 0 ? [{ text: `Show the variable as the upside: ${money(r.variable)} against ${money(n.variable!)} today.` }] : []),
    ...(hasEsop ? [{ text: `Explain the ESOPs in rupees a year, not as a percentage: ${money(r.esopPerYear)} vests every year for ${years} years, ${money(r.esopGrant)} in all.` }] : []),
    ...(gap > 0 ? [{ text: 'Raise the fixed-pay difference yourself, before they do, together with the fix you have approval for.' }] : []),
    { text: 'Ask what matters most to them (fixed, total, ESOPs, role), give a decision date, and offer a call with the hiring manager.' },
  ] });

  const draft = [`Hi ${first},`, '', `I am pleased to share our offer for the ${role} position.`, '', `• Fixed pay: ${money(r.fixed)} a year`, `• Variable pay: ${money(r.variable)} a year (cash CTC ${money(r.cash)})`,
    ...(hasEsop ? [`• ESOPs: a grant worth ${money(r.esopGrant)}, vesting equally over ${years} years (${money(r.esopPerYear)} a year), over and above the cash CTC`, `• Total value: ${money(r.perYear)} a year including ESOPs`] : []),
    '', '[Add any joining bonus or guarantee you have approval for.]', '', 'I would be glad to walk you through it on a call. Could you let me know your thoughts by [date]?', '', 'Regards,', '[Your name]'].join('\n');
  sections.push({ title: 'Draft message to the candidate', hint: 'Does not mention their current pay.', items: draft.split('\n').filter((l) => l.trim()).map((text) => ({ text })), copy: draft });

  const check = [
    ...(n.totalDiffers ? [`You gave ${money(n.statedTotal!)} as what they draw now, but the fixed (${money(n.fixed!)}) and variable (${money(n.variable!)}) you gave add up to ${money(n.fixed! + n.variable!)}. I compared against ${money(n.fixed! + n.variable!)}; correct me if one figure is wrong.`] : []),
    `I took the ESOPs to be over and above the ${money(r.cash)} budget, and ${trim(b.esopPct ?? 0)}% to be a share of the FIXED pay for the whole grant (not for each year). Tell me if the company means something else and I will redo it.`,
    ...(hasEsop ? ['ESOPs are shown at grant value. What they are worth depends on the share price, the exercise price, liquidity and the leaver rules — get the exercise price, any cliff, leaver terms and the tax treatment in writing before you quote them as pay.'] : []),
    'If they already hold unvested ESOPs or other benefits (car, insurance, retention pay), add them: they are not in the figures above.',
    ...(n.cash === null ? ['I was not told what they draw now, so there is no comparison; give the fixed and variable and I will add it.'] : []),
    ...read.notes,
  ];
  sections.push({ title: 'Check before you send', items: check.map((text) => ({ text })) });

  return { ok: true, summary: `Offer proposal worked out: fixed ${money(r.fixed)}, variable ${money(r.variable)}${hasEsop ? `, ESOPs ${money(r.esopPerYear)} a year — ${money(r.perYear)} a year in all` : ''}.${gap > 0 ? ` The fixed pay is ${money(gap)} below what they draw now — see how to fix that.` : ''}`,
    tiles, table: { title: 'The offer against what they draw now', total: rows.length, rows,
      columns: [{ key: 'item', label: 'Item', role: 'title' }, { key: 'offer', label: 'Offer', role: 'badge' }, { key: 'now', label: 'Now', role: 'meta', prefix: 'now' }, { key: 'change', label: 'Change', role: 'meta' }] },
    sections, data: { offer: 'worked_out' } };
}
