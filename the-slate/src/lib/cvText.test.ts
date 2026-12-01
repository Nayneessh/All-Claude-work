import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cvKind, docxXmlToText, extractCvText, pdfItemsToText, type PdfJsLike } from './cvText';
import { cleanWordText } from './wordDoc';

const FX = join(process.cwd(), 'src/domain/cv/fixtures');
const load = (n: string) => new Uint8Array(readFileSync(join(FX, n)));
let pdfjs: PdfJsLike;
const pdf = async () => (pdfjs ??= (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJsLike);
const textOf = async (n: string) => extractCvText(load(n), cvKind(n)!, await pdf());

describe('what kind of file is it', () => {
  it('by extension or type', () => {
    expect(cvKind('A B.PDF')).toBe('pdf'); expect(cvKind('cv.docx')).toBe('docx'); expect(cvKind('cv.doc')).toBe('doc'); expect(cvKind('cv', 'application/pdf')).toBe('pdf');
    expect(cvKind('photo.png')).toBeNull(); expect(cvKind('cv.txt')).toBeNull();
  });
});

describe('reading text out of real files', () => {
  it('PDF: lines come out in order, with a right-aligned date kept on its line', async () => {
    const r = await textOf('01-classic.pdf'); expect(r.scanned).toBe(false); expect(r.kind).toBe('pdf');
    const lines = r.text.split('\n').map((l) => l.trim()).filter(Boolean);
    expect(lines.slice(0, 3)).toEqual(['RAHUL SHARMA', 'Vice President - Operations', 'Mobile: +91 98200 12345 | Email: rahul.sharma@example.com']);
    expect(lines).toContain('ABC Industries Ltd, Mumbai | Jan 2019 - Present');
  });
  it('DOCX: body, table cells and the page header (where many templates keep the phone and email)', async () => {
    const t = (await textOf('10-header-contact.docx')).text; expect(t).toContain('Mobile: +91 70000 12345 | Email: nikhil.rao@example.com | Hyderabad');
    expect(t.indexOf('Mobile: +91 70000')).toBeLessThan(t.indexOf('Nikhil Rao')); // the header comes first
    const s = (await textOf('02-sidebar.docx')).text; expect(s).toContain('priya.m@home.example'); expect(s).toContain('Tata Projects Limited, Chennai');
  });
  it('old binary .doc: the real text, without the formatting codes', async () => {
    const r = await textOf('11-old-doc-format.doc'); expect(r.kind).toBe('doc'); expect(r.scanned).toBe(false);
    for (const want of ['Suresh Pillai', 'General Manager - Projects', 'suresh.pillai@example.com', '9447012345', 'Cochin Marine Services Ltd']) expect(r.text, want).toContain(want);
    expect(r.text).not.toMatch(/[\u0000-\u0008\u000e-\u001f]/);
  });
  it('a scanned (picture-only) PDF has no text and says so', async () => { const r = await textOf('09-scanned.pdf'); expect(r.scanned).toBe(true); expect(r.text.trim()).toBe(''); });
  it('refuses things that are not what they claim to be', async () => {
    await expect(extractCvText(new Uint8Array([1, 2, 3, 4]), 'docx')).rejects.toThrow();
    await expect(extractCvText(new Uint8Array(600), 'doc')).rejects.toThrow();
    await expect(extractCvText(new Uint8Array([1, 2, 3]), 'pdf', await pdf())).rejects.toThrow();
  });
});

describe('the small converters', () => {
  it('pdf pieces: new line when the baseline moves, " | " across a wide gap', () => {
    const it = (str: string, x: number, y: number, w = 40) => ({ str, transform: [1, 0, 0, 1, x, y], width: w, height: 10 });
    expect(pdfItemsToText([it('Company', 50, 700), it('Jan 2019 - Present', 400, 700), it('Title', 50, 686)])).toBe('Company | Jan 2019 - Present\nTitle');
    expect(pdfItemsToText([it('Mobile:', 50, 700, 36), it('98200 12345', 90, 700)])).toBe('Mobile: 98200 12345');
  });
  it('docx xml: paragraphs, entities, tabs, hidden field codes; duplicate text-box lines collapse', () => {
    const xml = '<w:p><w:r><w:t>A &amp; B</w:t></w:r></w:p><w:p><w:r><w:t>x</w:t><w:tab/><w:t>y</w:t></w:r></w:p><w:p><w:r><w:instrText> HYPERLINK "mailto:a@b.co" </w:instrText></w:r><w:r><w:t>a@b.co</w:t></w:r></w:p><w:p><w:r><w:t>a@b.co</w:t></w:r></w:p>';
    expect(docxXmlToText(xml)).toBe('A & B\nx\ty\na@b.co\n');
  });
  it('word binary text: marks become newlines, field codes vanish but their visible text stays', () => {
    expect(cleanWordText('Name\rMobile\u000b98765\u0007cell\u0013 HYPERLINK "mailto:a@b.co" \u0014a@b.co\u0015\r')).toBe('Name\nMobile\n98765\ncell' + 'a@b.co\n');
  });
});
