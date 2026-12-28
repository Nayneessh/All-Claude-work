import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { scoreFit } from '../../domain/scoring/fit';
import { CV_CFO_STRONG, JD_CFO } from '../../domain/scoring/fixtures';
import { checkFit, type CallGuide, type FitReading } from '../../../supabase/functions/slate-ai/logic';
import { aiBlocks, builtInBlocks, reportFile } from './reportDocs';

const NOW = new Date('2026-12-01T00:00:00Z');
const fit = scoreFit({ jdText: JD_CFO, cvText: CV_CFO_STRONG, now: NOW, candidate: { designation: 'Chief Financial Officer', current_location: 'Mumbai' }, mandate: { title: 'Chief Financial Officer', location: 'Mumbai' } });
const CV = 'Led a 450-person plant producing 1.2 million tonnes a year. Owned the Rs 180 crore opex budget. Over 10 years of talent acquisition experience.';
const reading = (): FitReading => {
  const r = checkFit({ verdict: 'weak', holistic_score: 58, confidence: 'high', summary: 'The CV claims over 10 years of TA experience, falling short of the 15+ year must-have.', criteria: [
    { criterion: '15+ years of TA leadership', importance: 'must', verdict: 'missing', evidence: 'Over 10 years of talent acquisition experience', note: 'short by five years' },
    { criterion: 'US technology hiring', importance: 'must', verdict: 'meets', evidence: 'he hires directly for US tech roles every quarter', note: 'from the call' },
    { criterion: 'Owns a budget', importance: 'important', verdict: 'meets', evidence: 'Owned the Rs 180 crore opex budget', note: '' },
    { criterion: 'Plant scale', importance: 'nice', verdict: 'meets', evidence: 'Led a 450-person plant producing 1.2 million tonnes a year', note: '' }],
    risks: [{ risk: 'Seniority gap', severity: 'high', evidence: '', how_to_test: 'Ask for the biggest team they have led' }], gaps_not_in_cv: ['US compliance (W-2, C2C)'], hidden_strengths: [], career_pattern: { tenure: 'long', progression: 'steady', scope: 'wide' }, motivation_hypotheses: ['next step'] }, CV, 'Call: he hires directly for US tech roles every quarter.');
  if (!r.ok) throw new Error(r.errors.join()); return r.value;
};
const guide: CallGuide = { opening: 'Open with the US mandate.', hooks: ['scope'], questions: [{ question: 'How many US hires last year?', why_ask: 'scale', listen_for: 'numbers', red_flag_answer: 'vague', targets: 'US hiring' }], verify_facts: ['dates'], commercials: { ask_about: ['CTC split'], watch_outs: ['notice'] }, likely_objections: [{ objection: 'Too junior', response: 'Show the scope' }], close: 'Agree next step.' };

describe('the two downloadable reports', () => {
  it('the built-in report has the score, reasons, breakdown, approach, questions and probes', async () => {
    const f = reportFile('builtin', 'Rajiv Menon', 'CFO – Beta', builtInBlocks(fit, { who: 'Rajiv Menon', mandate: 'CFO – Beta', calculatedOn: '1 Dec 2026' }));
    expect(f.name).toBe('rajiv-menon-cfo-beta-built-in-score.pdf');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); const doc = await pdfjs.getDocument({ data: f.bytes.slice(), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 } as never).promise;
    let text = ''; for (let i = 1; i <= doc.numPages; i++) text += ((await (await doc.getPage(i)).getTextContent()).items as { str: string }[]).map((x) => x.str).join(' ') + ' ';
    for (const must of ['built-in fit score', `${fit.score}%`, 'Why', 'How the', 'Suggested approach', 'Questions to ask', 'Probe']) expect(text).toContain(must);
    writeFileSync(process.env.REPORT_DIR ? `${process.env.REPORT_DIR}/builtin.pdf` : '/dev/null', f.bytes);
  });
  it('the AI report shows the AI score, confidence, the call-sourced criterion, the gap explanation and the call guide', async () => {
    const r = reading(); expect(r.from_call).toBe(1); expect(r.confidence).toBe('high');
    const blocks = aiBlocks(r, { who: 'Divya Wadhiya', mandate: 'Head of TA', engineScore: 76, model: 'test-model', readOn: '28 Dec 2026', guide });
    const f = reportFile('ai', 'Divya Wadhiya', 'Head of TA', blocks); expect(f.name).toBe('divya-wadhiya-head-of-ta-ai-deep-read.pdf');
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); const doc = await pdfjs.getDocument({ data: f.bytes.slice(), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 } as never).promise;
    let text = ''; for (let i = 1; i <= doc.numPages; i++) text += ((await (await doc.getPage(i)).getTextContent()).items as { str: string }[]).map((x) => x.str).join(' ') + ' ';
    for (const must of ['AI deep read', 'confidence in this read', 'differ by', 'must-haves missing', '15+ years of TA leadership', 'from your call', 'Call preparation', 'How many US hires last year?', 'not how good the candidate is']) expect(text).toContain(must);
    writeFileSync(process.env.REPORT_DIR ? `${process.env.REPORT_DIR}/ai.pdf` : '/dev/null', f.bytes);
  });
  it('the AI report never shows "high" beside a built-in score that is far away, and says why', () => {
    const r = reading(); const rs = r.rubric_score as number; expect(rs).not.toBeNull(); expect(r.confidence).toBe('high');
    const json = (b: unknown) => JSON.stringify(b);
    const low = aiBlocks(r, { who: 'D', mandate: 'M', engineScore: rs + 41 }); const medium = aiBlocks(r, { who: 'D', mandate: 'M', engineScore: rs + 20 }); const near = aiBlocks(r, { who: 'D', mandate: 'M', engineScore: rs + 5 }); const alone = aiBlocks(r, { who: 'D', mandate: 'M' });
    expect(json(low)).toContain('(held down)'); expect(json(low)).toContain('Held down to low'); expect(json(low)).not.toContain('"value":"high"');
    expect(json(medium)).toContain('Held down to medium'); expect(json(medium)).toContain('"value":"medium"');
    for (const ok of [near, alone]) { expect(json(ok)).not.toContain('held down'); expect(json(ok)).toContain('"value":"high"'); }
  });
  it('tolerates an older stored reading that has none of the new fields', () => {
    const old = { ...reading() } as Partial<FitReading>; delete old.confidence_note; delete old.from_call; delete old.settled; delete old.model_confidence; const c = (old.criteria ?? []).map((x) => { const { source: _s, ...rest } = x as never as Record<string, unknown>; return rest; });
    expect(() => aiBlocks({ ...(old as FitReading), criteria: c as never }, { who: 'X', mandate: 'Y' })).not.toThrow();
  });
});
