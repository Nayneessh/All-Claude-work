/**
 * A very small PDF writer for the scorecard: every page is one full-page JPEG, with an invisible text layer on top so the words can still be
 * searched and copied. No library: the file is a handful of plain objects. Everything happens on this device.
 */
export interface TextRun { s: string; /** left edge, in points from the left of the page */ x: number; /** baseline, in points from the TOP of the page */ y: number; size: number }
export interface PdfPage { jpeg: Uint8Array; /** pixels */ width: number; height: number; text: TextRun[] }
export interface PdfMeta { title: string; subject?: string; created?: Date }
/** A4 in points. */
export const A4 = { w: 595.28, h: 841.89 };

/** What a standard (WinAnsi) PDF font can show. Anything else becomes "?" — only the invisible search layer is affected, never what is drawn. */
const WIN_EXTRA: Record<string, number> = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };
export function winAnsi(s: string): string {
  let out = '';
  for (const ch of s.replace(/₹/g, 'Rs ').replace(/[   ]/g, ' ').replace(/[→]/g, '->').replace(/[−]/g, '-')) {
    const c = ch.codePointAt(0)!;
    const b = c < 0x20 ? 0x20 : c < 0x7f || (c >= 0xa0 && c <= 0xff) ? c : (WIN_EXTRA[ch] ?? 0x3f);
    out += String.fromCharCode(b);
  }
  return out;
}
const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
const num = (n: number) => (Math.round(n * 100) / 100).toString();
const utf16Hex = (s: string) => { let h = 'FEFF'; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase(); return `<${h}>`; };
const pdfDate = (d: Date) => `D:${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}${String(d.getUTCSeconds()).padStart(2, '0')}Z`;

/** The finished PDF as bytes. */
export function buildPdf(pages: PdfPage[], meta: PdfMeta): Uint8Array {
  const parts: Uint8Array[] = []; let len = 0; const offsets: number[] = [];
  const bin = (s: string) => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  const push = (u: Uint8Array) => { parts.push(u); len += u.length; };
  const obj = (n: number, body: string | (() => void)) => { offsets[n] = len; push(bin(`${n} 0 obj\n`)); if (typeof body === 'string') push(bin(body)); else body(); push(bin('\nendobj\n')); };
  push(bin('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  const total = 4 + pages.length * 3;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, `<< /Title ${utf16Hex(meta.title)} ${meta.subject ? `/Subject ${utf16Hex(meta.subject)} ` : ''}/Producer (THE SLATE) /Creator (THE SLATE) /CreationDate (${pdfDate(meta.created ?? new Date())}) >>`);
  pages.forEach((p, i) => {
    const pg = 5 + i * 3, im = pg + 1, ct = pg + 2;
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(A4.w)} ${num(A4.h)}] /Resources << /XObject << /Im0 ${im} 0 R >> /Font << /F1 3 0 R >> >> /Contents ${ct} 0 R >>`);
    obj(im, () => { push(bin(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`)); push(p.jpeg); push(bin('\nendstream')); });
    let c = `q ${num(A4.w)} 0 0 ${num(A4.h)} 0 0 cm /Im0 Do Q\n`;
    for (const t of p.text) { const s = winAnsi(t.s).trim(); if (s) c += `BT /F1 ${num(t.size)} Tf 3 Tr 1 0 0 1 ${num(t.x)} ${num(A4.h - t.y)} Tm (${esc(s)}) Tj ET\n`; }
    obj(ct, () => { push(bin(`<< /Length ${c.length} >>\nstream\n`)); push(bin(c)); push(bin('endstream')); });
  });
  const xref = len;
  let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= total; n++) x += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(bin(`${x}trailer\n<< /Size ${total + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(len); let at = 0; for (const u of parts) { out.set(u, at); at += u.length; }
  return out;
}
