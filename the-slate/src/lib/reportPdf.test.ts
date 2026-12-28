import { describe, expect, it } from 'vitest';
import { buildReportPdf, textWidth, wrap, type Block } from './reportPdf';

const read = async (bytes: Uint8Array) => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 } as never).promise;
  const pages: { text: string; items: { str: string; width: number; height: number; transform: number[]; fontName: string }[] }[] = [];
  for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); const items = tc.items as never as { str: string; width: number; height: number; transform: number[]; fontName: string }[]; pages.push({ text: items.map((x) => x.str).join(' '), items }); }
  return { n: doc.numPages, pages };
};
const long = (n: number) => Array.from({ length: n }, (_, i) => `Point ${i + 1}: the candidate led a 450-person plant and cut unplanned downtime by 31% in two years — “quoted” text (with brackets), a backslash \\ and Rs 180 crore.`);

describe('the report PDF writer', () => {
  it('writes a real PDF whose text can be read back, with a title, tiles, headings, paragraphs and bullets', async () => {
    const blocks: Block[] = [{ t: 'title', text: 'Divya Wadhiya — AI deep read', sub: 'for Head of Talent Acquisition' }, { t: 'tiles', items: [{ label: 'AI score', value: '11', tone: 'red' }, { label: 'confidence', value: 'high' }] },
      { t: 'h', text: 'Summary' }, { t: 'p', text: 'The CV claims over 10 years of TA experience, short of the 15+ year must-have.' }, { t: 'h', text: 'Criteria' }, { t: 'bullets', items: [{ tag: 'MISSING', tone: 'red', text: '15+ years of TA leadership', sub: 'the CV says “over 10 years”' }] }];
    const bytes = buildReportPdf(blocks, { title: 'AI deep read', footer: 'The Slate · test' });
    expect(new TextDecoder('latin1').decode(bytes.slice(0, 9))).toBe('%PDF-1.4\n'); const { n, pages } = await read(bytes); expect(n).toBe(1);
    const t = pages[0].text; expect(t).toContain('Divya Wadhiya'); expect(t).toContain('AI score'); expect(t).toContain('Summary'); expect(t).toContain('15+ year must-have'); expect(t).toContain('MISSING'); expect(t).toContain('Page 1 of 1'); expect(t).toContain('The Slate');
  });
  it('flows long text onto more pages, each with its footer, and never runs off the page', async () => {
    const bytes = buildReportPdf([{ t: 'title', text: 'Long' }, { t: 'h', text: 'Everything' }, { t: 'bullets', items: long(60).map((text) => ({ text, sub: 'why: a short line under it' })) }], { title: 'Long', footer: 'footer' });
    const { n, pages } = await read(bytes); expect(n).toBeGreaterThan(2);
    pages.forEach((pg, i) => { expect(pg.text).toContain(`Page ${i + 1} of ${n}`); for (const it of pg.items) { expect(it.transform[4]).toBeGreaterThanOrEqual(40); expect(it.transform[4] + it.width).toBeLessThanOrEqual(595.28 - 40); expect(it.transform[5]).toBeGreaterThan(20); } });
    expect(pages.map((x) => x.text).join(' ')).toContain('Point 60');
  });
  it('shows ₹, curly quotes, dashes and accents; anything outside the font becomes a ?', async () => {
    const { pages } = await read(buildReportPdf([{ t: 'p', text: 'Ask ₹ 1.2 crore — “fixed” — café Ñandú 日本' }], { title: 't', footer: 'f' }));
    expect(pages[0].text).toContain('Rs 1.2 crore'); expect(pages[0].text).toContain('“fixed”'); expect(pages[0].text).toContain('café'); expect(pages[0].text).not.toContain('日');
  });
  it('measures Helvetica the way the PDF reader does, so wrapped lines really fit', async () => {
    const sample = 'The quick brown Fox jumps over 13 lazy dogs: (AI) 76% & $5 — Mumbai, Pune; "quotes" + W/MW?'; const { pages } = await read(buildReportPdf([{ t: 'p', text: sample }, { t: 'bullets', items: [{ text: sample }] }], { title: 't', footer: 'f' }));
    for (const it of pages[0].items.filter((x) => x.str.trim().length > 20 && x.height > 9 && x.height < 10)) { const mine = textWidth(it.str, it.height, false); expect(Math.abs(mine - it.width)).toBeLessThan(it.width * 0.015 + 0.5); }
  });
  it('wrap breaks at word ends, honours a narrower first line and cuts a word that is longer than the line', () => {
    const lines = wrap('alpha beta gamma delta epsilon zeta', 60, 10); expect(lines.length).toBeGreaterThan(1); for (const l of lines) expect(textWidth(l, 10)).toBeLessThanOrEqual(60);
    expect(wrap('aaaa bbbb', 100, 10, false, 25)[0]).toBe('aaaa'); const cut = wrap('x'.repeat(200), 80, 10); expect(cut.length).toBeGreaterThan(1); expect(cut.join('')).toBe('x'.repeat(200));
    expect(wrap('', 80, 10)).toEqual(['']);
  });
});
