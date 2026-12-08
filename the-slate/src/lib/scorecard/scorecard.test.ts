import { describe, expect, it } from 'vitest';
import { scoreFit, type FitResult } from '../../domain/scoring/fit';
import { CV_CFO_STRONG, CV_DEV, JD_CFO } from '../../domain/scoring/fixtures';
import { buildScorecard, evaluate, MAX_TRANSCRIPT, PAGE_H, PAGE_W, type Ctx, type ScorecardInput } from './card';
import { buildPdf, winAnsi } from './pdf';
import { slug } from './save';

/** A stand-in for the canvas: remembers every piece of text drawn and measures it as 0.52 em per character. */
class Fake {
  font = '10px x'; fillStyle: unknown = ''; strokeStyle: unknown = ''; lineWidth = 1; textAlign = 'left'; textBaseline = 'alphabetic'; lineCap = 'butt'; letterSpacing = '0px';
  texts: { s: string; x: number; y: number; w: number; size: number }[] = []; arcs = 0;
  measureText(s: string) { return { width: s.length * this.size() * 0.52 }; } size() { return Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? 10); }
  fillText(s: string, x: number, y: number) { const w = this.measureText(s).width; this.texts.push({ s, x: this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x, y, w, size: this.size() }); }
  save() {} restore() {} scale() {} setTransform() {} beginPath() {} moveTo() {} lineTo() {} arcTo() {} arc() { this.arcs++; } closePath() {} fill() {} stroke() {} fillRect() {}
  createLinearGradient() { return { addColorStop() {} }; }
}
const fake = () => new Fake() as unknown as Ctx & Fake;
const NOW = new Date('2026-12-01T00:00:00Z');
const cand = { name: 'Rajiv Menon', designation: 'CFO', current_company: 'Alpha', current_location: 'Mumbai' };
const mandate = { title: 'Chief Financial Officer', location: 'Mumbai', budget: '2.5 crore' };
const fitWith = (findings: { key: string; topic: string; answer: string }[] = [], cv = CV_CFO_STRONG): FitResult => scoreFit({ jdText: JD_CFO, cvText: cv, now: NOW, mandate, candidate: cand, findings, criteria: [{ text: 'Raised debt from banks', importance: 'must' }] });
/** The questions and probes the report would show, given to the findings so they join up. */
const findingsFor = (n: number, text = (i: number) => `Finding number ${i}: they confirmed the point in some detail.`) => { const f0 = fitWith(); const keys = [...f0.questions.map((q) => q.key), ...f0.probes.map((p) => p.key)]; return Array.from({ length: n }, (_, i) => ({ key: keys[i] ?? `custom:${i}`, topic: `Topic ${i + 1}`, answer: text(i + 1) })); };
const input = (o: Partial<ScorecardInput> & { n?: number } = {}): ScorecardInput => { const findings = o.findings ?? findingsFor(o.n ?? 4); return { name: 'Rajiv Menon', designation: 'Chief Financial Officer', company: 'Alpha Industries', location: 'Mumbai', mandate: 'Chief Financial Officer', mandateCompany: 'Beta Holdings', fit: fitWith(findings), calculatedOn: '6 Dec 2026, 10:30', preparedOn: '6 Dec 2026', findings, ...o }; };
const draw = (i: ScorecardInput) => { const m = fake(); const card = buildScorecard(i, m); const pages = Array.from({ length: card.pages }, (_, p) => { const c = fake(); card.paint(p, c, 1); return c.texts; }); return { card, pages }; };
const FOOTER_Y = 800; const body = (t: { y: number }[]) => t.filter((x) => x.y <= FOOTER_Y);

describe('what goes on the scorecard', () => {
  it('joins each question and probe to what the recruiter recorded for it, and keeps the recruiter’s own findings', () => {
    const f = fitWith(); const q0 = f.questions[0]; const p0 = f.probes[0];
    const found = [{ key: q0.key, topic: 'x', answer: 'Led it for three years' }, { key: 'custom:abc', topic: 'Competing offer', answer: 'One offer, decision by 20 December' }, { key: p0.key, topic: 'y', answer: '   ' }];
    const ev = evaluate(input({ findings: found }));
    expect(ev.answered.map((a) => a.found)).toEqual(expect.arrayContaining(['Led it for three years', 'One offer, decision by 20 December'])); expect(ev.answered).toHaveLength(2);
    expect(ev.answered.find((a) => a.key === 'custom:abc')!.topic).toBe('Competing offer'); // the recruiter's own: no question behind it
    expect(ev.open.some((o) => o.key === p0.key), 'a blank answer does not count as found').toBe(true);
    expect(ev.qTotal).toBe(f.questions.length); expect(ev.qDone).toBe(1); expect(ev.pTotal).toBe(f.probes.length);
  });
  it('shows the findings that moved the score first', () => {
    const f = fitWith(); const found = [{ key: f.questions[0].key, topic: 'a', answer: 'Not really, no hands-on experience' }, { key: 'custom:z', topic: 'Reason for leaving', answer: 'Wants a bigger remit' }];
    const fit = fitWith(found); const ev = evaluate({ ...input({ findings: found }), fit });
    const deltas = ev.answered.map((a) => Math.abs(a.delta ?? 0)); expect([...deltas].sort((a, b) => b - a)).toEqual(deltas);
  });
});

describe('page 1 is one page that never runs over', () => {
  it('fits a normal case on one page: the score, the bars and the findings', () => {
    const { card, pages } = draw(input({ n: 4, note: 'Strong on treasury. Move to the next round.' }));
    expect(card.pages).toBe(1); const t = pages[0].map((x) => x.s);
    expect(t).toContain(String(fitWith(findingsFor(4)).score)); expect(t).toContain('CANDIDATE SCORECARD'); expect(t.join(' ')).toContain('HOW THE SCORE WAS MADE'); expect(t.join(' ')).toContain('Strong on treasury');
    expect(t).toContain('Rajiv Menon'); expect(t).toContain('Page 1 of 1');
  });
  it('keeps every line inside the margins and above the footer, for a dozen long findings and a note', () => {
    const long = (i: number) => `Finding ${i}: ` + 'they described the work in great detail, with names, numbers and dates, and we went through each of them. '.repeat(6);
    const i = input({ findings: findingsFor(12, long), note: 'A long note. '.repeat(120) });
    const { card, pages } = draw(i); const first = pages[0];
    for (const t of first) { expect(t.x, t.s).toBeGreaterThanOrEqual(0); expect(t.x + t.w, t.s).toBeLessThanOrEqual(PAGE_W - 24 + 1); expect(t.y).toBeLessThanOrEqual(PAGE_H); }
    expect(Math.max(...body(first).map((x) => x.y)), 'nothing below the footer line on page 1').toBeLessThanOrEqual(FOOTER_Y);
    expect(card.pages, 'what did not fit moved to the next pages').toBeGreaterThan(1); expect(card.summary.shown).toBeLessThan(card.summary.findings);
    expect(first.some((x) => /more findings? in full on the next page/.test(x.s))).toBe(true);
    // the cut text is in full on the next pages: the last word of a finding that was cut on page 1
    expect(pages.slice(1).flat().map((x) => x.s).join(' ')).toContain('Finding 12');
  });
  it('says so when nothing has been recorded yet', () => { const { pages } = draw(input({ findings: [] })); expect(pages[0].map((x) => x.s).join(' ')).toContain('No findings recorded yet'); });
  it('breaks a word that is wider than the line instead of running off the page', () => {
    const url = `https://example.com/${'a'.repeat(300)}`; const { pages } = draw(input({ findings: [{ key: 'custom:u', topic: 'Profile', answer: url }], note: url }));
    for (const t of pages.flat()) expect(t.x + t.w).toBeLessThanOrEqual(PAGE_W - 24 + 1);
  });
  it('works for a weak fit with no findings and for names with accents and rupee signs', () => {
    const weak = scoreFit({ jdText: JD_CFO, cvText: CV_DEV, now: NOW, mandate, candidate: {} }); const { pages } = draw({ ...input({ name: 'Zoë Åström', findings: [{ key: 'custom:c', topic: 'Pay', answer: 'Expects ₹ 1.2 crore — firm' }] }), fit: weak });
    expect(pages[0].map((x) => x.s)).toContain('WEAK FIT'); expect(pages[0].map((x) => x.s)).toContain('Zoë Åström');
  });
});

describe('the transcript and the annexure', () => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i + 1}`).join(' ');
  it('adds pages for a long transcript and loses no word of it', () => {
    const tr = words(6000); const { card, pages } = draw(input({ transcript: tr })); expect(card.pages).toBeGreaterThan(4);
    const all = pages.slice(1).flat().map((x) => x.s).join(' ').split(/\s+/); expect(all).toContain('w1'); expect(all).toContain('w6000'); const got = new Set(all); for (let i = 1; i <= 6000; i += 97) expect(got.has(`w${i}`), `w${i}`).toBe(true);
    for (const p of pages) expect(Math.max(...body(p).map((x) => x.y))).toBeLessThanOrEqual(FOOTER_Y);
    expect(pages[card.pages - 1].map((x) => x.s)).toContain(`Page ${card.pages} of ${card.pages}`);
  });
  it('sets "Name: what they said" out as a conversation, and keeps blank lines and lines without a name as they are', () => {
    const { pages } = draw(input({ transcript: 'Recruiter: Tell me about the refinancing.\nRajiv Menon (00:12): We raised debt from nine banks.\n\nJust a line without a speaker.' }));
    const t = pages[1].map((x) => x.s); expect(t).toContain('RECRUITER'); expect(t).toContain('RAJIV MENON (00:12)'); expect(t).toContain('We raised debt from nine banks.'); expect(t).toContain('Just a line without a speaker.');
  });
  it('cuts an enormous transcript at the limit and says so', () => {
    const { pages } = draw(input({ transcript: `${words(MAX_TRANSCRIPT / 4)} ${words(MAX_TRANSCRIPT / 4)}` })); expect(pages.flat().map((x) => x.s).join(' ')).toMatch(/transcript was cut here/);
  });
  it('has no extra pages without a transcript, and none for a short note', () => { expect(draw(input({ n: 3 })).card.pages).toBe(1); });
  it('strips control characters and tabs that come with a paste', () => { const { pages } = draw(input({ transcript: 'Recruiter:​\tHello\u0007 there' })); expect(pages[1].map((x) => x.s).join(' ')).toContain('Hello there'); });
});

describe('what 6 Dec asked to change', () => {
  const every = (pages: { s: string }[][]) => pages.flat().map((x) => x.s);
  it('prints "PREPARED BY - NAME" in capitals top right, on page 1', () => {
    const { pages } = draw(input({ preparedBy: 'Nayneessh Joshi' })); const t = pages[0].find((x) => x.s === 'PREPARED BY - NAYNEESSH JOSHI')!; expect(t, 'the line is there').toBeTruthy();
    expect(t.y).toBeLessThan(40); expect(t.x + t.w, 'right-aligned to the margin').toBeCloseTo(PAGE_W - 36, 0); expect(t.x).toBeGreaterThan(PAGE_W / 2);
    expect(every(pages)).not.toContain('Prepared 6 Dec 2026');
  });
  it('has no "Questions covered", "Gaps probed" or "Still to probe" anywhere — however many things are still open', () => {
    const { pages } = draw(input({ n: 2, note: 'A note.', transcript: 'Recruiter: hello\nRajiv: hi' })); const all = every(pages).join(' ');
    expect(all).not.toMatch(/Questions covered|Gaps probed|STILL TO PROBE|Still to probe/i); expect(evaluate(input({ n: 2 })).open.length, 'there ARE open items').toBeGreaterThan(5);
    expect(all).toContain('CV against the JD'); expect(all).toContain('After the call findings');
  });
  it('never makes a blank page, whatever the length of the transcript', () => {
    for (let n = 1; n <= 90; n++) {
      const tr = Array.from({ length: n }, (_, i) => `${i % 2 ? 'Rajiv' : 'Recruiter'}: ${'We talked about the work and the people and the numbers. '.repeat(1 + (i % 4))}`).join('\n\n');
      const { card, pages } = draw(input({ n: 3, transcript: tr })); expect(card.pages, `n=${n}`).toBe(pages.length);
      pages.slice(1).forEach((p, k) => expect(p.filter((x) => x.y > 62 && x.y <= FOOTER_Y).length, `transcript of ${n} paragraphs, page ${k + 2} is not blank`).toBeGreaterThan(0));
    }
  });
  it('has no second page at all when everything fits on the first', () => {
    const f = fitWith(); const found = findingsFor(5); const { card } = draw(input({ findings: found, fit: fitWith(found), note: 'Strong on treasury and lender relationships. One gap to close: IFRS. I would move him to the next round. '.repeat(3) }));
    expect(f.questions.length + f.probes.length).toBeGreaterThan(10); expect(card.pages).toBe(1);
  });
  it('does not turn a finding that ends with an ellipsis into an extra page', () => {
    const { card } = draw(input({ findings: [{ key: 'custom:e', topic: 'Pay', answer: 'Not sure yet…' }] })); expect(card.pages).toBe(1);
  });
  it('a note of up to nine lines stays on page 1', () => { const { card } = draw(input({ n: 3, note: 'This is one more sentence for the note. '.repeat(21) })); expect(card.pages).toBe(1); });
});

describe('the PDF file', () => {
  const jpeg = (n: number) => { const b = new Uint8Array(n); b[0] = 0xff; b[1] = 0xd8; b[n - 2] = 0xff; b[n - 1] = 0xd9; return b; };
  const mk = () => buildPdf([{ jpeg: jpeg(300), width: 1654, height: 2339, text: [{ s: 'Rajiv Menon', x: 36, y: 62, size: 25 }, { s: 'Rs 5 (x) \\ “quoted” – é', x: 36, y: 90, size: 9 }] }, { jpeg: jpeg(200), width: 1654, height: 2339, text: [{ s: 'Page two', x: 36, y: 70, size: 9 }] }], { title: 'Scorecard — Rajiv Menon', created: new Date('2026-12-06T10:00:00Z') });
  const str = (u: Uint8Array) => Array.from(u, (c) => String.fromCharCode(c)).join('');
  it('is a well-formed file: every cross-reference entry points at its object, and startxref at the table', () => {
    const b = mk(); const s = str(b); expect(s.startsWith('%PDF-1.4')).toBe(true); expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    const start = Number(/startxref\n(\d+)\n%%EOF/.exec(s)![1]); expect(s.slice(start, start + 4)).toBe('xref');
    const entries = [...s.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1])); expect(entries).toHaveLength(4 + 2 * 3);
    entries.forEach((off, i) => expect(s.slice(off, off + 12), `object ${i + 1}`).toMatch(new RegExp(`^${i + 1} 0 obj`))); expect(s).toContain('/Count 2');
  });
  it('is read by a real PDF reader: two A4 pages, and the words can be found', async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); const doc = await pdfjs.getDocument({ data: mk(), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise;
    expect(doc.numPages).toBe(2); const p1 = await doc.getPage(1); const [x0, y0, x1, y1] = p1.view; expect(Math.round(x1 - x0)).toBe(595); expect(Math.round(y1 - y0)).toBe(842);
    const text = (await p1.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' '); expect(text).toContain('Rajiv Menon'); expect(text).toContain('Rs 5 (x) \\'); expect(text).toContain('quoted'); expect(text).toContain('é');
    expect((await (await doc.getPage(2)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' ')).toContain('Page two');
    expect((await doc.getMetadata()).info).toMatchObject({ Title: 'Scorecard — Rajiv Menon' });
  });
  it('turns characters a standard font lacks into something harmless', () => { expect(winAnsi('₹ 5 → 6 − 1 “x” … €')).toBe('Rs  5 -> 6 - 1 \x93x\x94 \x85 \x80'); expect(winAnsi('日本')).toBe('??'); });
  it('names files safely', () => { expect(slug('Rajiv Menon')).toBe('rajiv-menon'); expect(slug('CFO – Beta Holdings / Mumbai')).toBe('cfo-beta-holdings-mumbai'); expect(slug('日本')).toBe('candidate'); });
});
