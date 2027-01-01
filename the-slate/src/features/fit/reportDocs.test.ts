import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { checkFit, type FitReading } from '../../../supabase/functions/slate-ai/logic';
import { aiBlocks, reportFile } from './reportDocs';

const CV = 'Led a 450-person plant producing 1.2 million tonnes a year. Owned the Rs 180 crore opex budget. Over 10 years of talent acquisition experience.';
const reading = (over: Record<string, unknown> = {}): FitReading => {
  const r = checkFit({ verdict: 'weak', holistic_score: 58, confidence: 'high', summary: 'The CV claims over 10 years of TA experience, falling short of the 15+ year must-have.', criteria: [
    { criterion: '15+ years of TA leadership', importance: 'must', verdict: 'missing', evidence: 'Over 10 years of talent acquisition experience', note: 'short by five years' },
    { criterion: 'US technology hiring', importance: 'must', verdict: 'meets', evidence: 'he hires directly for US tech roles every quarter', note: 'from the call' },
    { criterion: 'Owns a budget', importance: 'important', verdict: 'meets', evidence: 'Owned the Rs 180 crore opex budget', note: '' },
    { criterion: 'Plant scale', importance: 'nice', verdict: 'meets', evidence: 'Led a 450-person plant producing 1.2 million tonnes a year', note: '' }],
    risks: [{ risk: 'Seniority gap', severity: 'high', evidence: '', how_to_test: 'Ask for the biggest team they have led' }, { risk: 'Long notice', severity: 'low', evidence: '', how_to_test: '' }], gaps_not_in_cv: ['US compliance (W-2, C2C)'],
    hidden_strengths: [{ point: 'Runs a plant at scale', evidence: 'Led a 450-person plant producing 1.2 million tonnes a year' }], career_pattern: { tenure: 'long', progression: 'steady', scope: 'wide' }, motivation_hypotheses: ['bigger remit'], ...over }, CV, 'Recruiter: does he hire in the US? Candidate: he hires directly for US tech roles every quarter.');
  if (!r.ok) throw new Error(r.errors.join()); return r.value;
};
const pdfText = async (bytes: Uint8Array) => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); const doc = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 } as never).promise;
  let text = ''; for (let i = 1; i <= doc.numPages; i++) text += ((await (await doc.getPage(i)).getTextContent()).items as { str: string }[]).map((x) => x.str).join(' ') + ' '; return { text, pages: doc.numPages };
};

describe('the report you send with a candidate', () => {
  it('is a short, picture-first report: score, must-haves, a bar per criterion, standouts, gaps and a summary — and no call preparation', async () => {
    const r = reading(); expect(r.from_call).toBe(1);
    const blocks = aiBlocks(r, { who: 'Divya Wadhiya', mandate: 'Head of TA', company: 'Acme', readOn: '1 Jan 2027' });
    expect(blocks.slice(0, 6).map((b) => b.t)).toEqual(['title', 'tiles', 'visual', 'cols', 'h', 'p']); expect(blocks.at(-1)!.t).toBe('p'); expect(blocks.some((b) => b.t === 'h' && /call/i.test(b.text))).toBe(false);
    const f = reportFile('Divya Wadhiya', 'Head of TA', blocks); expect(f.name).toBe('divya-wadhiya-head-of-ta-candidate-report.pdf');
    const { text, pages } = await pdfText(f.bytes); expect(pages).toBeLessThanOrEqual(2);
    for (const must of ['candidate report', 'Head of TA', 'Acme', 'AI score', 'must-haves met', '1 of 2', 'confidence in this read', 'Criterion by criterion', '15+ years of TA leadership', 'MISSING', 'MEETS', 'In their favour', 'Against', 'Still to settle', 'Seniority gap', 'US compliance', 'In brief', 'not a decision']) expect(text, must).toContain(must);
    for (const never of ['Call preparation', 'Questions, in the order', 'built-in', 'deep read', 'nvidia', 'openrouter']) expect(text.toLowerCase(), never).not.toContain(never.toLowerCase());
    writeFileSync(process.env.REPORT_DIR ? `${process.env.REPORT_DIR}/ai.pdf` : '/dev/null', f.bytes);
  });
  it('the bars are in the order that matters (must-haves first, best first within each) and starred; the file is a real PDF', () => {
    const v = aiBlocks(reading(), { who: 'D', mandate: 'M' }).find((b) => b.t === 'visual') as Extract<ReturnType<typeof aiBlocks>[number], { t: 'visual' }>;
    expect(v.bars.map((x) => x.label)).toEqual(['★ US technology hiring', '★ 15+ years of TA leadership', 'Owns a budget', 'Plant scale']); expect(v.mix.map((m) => m.n)).toEqual([3, 0, 0, 1]);
    const bytes = reportFile('D', 'M', aiBlocks(reading(), { who: 'D', mandate: 'M' })).bytes; expect(new TextDecoder('latin1').decode(bytes.slice(0, 8))).toMatch(/^%PDF-1\.4/);
  });
  it('a long read still fits: 30 criteria, many risks and gaps run onto a second page without losing a word, and an older stored read with missing fields does not break it', async () => {
    const crit = Array.from({ length: 30 }, (_, i) => ({ criterion: `Criterion number ${i + 1} about something quite specific that a hiring manager wrote down`, importance: i < 6 ? 'must' : 'important', verdict: i % 3 === 0 ? 'meets' : i % 3 === 1 ? 'partly' : 'unclear', evidence: i % 3 === 0 ? 'Led a 450-person plant producing 1.2 million tonnes a year' : '', note: '' }));
    const big = reading({ criteria: crit, gaps_not_in_cv: Array.from({ length: 12 }, (_, i) => `Gap ${i + 1}: something the call must settle`) });
    const { text, pages } = await pdfText(reportFile('D', 'M', aiBlocks(big, { who: 'D', mandate: 'M' })).bytes); expect(pages).toBeGreaterThanOrEqual(1); expect(pages).toBeLessThanOrEqual(3); expect(text).toContain('Gap 4');
    const old = { ...reading() } as Partial<FitReading>; delete old.confidence_note; delete old.from_call; delete old.settled; delete old.model_confidence;
    expect(() => aiBlocks({ ...(old as FitReading) }, { who: 'X', mandate: 'Y' })).not.toThrow();
  });
  it('carries the partner\'s read as a short judgement after the summary — and leaves the first blocks where they were', () => {
    const blocks = aiBlocks(reading({ gut: { stance: 'probe_first', line: 'A builder, but the scale may be a level too small; worth a call before the client sees it.', client_view: 'Credible, slightly junior.', change_my_mind: 'If the plant was the whole site, not one unit.' } }), { who: 'D', mandate: 'M' });
    expect(blocks.slice(0, 6).map((b) => b.t)).toEqual(['title', 'tiles', 'visual', 'cols', 'h', 'p']); const h = blocks.find((b) => b.t === 'h' && /Partner/.test(b.text)); expect(h && h.t === 'h' && h.text).toBe("Partner's read: Probe first");
    const text = JSON.stringify(blocks); expect(text).toMatch(/worth a call before the client sees it/); expect(text).toMatch(/The client will see: Credible/); expect(text).toMatch(/What would change my mind: If the plant/);
    expect(JSON.stringify(aiBlocks(reading(), { who: 'D', mandate: 'M' }))).not.toMatch(/Partner/); // an older read has none
  });
});
