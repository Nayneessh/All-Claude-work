import { STANCE } from '../ai/gut';
import type { FitReading } from '../../../supabase/functions/slate-ai/logic';
import { buildReportPdf, type Block, type Tone } from '../../lib/reportPdf';
import { slug } from '../../lib/scorecard/save';

/**
 * The report you send with a candidate: the AI read on one to two pages, picture first — the score ring, the mix of verdicts, a bar for every criterion, what stands out for and against,
 * what is still to settle — and a short summary. Call preparation is for the recruiter, so it is never in this file. Pure: it builds the content; reportPdf.ts draws it.
 */
const BAND_TONE: Record<string, Tone> = { strong: 'green', good: 'green', partial: 'gold', weak: 'red' };
const BAND_WORD: Record<string, string> = { strong: 'Strong fit', good: 'Good fit', partial: 'Partial fit', weak: 'Weak fit' };
const VERDICT_TONE = { meets: 'green', partly: 'gold', missing: 'red', unclear: 'grey' } as const;
const VERDICT_WORD = { meets: 'MEETS', partly: 'PARTLY', missing: 'MISSING', unclear: 'UNCLEAR' } as const;
const VERDICT_VALUE = { meets: 1, partly: 0.5, unclear: 0.25, missing: 0 } as const;
const SEV_WORD = { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' } as const; const SEV_ORDER = { high: 0, medium: 1, low: 2 } as const;
const IMP_ORDER = { must: 0, important: 1, nice: 2 } as const;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export interface AiOpts { who: string; mandate: string; company?: string; readOn?: string }
export function aiBlocks(r: FitReading, o: AiOpts): Block[] {
  const tone = BAND_TONE[r.band ?? r.verdict] ?? 'gold'; const musts = r.criteria.filter((c) => c.importance === 'must'); const mustMet = musts.filter((c) => c.verdict === 'meets').length; const met = r.criteria.filter((c) => c.verdict === 'meets').length;
  const high = r.risks.filter((k) => k.severity === 'high').length; const conf = r.confidence ?? 'medium';
  const ordered = [...r.criteria].sort((a, b) => IMP_ORDER[a.importance] - IMP_ORDER[b.importance] || VERDICT_VALUE[b.verdict] - VERDICT_VALUE[a.verdict]);
  const proven = r.criteria.filter((c) => c.importance === 'must' && c.verdict === 'meets').slice(0, 3).map((c) => ({ tag: 'Proven', text: c.criterion }));
  const hidden = r.hidden_strengths.slice(0, 3).map((h) => ({ tag: 'Hidden', text: h.point }));
  const risks = [...r.risks].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]).slice(0, 4).map((k) => ({ tag: SEV_WORD[k.severity], text: k.risk }));
  const b: Block[] = [
    { t: 'title', text: `${o.who} — candidate report`, sub: `${o.mandate}${o.company ? ` · ${o.company}` : ''}${o.readOn ? ` · read ${o.readOn}` : ''}` },
    { t: 'tiles', items: [
      { label: `AI score${r.band ? ` — ${BAND_WORD[r.band] ?? r.band}` : ''}`, value: r.rubric_score == null ? '—' : String(r.rubric_score), tone },
      { label: 'must-haves met', value: musts.length ? `${mustMet} of ${musts.length}` : '—', tone: musts.length && mustMet === musts.length ? 'green' : musts.length && musts.some((c) => c.verdict === 'missing') ? 'red' : 'gold' },
      { label: 'criteria met', value: `${met} of ${r.criteria.length}` },
      { label: 'confidence in this read', value: conf, tone: conf === 'high' ? 'green' : conf === 'low' ? 'red' : 'gold' },
      { label: high ? `risks · ${high} high` : 'risks', value: String(r.risks.length), tone: high ? 'red' : 'grey' }] },
    { t: 'visual', ring: { value: r.rubric_score, caption: r.band ? BAND_WORD[r.band] ?? r.band : 'AI score', tone }, mixTitle: 'criteria',
      mix: (['meets', 'partly', 'unclear', 'missing'] as const).map((v) => ({ label: VERDICT_WORD[v][0] + VERDICT_WORD[v].slice(1).toLowerCase(), n: r.criteria.filter((c) => c.verdict === v).length, tone: VERDICT_TONE[v] as Tone })),
      barsTitle: 'Criterion by criterion', bars: ordered.map((c) => ({ label: `${c.importance === 'must' ? '★ ' : ''}${c.criterion}`, value: VERDICT_VALUE[c.verdict], tag: VERDICT_WORD[c.verdict], tone: VERDICT_TONE[c.verdict] as Tone })) },
    { t: 'cols', cols: [
      { title: 'In their favour', tone: 'green', items: [...proven, ...hidden].slice(0, 5), empty: 'Nothing proven beyond doubt yet.' },
      { title: 'Against', tone: 'red', items: risks, empty: 'No risk stands out.' },
      { title: 'Still to settle', tone: 'gold', items: r.gaps_not_in_cv.slice(0, 4).map((text) => ({ text })), empty: 'The CV answers what matters.' }] },
    { t: 'h', text: 'In brief' }, { t: 'p', text: clip(r.summary, 900) },
  ];
  if (r.capped) b.push({ t: 'p', text: `Held down: ${r.capped}.`, muted: true });
  if (r.gut) b.push({ t: 'h', text: `Partner's read: ${STANCE[r.gut.stance].word}` }, { t: 'p', text: clip(r.gut.line, 300) }, ...(r.gut.client_view ? [{ t: 'p' as const, muted: true, text: `The client will see: ${clip(r.gut.client_view, 240)}` }] : []), ...(r.gut.change_my_mind ? [{ t: 'p' as const, muted: true, text: `What would change my mind: ${clip(r.gut.change_my_mind, 240)}` }] : []));
  b.push({ t: 'gap' }, { t: 'p', muted: true, text: `★ marks a must-have. The score is worked out by code from criteria that each carry a quote checked against the CV${(r.from_call ?? 0) > 0 ? ' or the recruiter\'s call notes' : ''}; a quote that is not really there cannot raise it. It is an informed opinion, not a decision.` });
  return b;
}

/** The file name and bytes of a report. */
export function reportFile(who: string, mandate: string, blocks: Block[]): { name: string; bytes: Uint8Array } {
  return { name: `${slug(who)}-${slug(mandate)}-candidate-report.pdf`, bytes: buildReportPdf(blocks, { title: `${who} — candidate report`, footer: `The Slate · ${who} · ${mandate} · candidate report` }) };
}
