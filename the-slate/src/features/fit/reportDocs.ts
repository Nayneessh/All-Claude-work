import type { FitResult } from '../../domain/scoring';
import type { CallGuide, FitReading } from '../../../supabase/functions/slate-ai/logic';
import { buildReportPdf, type Block, type Tone } from '../../lib/reportPdf';
import { slug } from '../../lib/scorecard/save';
import { missingMusts, shownConfidence } from '../../domain/ai/payload';

/** The two downloadable reports of a candidate's fit: the built-in screening (left column) and the AI deep read (right column). Pure: they build the content; reportPdf.ts draws it. */
const BAND_TONE: Record<string, Tone> = { strong: 'green', good: 'green', possible: 'gold', partial: 'gold', weak: 'red' };
const VERDICT_TONE = { meets: 'green', partly: 'gold', missing: 'red', unclear: 'grey' } as const;
const SEV_TONE = { high: 'red', medium: 'gold', low: 'grey' } as const;
const IMPORTANCE = { must: 'must-have', important: 'important', nice: 'nice to have' } as const;
const list = (items: string[]) => items.filter((x) => x && x.trim());

export interface BuiltInOpts { who: string; mandate: string; calculatedOn: string; profile?: { label: string; opinion: string[] } | null }
export function builtInBlocks(r: FitResult, o: BuiltInOpts): Block[] {
  const b: Block[] = [{ t: 'title', text: `${o.who} — built-in fit score`, sub: `for ${o.mandate} · calculated ${o.calculatedOn} on the recruiter's device from the CV and the job description` },
    { t: 'tiles', items: [{ label: `fit — ${r.label}`, value: `${r.score}%`, tone: BAND_TONE[r.band] ?? 'gold' }, ...(r.adjustments.length ? [{ label: 'before the call findings', value: `${r.baseScore}%` }] : []), { label: 'confidence in the score', value: r.confidence.level, tone: r.confidence.level === 'high' ? 'green' as Tone : r.confidence.level === 'low' ? 'red' as Tone : 'gold' as Tone }] }];
  if (r.confidence.level !== 'high' && r.confidence.notes.length) b.push({ t: 'p', text: r.confidence.notes.join(' '), muted: true });
  if (o.profile) b.push({ t: 'h', text: `Profile read — ${o.profile.label}` }, { t: 'bullets', items: o.profile.opinion.map((text) => ({ text })) });
  b.push({ t: 'h', text: `Why ${r.score}% — the top ${r.reasons.length} reasons` }, { t: 'bullets', items: r.reasons.map((x) => ({ tag: x.tone === 'plus' ? '+' : x.tone === 'minus' ? '−' : '•', tone: (x.tone === 'plus' ? 'green' : x.tone === 'minus' ? 'red' : 'grey') as Tone, text: x.title, sub: x.detail })) });
  b.push({ t: 'h', text: `How the ${r.score} was made up` }, { t: 'bullets', items: r.components.map((c) => ({ tag: c.ratio === null ? 'n/a' : `${c.points}/${c.weight}`, tone: (c.ratio === null ? 'grey' : c.ratio >= 0.7 ? 'green' : c.ratio >= 0.4 ? 'gold' : 'red') as Tone, text: c.label, sub: c.detail })) });
  if (r.criteria.length) b.push({ t: 'h', text: 'Extra criteria for this mandate' }, { t: 'bullets', items: r.criteria.map((c) => ({ tag: c.met === 'yes' ? 'MET' : c.met === 'partly' ? 'PARTLY' : 'NOT SHOWN', tone: (c.met === 'yes' ? 'green' : c.met === 'partly' ? 'gold' : 'red') as Tone, text: `${c.text} (${IMPORTANCE[c.importance]})`, sub: c.via === 'call' ? 'from the call notes' : 'from the CV' })) });
  if (r.adjustments.length) b.push({ t: 'h', text: `Call findings — ${r.baseScore}% → ${r.score}%` }, { t: 'bullets', items: r.adjustments.map((a) => ({ tag: a.delta ? `${a.delta > 0 ? '+' : '−'}${Math.abs(a.delta)}` : '±0', tone: (a.delta > 0 ? 'green' : a.delta < 0 ? 'red' : 'grey') as Tone, text: a.topic, sub: `${a.answer.trim().slice(0, 400)}${a.read ? ` — ${a.read}` : ''}` })) });
  b.push({ t: 'h', text: 'Suggested approach' }, { t: 'bullets', items: r.approach.map((text) => ({ text })) });
  b.push({ t: 'h', text: 'Questions to ask' }, { t: 'bullets', items: r.questions.map((q, i) => ({ tag: `${i + 1}.`, tone: 'gold' as Tone, text: q.q, sub: `Why: ${q.why}` })) });
  b.push({ t: 'h', text: 'Probe — missing or unclear in the CV' }, r.probes.length ? { t: 'bullets', items: r.probes.map((p) => ({ tag: p.topic, tone: 'gold' as Tone, text: p.detail })) } : { t: 'p', text: 'Nothing stands out as missing.' });
  b.push({ t: 'gap' }, { t: 'p', muted: true, text: 'Built-in screening: fixed, readable rules compare the words in the CV with the words in the job description. It is a first filter, not a decision.' });
  return b;
}

export interface AiOpts { who: string; mandate: string; engineScore?: number | null; model?: string; readOn?: string; guide?: CallGuide | null }
export function aiBlocks(r: FitReading, o: AiOpts): Block[] {
  const tone = BAND_TONE[r.band ?? r.verdict] ?? 'gold'; const held = shownConfidence(r.confidence, o.engineScore, r.rubric_score); const conf = held.level;
  const b: Block[] = [{ t: 'title', text: `${o.who} — AI deep read`, sub: `for ${o.mandate}${o.readOn ? ` · read ${o.readOn}` : ''}${o.model ? ` by ${o.model}` : ''} · a second opinion beside the built-in score` },
    { t: 'tiles', items: [{ label: `AI score from the checked rubric${r.band ? ` — ${r.band}` : ''}`, value: r.rubric_score == null ? '—' : String(r.rubric_score), tone }, { label: 'AI overall impression', value: String(r.holistic_score) }, ...(o.engineScore != null ? [{ label: 'built-in score', value: String(o.engineScore) }] : []), { label: `confidence in this read${held.cappedBy ? ' (held down)' : ''}`, value: conf, tone: conf === 'high' ? 'green' as Tone : conf === 'low' ? 'red' as Tone : 'gold' as Tone }] }];
  if (r.confidence_note) b.push({ t: 'p', text: r.confidence_note, muted: true });
  if (held.cappedBy) b.push({ t: 'p', text: `Held down to ${conf}: ${held.cappedBy}.` });
  if (r.capped) b.push({ t: 'p', text: `Held down: ${r.capped}.` });
  const miss = missingMusts(r.criteria);
  if (o.engineScore != null && r.rubric_score != null && Math.abs(o.engineScore - r.rubric_score) >= 15) b.push({ t: 'p', text: `The built-in score (${o.engineScore}) and the AI rubric (${r.rubric_score}) differ by ${Math.abs(o.engineScore - r.rubric_score)} points.${miss.length ? ` The AI found these must-haves missing: ${miss.slice(0, 4).join('; ')}.` : ''}` });
  b.push({ t: 'h', text: 'Summary' }, { t: 'p', text: r.summary });
  b.push({ t: 'h', text: 'Criterion by criterion' }, { t: 'bullets', items: r.criteria.map((c) => ({ tag: c.verdict.toUpperCase(), tone: VERDICT_TONE[c.verdict] as Tone, text: `${c.criterion} (${IMPORTANCE[c.importance]})${c.note ? ` — ${c.note}` : ''}`, sub: c.evidence ? `${c.found ? (c.source === 'call' ? 'from your call' : 'in the CV') : 'not found in the documents'}: “${c.evidence}”` : undefined })) });
  if (r.hidden_strengths.length) b.push({ t: 'h', text: 'Strengths a keyword match would miss' }, { t: 'bullets', items: r.hidden_strengths.map((h) => ({ text: h.point, sub: h.evidence ? `“${h.evidence}”` : undefined })) });
  if (r.risks.length) b.push({ t: 'h', text: 'Risks' }, { t: 'bullets', items: r.risks.map((k) => ({ tag: k.severity.toUpperCase(), tone: SEV_TONE[k.severity] as Tone, text: k.risk, sub: list([k.how_to_test && `Test it: ${k.how_to_test}`, k.evidence && `“${k.evidence}”`]).join(' · ') || undefined })) });
  if (r.gaps_not_in_cv.length) b.push({ t: 'h', text: 'Not in the CV — establish on the call' }, { t: 'bullets', items: r.gaps_not_in_cv.map((text) => ({ text })) });
  const cp = list([r.career_pattern.tenure && `Tenure: ${r.career_pattern.tenure}`, r.career_pattern.progression && `Progression: ${r.career_pattern.progression}`, r.career_pattern.scope && `Scope: ${r.career_pattern.scope}`]);
  if (cp.length) b.push({ t: 'h', text: 'Career pattern' }, { t: 'bullets', items: cp.map((text) => ({ text })) });
  if (r.motivation_hypotheses.length) b.push({ t: 'h', text: 'Why they might move' }, { t: 'bullets', items: r.motivation_hypotheses.map((text) => ({ text })) });
  if (o.guide) b.push(...guideBlocks(o.guide));
  b.push({ t: 'gap' }, { t: 'p', muted: true, text: 'The AI score is worked out by code from criteria that each carry a quote checked against the CV or the recruiter\'s call notes; a quote that is not really there cannot raise it. It is a second opinion, not a decision.' });
  return b;
}

export function guideBlocks(g: CallGuide): Block[] {
  return [{ t: 'h', text: 'Call preparation' }, { t: 'p', text: g.opening },
    ...(g.hooks.length ? [{ t: 'h', text: 'What will attract this person' } as Block, { t: 'bullets', items: g.hooks.map((text) => ({ text })) } as Block] : []),
    { t: 'h', text: 'Questions, in the order to ask them' }, { t: 'bullets', items: g.questions.map((q, i) => ({ tag: `${i + 1}.`, tone: 'gold' as Tone, text: q.question, sub: `For: ${q.targets} · tests: ${q.why_ask} · good: ${q.listen_for} · worrying: ${q.red_flag_answer}` })) },
    ...(g.verify_facts.length ? [{ t: 'h', text: 'Facts to confirm' } as Block, { t: 'bullets', items: g.verify_facts.map((text) => ({ text })) } as Block] : []),
    { t: 'h', text: 'Pay, notice and offers' }, { t: 'bullets', items: [...g.commercials.ask_about.map((text) => ({ text })), ...g.commercials.watch_outs.map((text) => ({ tag: 'WATCH', tone: 'red' as Tone, text }))] },
    ...(g.likely_objections.length ? [{ t: 'h', text: 'Likely objections' } as Block, { t: 'bullets', items: g.likely_objections.map((x) => ({ text: x.objection, sub: x.response })) } as Block] : []),
    { t: 'h', text: 'Closing the call' }, { t: 'p', text: g.close }];
}

/** The file name and bytes of a report. */
export function reportFile(kind: 'builtin' | 'ai', who: string, mandate: string, blocks: Block[]): { name: string; bytes: Uint8Array } {
  return { name: `${slug(who)}-${slug(mandate)}-${kind === 'ai' ? 'ai-deep-read' : 'built-in-score'}.pdf`, bytes: buildReportPdf(blocks, { title: `${who} — ${kind === 'ai' ? 'AI deep read' : 'built-in fit score'}`, footer: `The Slate · ${who} · ${mandate} · ${kind === 'ai' ? 'AI deep read' : 'built-in score'}` }) };
}
