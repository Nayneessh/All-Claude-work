import { winAnsi } from './scorecard/pdf';

/**
 * A small writer for text reports as real PDF files (selectable, searchable text — not pictures), in the portal's gold and green.
 * Plain Helvetica, A4, automatic line wrapping and page breaks, a page footer. No library; everything happens on this device.
 * (The candidate scorecard has its own, picture-based writer in ./scorecard — this one is for long text.)
 */
export type Tone = 'green' | 'gold' | 'red' | 'grey';
export type Block =
  | { t: 'title'; text: string; sub?: string }
  | { t: 'tiles'; items: { label: string; value: string; tone?: Tone }[] }
  | { t: 'h'; text: string }
  | { t: 'p'; text: string; muted?: boolean }
  | { t: 'bullets'; items: { tag?: string; tone?: Tone; text: string; sub?: string }[] }
  | { t: 'gap' };
export interface ReportMeta { title: string; footer: string; created?: Date }

export const PAGE = { w: 595.28, h: 841.89 }; const M = 48; const FOOT_Y = 806; const LIMIT = FOOT_Y - 14; const CW = PAGE.w - 2 * M;
type RGB = [number, number, number];
const GREEN: RGB = [0.043, 0.239, 0.18]; const GOLD: RGB = [0.831, 0.686, 0.216]; const INK: RGB = [0.1, 0.12, 0.11]; const GREY: RGB = [0.4, 0.43, 0.41]; const LINE: RGB = [0.86, 0.82, 0.7];
const TONE: Record<Tone, RGB> = { green: [0.067, 0.42, 0.27], gold: [0.6, 0.45, 0.0], red: [0.7, 0.16, 0.12], grey: GREY };

// Helvetica and Helvetica-Bold advance widths (per 1000 em) for the characters 32..126; anything else is measured as 556.
const W_REG = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const W_BOLD = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
export const textWidth = (s: string, size: number, bold = false): number => { const t = bold ? W_BOLD : W_REG; let w = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); w += c >= 32 && c <= 126 ? t[c - 32] : 556; } return (w * size) / 1000; };

const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
const n2 = (n: number) => (Math.round(n * 100) / 100).toString();
const col = (c: RGB) => `${n2(c[0])} ${n2(c[1])} ${n2(c[2])}`;

/** Breaks text into lines no wider than `width`; a word longer than a line is cut. */
export function wrap(text: string, width: number, size: number, bold = false, firstWidth = width): string[] {
  const out: string[] = []; let line = ''; let limit = firstWidth;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let w = word;
    while (textWidth(w, size, bold) > limit) { // a very long word
      let cut = w.length; while (cut > 1 && textWidth(w.slice(0, cut), size, bold) > limit) cut--;
      if (line) { out.push(line); line = ''; limit = width; continue; }
      out.push(w.slice(0, cut)); w = w.slice(cut); limit = width;
    }
    const next = line ? `${line} ${w}` : w;
    if (textWidth(next, size, bold) <= limit) line = next; else { if (line) out.push(line); line = w; limit = width; }
  }
  if (line) out.push(line); return out.length ? out : [''];
}

class Painter {
  pages: string[][] = [[]]; y = M; private ops = () => this.pages[this.pages.length - 1];
  text(s: string, x: number, y: number, size: number, o: { bold?: boolean; color?: RGB } = {}) { this.ops().push(`BT /${o.bold ? 'F2' : 'F1'} ${n2(size)} Tf ${col(o.color ?? INK)} rg 1 0 0 1 ${n2(x)} ${n2(PAGE.h - y)} Tm (${esc(winAnsi(s))}) Tj ET`); }
  rect(x: number, y: number, w: number, h: number, o: { fill?: RGB; stroke?: RGB; lw?: number }) {
    const f = o.fill ? `${col(o.fill)} rg ` : ''; const s = o.stroke ? `${col(o.stroke)} RG ${n2(o.lw ?? 0.8)} w ` : '';
    this.ops().push(`${f}${s}${n2(x)} ${n2(PAGE.h - y - h)} ${n2(w)} ${n2(h)} re ${o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S'}`);
  }
  rule(y: number, color: RGB = GOLD, lw = 1) { this.ops().push(`${col(color)} RG ${n2(lw)} w ${M} ${n2(PAGE.h - y)} m ${n2(PAGE.w - M)} ${n2(PAGE.h - y)} l S`); }
  newPage() { this.pages.push([]); this.y = M; }
  need(h: number) { if (this.y + h > LIMIT) this.newPage(); }
}

/** The finished PDF as bytes. */
export function buildReportPdf(blocks: Block[], meta: ReportMeta): Uint8Array {
  const p = new Painter();
  for (const b of blocks) {
    if (b.t === 'title') {
      p.need(80); p.rect(0, 0, PAGE.w, 74, { fill: GREEN }); p.rect(0, 74, PAGE.w, 3, { fill: GOLD });
      const lines = wrap(b.text, CW, 19, true); p.text(lines[0], M, b.sub ? 34 : 44, 19, { bold: true, color: GOLD }); if (b.sub) p.text(wrap(b.sub, CW, 10)[0], M, 56, 10, { color: [0.93, 0.95, 0.9] });
      p.y = 98;
    } else if (b.t === 'tiles') {
      const n = b.items.length || 1; const gap = 8; const w = (CW - gap * (n - 1)) / n; p.need(60);
      b.items.forEach((it, i) => { const x = M + i * (w + gap); p.rect(x, p.y, w, 52, { stroke: GOLD, lw: 1 }); p.text(it.value, x + 8, p.y + 22, 17, { bold: true, color: it.tone ? TONE[it.tone] : GREEN }); wrap(it.label, w - 14, 7.5).slice(0, 2).forEach((l, k) => p.text(l, x + 8, p.y + 34 + k * 9, 7.5, { color: GREY })); });
      p.y += 66;
    } else if (b.t === 'h') {
      p.need(70); p.y += 8; p.text(b.text, M, p.y + 12, 12.5, { bold: true, color: GREEN }); p.rule(p.y + 18, GOLD, 0.9); p.y += 28;
    } else if (b.t === 'p') {
      for (const para of b.text.split(/\n+/)) { for (const line of wrap(para, CW, 9.5)) { p.need(14); p.text(line, M, p.y + 9.5, 9.5, { color: b.muted ? GREY : INK }); p.y += 13.2; } p.y += 3; }
    } else if (b.t === 'bullets') {
      for (const it of b.items) {
        const tag = it.tag ? `${it.tag}  ` : ''; const tagW = tag ? textWidth(tag, 9.5, true) : 0; const ind = 12;
        const lines = wrap(it.text, CW - ind, 9.5, false, CW - ind - tagW); p.need(14 * Math.min(lines.length, 2) + 6);
        p.rect(M + 1, p.y + 4.2, 3.2, 3.2, { fill: GOLD });
        lines.forEach((line, i) => { p.need(14); if (i === 0 && tag) p.text(tag, M + ind, p.y + 9.5, 9.5, { bold: true, color: TONE[it.tone ?? 'green'] }); p.text(line, M + ind + (i === 0 ? tagW : 0), p.y + 9.5, 9.5); p.y += 13.2; });
        if (it.sub) for (const line of wrap(it.sub, CW - ind - 8, 8.5)) { p.need(12); p.text(line, M + ind + 8, p.y + 8.5, 8.5, { color: GREY }); p.y += 11.6; }
        p.y += 3.5;
      }
    } else p.y += 8;
  }
  // footer on every page
  const total = p.pages.length;
  p.pages.forEach((ops, i) => { ops.push(`${col(LINE)} RG 0.6 w ${M} ${n2(PAGE.h - FOOT_Y)} m ${n2(PAGE.w - M)} ${n2(PAGE.h - FOOT_Y)} l S`, `BT /F1 7.5 Tf ${col(GREY)} rg 1 0 0 1 ${M} ${n2(PAGE.h - FOOT_Y - 11)} Tm (${esc(winAnsi(meta.footer))}) Tj ET`, `BT /F1 7.5 Tf ${col(GREY)} rg 1 0 0 1 ${n2(PAGE.w - M - textWidth(`Page ${i + 1} of ${total}`, 7.5))} ${n2(PAGE.h - FOOT_Y - 11)} Tm (Page ${i + 1} of ${total}) Tj ET`); });

  const objs: string[] = []; const add = (s: string): number => { objs.push(s); return objs.length; };
  const catalog = add(''); const pagesObj = add(''); const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const info = add(`<< /Title (${esc(winAnsi(meta.title))}) /Producer (The Slate) /CreationDate (D:${(meta.created ?? new Date()).toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z) >>`);
  const kids: number[] = [];
  for (const ops of p.pages) {
    const body = ops.join('\n'); const content = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${n2(PAGE.w)} ${n2(PAGE.h)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`; objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255; return bytes;
}
