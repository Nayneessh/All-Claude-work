import type { FitResult } from '../../domain/scoring';
import type { TextRun } from './pdf';

/**
 * The candidate scorecard: page 1 is a one-page summary (score, bar graphs, what was probed and what was found, the recruiter's note);
 * any further pages carry whatever did not fit on page 1 and the full call transcript. Everything is drawn with the plain 2D canvas API
 * in points (A4 = 595 x 842), so the same code gives the PNG, the PDF pages and the on-screen preview — and can be tested without a browser.
 */
export const PAGE_W = 595.28; export const PAGE_H = 841.89;
/** Pixels per point: 200 dpi, sharp enough to print. */
export const SCALE = 200 / 72;
export const FONT = '"Inter Variable", "Inter", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';
export const MAX_TRANSCRIPT = 120_000; export const MAX_NOTE = 1500;

export interface ScorecardInput {
  name: string; designation?: string | null; company?: string | null; location?: string | null;
  mandate: string; mandateCompany?: string | null;
  fit: FitResult;
  /** already formatted, in the user's own time zone */ calculatedOn: string; preparedOn: string;
  findings: { key: string; topic: string; answer: string }[];
  /** the recruiter's own words for the stakeholders (optional) */ note?: string;
  /** the pasted call transcript (optional) */ transcript?: string;
}

/** The part of a 2D canvas context that is used here (a fake one stands in for it in the tests). */
export type Ctx = CanvasRenderingContext2D;
export interface Scorecard { pages: number; /** what is on page 1 and what moved to the annexure, for the dialog */ summary: { shown: number; findings: number; open: number; annexPages: number }; paint(page: number, ctx: Ctx, scale: number): TextRun[] }

const M = 36; const CW = PAGE_W - 2 * M; const FOOT = 806; const BAND = 176; const ANNEX_TOP = 62; const LIMIT = FOOT - 12;
const K = { ink: '#0B2214', ink2: '#123821', paper: '#FBF8EE', card: '#FFFEF8', line: 'rgba(11,34,20,0.16)', gold: '#D4AF37', gold2: '#EBCB63', goldInk: '#7A5C00', muted: '#3F5A49', faint: '#587061', up: '#16794A', down: '#B03A2A', cream: '#F3EFDD', soft: '#C9D9CE', track: 'rgba(11,34,20,0.10)' };
const BANDS = { strong: { on: '#5ED69A', fill: '#1FA463', text: '#0F6B3C' }, good: { on: '#EBCB63', fill: '#D4AF37', text: '#7A5C00' }, possible: { on: '#FFB35C', fill: '#E0922A', text: '#8A4F00' }, weak: { on: '#FF8A78', fill: '#D0503F', text: '#A33425' } } as const;

interface TextOpts { size: number; weight?: number; color: string; align?: 'left' | 'right' | 'center'; spacing?: number; italic?: boolean }
/** A thin wrapper over the canvas: text that measures, wraps and truncates by the real font, and remembers each run for the PDF's search layer. */
class G {
  runs: TextRun[] = [];
  constructor(readonly c: Ctx) {}
  setFont(o: Pick<TextOpts, 'size' | 'weight' | 'italic'>) { this.c.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 400} ${o.size}px ${FONT}`; }
  width(s: string, o: Pick<TextOpts, 'size' | 'weight' | 'italic'>) { this.setFont(o); return this.c.measureText(s).width; }
  text(s: string, x: number, y: number, o: TextOpts) {
    if (!s) return; this.setFont(o); const c = this.c; c.fillStyle = o.color; c.textAlign = o.align ?? 'left'; c.textBaseline = 'alphabetic';
    (c as unknown as { letterSpacing: string }).letterSpacing = o.spacing ? `${o.spacing}px` : '0px'; c.fillText(s, x, y); (c as unknown as { letterSpacing: string }).letterSpacing = '0px';
    const w = c.measureText(s).width; this.runs.push({ s, x: o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x, y, size: o.size });
  }
  /** Fits `s` on one line by cutting it and adding an ellipsis. */
  fit(s: string, maxW: number, o: Pick<TextOpts, 'size' | 'weight' | 'italic'>): string {
    if (this.width(s, o) <= maxW) return s; let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.width(`${s.slice(0, mid).trimEnd()}…`, o) <= maxW) lo = mid; else hi = mid - 1; }
    return `${s.slice(0, lo).trimEnd()}…`;
  }
  /** Greedy line breaking; honours new lines; breaks a word that is wider than the line. */
  wrap(s: string, maxW: number, o: Pick<TextOpts, 'size' | 'weight' | 'italic'>): string[] {
    const out: string[] = [];
    for (const para of s.split('\n')) {
      if (!para.trim()) { out.push(''); continue; }
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const t = line ? `${line} ${word}` : word;
        if (this.width(t, o) <= maxW) { line = t; continue; }
        if (line) { out.push(line); line = ''; }
        let rest = word;
        while (this.width(rest, o) > maxW) { let k = rest.length - 1; while (k > 1 && this.width(rest.slice(0, k), o) > maxW) k--; out.push(rest.slice(0, k)); rest = rest.slice(k); }
        line = rest;
      }
      if (line) out.push(line);
    }
    return out;
  }
  clamp(lines: string[], n: number, maxW: number, o: Pick<TextOpts, 'size' | 'weight' | 'italic'>): { lines: string[]; cut: boolean } {
    if (lines.length <= n) return { lines, cut: false };
    const keep = lines.slice(0, n); keep[n - 1] = this.fit(`${keep[n - 1]} ${lines[n]}`, maxW, o); if (!keep[n - 1].endsWith('…')) keep[n - 1] += '…'; return { lines: keep, cut: true };
  }
  rr(x: number, y: number, w: number, h: number, r: number) { const c = this.c; r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  box(x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, lw = 0.6) { this.rr(x, y, w, h, r); if (fill) { this.c.fillStyle = fill; this.c.fill(); } if (stroke) { this.c.strokeStyle = stroke; this.c.lineWidth = lw; this.c.stroke(); } }
  /** A horizontal bar graph: a track and the filled part. */
  bar(x: number, y: number, w: number, h: number, ratio: number, fill: string, track: string) { this.box(x, y, w, h, h / 2, track); const f = Math.max(0, Math.min(1, ratio)) * w; if (f > 0) this.box(x, y, Math.max(f, h), h, h / 2, fill); }
  line(x1: number, y1: number, x2: number, y2: number, color: string, lw = 0.6) { const c = this.c; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = color; c.lineWidth = lw; c.stroke(); }
}

// ------------------------------------------------------------------------------------------------ what goes on the card
const CONTROL = new RegExp('[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f\\u200b-\\u200f\\u2028\\u2029\\ufeff]', 'g');
const tidy = (s: string) => s.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(CONTROL, '').replace(/[  ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const sentence = (s: string, n = 64) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, '')}…`; };
interface Item { key: string; topic: string; ask: string; found?: string; delta?: number; read?: string }
/** Every question and probe the report suggested, joined to what the recruiter recorded for it, and the recruiter's own extra findings. */
export function evaluate(input: ScorecardInput): { answered: Item[]; open: Item[]; qTotal: number; qDone: number; pTotal: number; pDone: number } {
  const r = input.fit; const said = new Map(input.findings.filter((f) => f.answer.trim()).map((f) => [f.key, f] as const)); const adj = new Map(r.adjustments.map((a) => [a.key, a] as const));
  const listed: Item[] = []; const seen = new Set<string>();
  for (const q of r.questions) if (!seen.has(q.key)) { seen.add(q.key); listed.push({ key: q.key, topic: cap(q.label ?? (q.kind === 'skill' ? q.key.replace(/^skill:/, '') : sentence(q.q, 60))), ask: q.why }); }
  for (const p of r.probes) if (!seen.has(p.key)) { seen.add(p.key); listed.push({ key: p.key, topic: cap(p.topic), ask: p.detail }); }
  const withFound = (it: Item): Item => { const f = said.get(it.key); const a = adj.get(it.key); return f ? { ...it, found: f.answer.trim(), delta: a?.delta ?? 0, read: a?.read } : it; };
  const own: Item[] = input.findings.filter((f) => f.answer.trim() && !seen.has(f.key)).map((f) => withFound({ key: f.key, topic: cap(f.topic), ask: '' }));
  const all = [...listed.map(withFound), ...own];
  const answered = all.filter((i) => i.found !== undefined).map((it, n) => ({ it, n })).sort((a, b) => Math.abs(b.it.delta ?? 0) - Math.abs(a.it.delta ?? 0) || a.n - b.n).map((x) => x.it);
  const done = (k: string) => said.has(k);
  return { answered, open: all.filter((i) => i.found === undefined), qTotal: r.questions.length, qDone: r.questions.filter((q) => done(q.key)).length, pTotal: r.probes.length, pDone: r.probes.filter((p) => done(p.key)).length };
}
const signed = (n: number) => { const a = Math.abs(Math.round(n * 10) / 10); return n === 0 ? 'no change' : `${n > 0 ? '+' : '−'}${a} ${a === 1 ? 'pt' : 'pts'}`; };
const SPEAKER = /^((?:\[?[\p{L}][\p{L}\p{N} .'’-]{0,30}\]?)(?:\s*\(?\d{1,2}:\d{2}(?::\d{2})?\)?)?)\s*:\s+(\S.*)$/u;

type Op = { h: number; draw: (g: G, y: number) => void; keep?: number };
const TH = 9; // body text size on the annexure
/** Builds the whole scorecard: lays the pages out first (so "page 1 of N" is right), then paints on request. */
export function buildScorecard(input: ScorecardInput, measure: Ctx): Scorecard {
  const g0 = new G(measure); const r = input.fit; const ev = evaluate(input); const band = BANDS[r.band];
  const note = tidy(input.note ?? '').slice(0, MAX_NOTE); const transcriptRaw = tidy(input.transcript ?? ''); const transcript = transcriptRaw.slice(0, MAX_TRANSCRIPT); const cutTranscript = transcriptRaw.length > transcript.length;

  // ---------------------------------------------------------------- page 1 plan
  const noteO = { size: 8.6 }; const noteLines = note ? g0.clamp(g0.wrap(note, CW - 22, noteO), 5, CW - 22, noteO) : { lines: [], cut: false };
  const noteH = note ? 24 + noteLines.lines.length * 11.2 + 10 : 0;
  // the bar-graph rows: how many lines each explanation needs decides the row height
  const colW = (CW - 22) / 2; const dO = { size: 7.1 }; const detail = r.components.map((cp) => g0.clamp(g0.wrap(cp.detail, colW, dO), 2, colW, dO).lines);
  const compRows = Math.ceil(r.components.length / 2); const rowH: number[] = []; for (let k = 0; k < compRows; k++) rowH.push(Math.max(detail[k * 2]?.length ?? 1, detail[k * 2 + 1]?.length ?? 1) > 1 ? 43 : 34);
  const compY = BAND + 20; const evalY = compY + 24 + rowH.reduce((x, y) => x + y, 0) + 14;
  const noteBox = note ? 6 : 0; const chipMin = ev.open.length ? 46 : 0; const evalBottom = LIMIT - noteH - noteBox - chipMin;
  const IW = CW - 24; const tO = { size: 9.6, weight: 700 }; const aO = { size: 7.6 }; const fO = { size: 8.7 }; const rdO = { size: 7.6, italic: true };
  interface Placed { it: Item; topic: string; ask?: string; found: string[]; read?: string; h: number }
  /** Rich cards when they all fit; otherwise lighter ones (first without "Read as", then without "To probe", then two lines of the finding) so as many as possible stay on page 1. */
  const MODES = [{ ask: true, read: true, n: 3 }, { ask: true, read: false, n: 3 }, { ask: false, read: false, n: 3 }, { ask: false, read: false, n: 2 }];
  const placeWith = (m: (typeof MODES)[number]): Placed[] => {
    const out: Placed[] = []; let used = 0;
    for (const it of ev.answered) {
      const foundC = g0.clamp(g0.wrap(`“${it.found}”`, IW, fO), m.n, IW, fO); const ask = m.ask && it.ask ? g0.fit(`Why probed: ${it.ask}`, IW, aO) : undefined; const read = m.read && it.read ? g0.fit(it.read, IW, rdO) : undefined;
      const h = 9 + 12 + (ask ? 10 : 0) + foundC.lines.length * 11 + (read ? 10 : 0) + 7;
      if (evalY + 22 + used + h > evalBottom) break;
      out.push({ it, topic: g0.fit(it.topic, IW - 80, tO), ask, found: foundC.lines, read, h }); used += h + 6;
    }
    return out;
  };
  let placed: Placed[] = []; for (const m of MODES) { const t = placeWith(m); if (t.length > placed.length) placed = t; if (t.length === ev.answered.length) break; }
  // what is still to probe: as many chips as the page has room for (never more than four rows)
  const itemsEnd = evalY + 22 + placed.reduce((x, q) => x + q.h + 6, 0) + (placed.length < ev.answered.length ? 14 : 0) + (placed.length === 0 ? 22 : 0);
  const chipRowsMax = ev.open.length ? Math.max(1, Math.min(4, Math.floor((LIMIT - noteH - noteBox - itemsEnd - 26) / 19))) : 0;
  const chipO = { size: 7.6, weight: 600 }; const chips: { s: string; w: number; row: number; x: number }[] = []; let moreChips = 0;
  { let x = 0, row = 0; for (const it of ev.open) { const s2 = g0.fit(it.topic, 190, chipO); const w = g0.width(s2, chipO) + 14; if (x + w > CW && x > 0) { row++; x = 0; } if (row >= chipRowsMax) { moreChips++; continue; } chips.push({ s: s2, w, row, x }); x += w + 5; }
    while (moreChips && chips.length > 1 && chips[chips.length - 1].x + chips[chips.length - 1].w + 8 + 46 > CW) { chips.pop(); moreChips++; } }

  // ---------------------------------------------------------------- annexure plan
  const ops: Op[] = []; const W = CW;
  const heading = (s: string, sub?: string): Op => ({ h: 30, keep: 70, draw: (g, y) => { g.text(s.toUpperCase(), M, y + 12, { size: 8.6, weight: 800, color: K.goldInk, spacing: 1.4 }); g.line(M, y + 18, M + W, y + 18, 'rgba(158,127,28,0.55)', 0.7); if (sub) g.text(sub, M + W, y + 12, { size: 7.4, color: K.faint, align: 'right' }); } });
  const gap = (h: number): Op => ({ h, draw: () => undefined });
  const para = (s: string, o: { size: number; weight?: number; italic?: boolean }, color: string, lh: number, indent = 0): Op[] => g0.wrap(s, W - indent, o).map((ln) => ({ h: ln ? lh : lh * 0.5, draw: (g, y) => g.text(ln, M + indent, y + lh * 0.78, { ...o, color }) }));
  if (note && noteLines.cut) { ops.push(heading('Recruiter’s note — in full')); ops.push(...para(note, { size: TH }, K.ink, 12.4)); ops.push(gap(10)); }
  const toShow = ev.answered.filter((it) => !placed.some((p) => p.it === it) || placed.find((p) => p.it === it)!.found.some((l) => l.endsWith('…')));
  if (toShow.length) {
    ops.push(heading('Findings in full', 'what was found out on the call'));
    for (const it of toShow) {
      ops.push({ h: 15, keep: 60, draw: (g, y) => { g.text(g.fit(it.topic, W - 90, { size: 9.4, weight: 700 }), M, y + 11, { size: 9.4, weight: 700, color: K.ink }); if (it.delta !== undefined) g.text(signed(it.delta), M + W, y + 11, { size: 8, weight: 700, color: it.delta > 0 ? K.up : it.delta < 0 ? K.down : K.faint, align: 'right' }); } });
      if (it.ask) ops.push(...para(`Why probed: ${it.ask}`, { size: 7.8 }, K.faint, 10.6));
      ops.push(...para(`“${it.found}”`, { size: TH }, K.ink, 12.4, 6)); if (it.read) ops.push(...para(it.read, { size: 7.8, italic: true }, K.muted, 10.6)); ops.push(gap(8));
    }
    ops.push(gap(6));
  }
  if (moreChips && ops.length) { ops.push(heading('Still to probe')); ops.push(...para(ev.open.map((i) => `• ${i.topic}`).join('\n'), { size: TH }, K.ink, 12.4)); ops.push(gap(10)); }
  if (transcript) {
    ops.push(heading('Call transcript', `${transcript.split(/\s+/).filter(Boolean).length.toLocaleString('en-IN')} words`));
    for (const p of transcript.split('\n')) {
      if (!p.trim()) { ops.push(gap(5)); continue; }
      const m = SPEAKER.exec(p);
      if (m) { ops.push({ h: 12, keep: 40, draw: (g, y) => g.text(m[1].trim().toUpperCase(), M, y + 9, { size: 7.2, weight: 800, color: K.goldInk, spacing: 0.8 }) }); ops.push(...para(m[2], { size: TH }, K.ink, 12.4, 8)); ops.push(gap(3)); }
      else ops.push(...para(p, { size: TH }, K.ink, 12.4));
    }
    if (cutTranscript) { ops.push(gap(8)); ops.push(...para(`The transcript was cut here: only the first ${MAX_TRANSCRIPT.toLocaleString('en-IN')} characters are included.`, { size: 8, italic: true }, K.faint, 11)); }
  }
  // cut into pages
  const annex: Op[][] = [];
  if (ops.length) { let page: Op[] = []; let y = ANNEX_TOP; const top = () => { annex.push(page); page = []; y = ANNEX_TOP; };
    for (let i = 0; i < ops.length; i++) { const op = ops[i]; if (!page.length && op.h <= 6 && op.draw.length === 0) continue; const need = op.keep ?? op.h; if (y + need > FOOT - 14 && page.length) top(); page.push(op); y += op.h; }
    if (page.length) annex.push(page); }
  const pages = 1 + annex.length;

  // ---------------------------------------------------------------- painting
  const foot = (g: G, n: number) => {
    g.line(M, FOOT, M + CW, FOOT, 'rgba(158,127,28,0.6)', 0.7);
    g.text('Scored on the device by THE SLATE: fixed rules compare the CV with the job description, then the recruiter’s call findings are read again.', M, FOOT + 12, { size: 6.4, color: K.faint }); g.text('A guide for the decision, not the decision.', M, FOOT + 20, { size: 6.4, color: K.faint });
    g.text('CONFIDENTIAL', M, FOOT + 31, { size: 6.4, weight: 800, color: K.goldInk, spacing: 1.2 }); g.text(`Page ${n} of ${pages}`, M + CW, FOOT + 31, { size: 6.8, color: K.faint, align: 'right' });
  };
  const paintFirst = (g: G) => {
    const c = g.c;
    // header band
    const grd = c.createLinearGradient(0, 0, PAGE_W, BAND); grd.addColorStop(0, '#0B2214'); grd.addColorStop(1, '#06130B'); c.fillStyle = grd; c.fillRect(0, 0, PAGE_W, BAND); c.fillStyle = K.gold; c.fillRect(0, BAND, PAGE_W, 3);
    g.text('THE SLATE', M, 28, { size: 8.6, weight: 800, color: K.gold2, spacing: 2.6 }); g.text('CANDIDATE SCORECARD', M + g.width('THE SLATE', { size: 8.6, weight: 800 }) + 9 * 2.6 + 14, 28, { size: 7.4, weight: 600, color: K.soft, spacing: 1.8 }); g.text(`Prepared ${input.preparedOn}`, M + CW, 28, { size: 7.4, color: K.soft, align: 'right' });
    let ns = 25; while (ns > 15 && g.width(input.name, { size: ns, weight: 800 }) > 372) ns--;
    g.text(g.fit(input.name, 372, { size: ns, weight: 800 }), M, 62, { size: ns, weight: 800, color: '#FFF9E3' });
    const sub = [input.designation, input.company, input.location].filter(Boolean).join('  ·  '); if (sub) g.text(g.fit(sub, 372, { size: 9.2 }), M, 79, { size: 9.2, color: K.soft });
    g.text(g.fit(`For  ${[input.mandate, input.mandateCompany].filter(Boolean).join('  ·  ')}`, 372, { size: 9.6, weight: 700 }), M, 96, { size: 9.6, weight: 700, color: K.gold2 });
    // the score ring
    const cx = PAGE_W - M - 52, cy = 88, R = 41; c.lineCap = 'round'; c.lineWidth = 9; c.strokeStyle = 'rgba(255,255,255,0.14)'; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
    if (r.score > 0) { c.strokeStyle = band.on; c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.min(100, r.score)) / 100); c.stroke(); } c.lineCap = 'butt';
    g.text(String(r.score), cx - 3, cy + 11, { size: 30, weight: 800, color: '#FFF9E3', align: 'center' }); g.text('%', cx + g.width(String(r.score), { size: 30, weight: 800 }) / 2 - 1, cy - 2, { size: 11, weight: 700, color: band.on, align: 'left' });
    g.text(r.label.toUpperCase(), cx, cy + R + 16, { size: 8, weight: 800, color: band.on, align: 'center', spacing: 1.2 }); g.text(`Calculated ${input.calculatedOn}`, cx, cy + R + 28, { size: 6.6, color: K.soft, align: 'center' });
    // the bar graphs in the header
    const rows: { label: string; ratio: number; value: string; color: string }[] = [
      { label: 'CV against the JD', ratio: r.baseScore / 100, value: `${r.baseScore}%`, color: K.soft },
      { label: 'After the call findings', ratio: r.adjustments.length ? r.score / 100 : 0, value: r.adjustments.length ? `${r.score}%  (${signed(r.score - r.baseScore)})` : 'none recorded yet', color: band.on },
      { label: 'Questions covered', ratio: ev.qTotal ? ev.qDone / ev.qTotal : 0, value: `${ev.qDone} of ${ev.qTotal}`, color: K.gold2 },
      { label: 'Gaps probed', ratio: ev.pTotal ? ev.pDone / ev.pTotal : 0, value: `${ev.pDone} of ${ev.pTotal}`, color: K.gold2 },
    ];
    rows.forEach((row, i) => { const y = 118 + i * 14.5; g.text(row.label, M, y, { size: 7.6, color: K.soft }); g.bar(M + 112, y - 6, 150, 6, row.ratio, row.color, 'rgba(255,255,255,0.14)'); g.text(row.value, M + 272, y, { size: 7.8, weight: 700, color: '#FFF9E3' }); });
    // how the score was made
    const sect = (title: string, y: number, right?: string) => { g.text(title.toUpperCase(), M, y, { size: 8.6, weight: 800, color: K.goldInk, spacing: 1.4 }); g.line(M, y + 6, M + CW, y + 6, 'rgba(158,127,28,0.55)', 0.7); if (right) g.text(right, M + CW, y, { size: 7.4, color: K.faint, align: 'right' }); };
    sect('How the score was made', compY, `${r.score} out of 100`);
    let rowTop = compY + 24; const tops: number[] = rowH.map((h) => { const t = rowTop; rowTop += h; return t; });
    r.components.forEach((cp, i) => {
      const col = i % 2 ? 1 : 0; const x = M + col * (colW + 22); const y = tops[i >> 1]; const na = cp.ratio === null;
      g.text(g.fit(cp.label, colW - 60, { size: 8.4, weight: 650 }), x, y + 8, { size: 8.4, weight: 650, color: na ? K.faint : K.ink }); g.text(na ? 'not assessed' : `${cp.points} / ${cp.weight}`, x + colW, y + 8, { size: 8.2, weight: 700, color: na ? K.faint : K.ink, align: 'right' });
      g.bar(x, y + 12.5, colW, 5, na ? 0 : cp.ratio!, band.fill, K.track); detail[i].forEach((ln, k) => g.text(ln, x, y + 27 + k * 9, { ...dO, color: K.faint }));
    });
    // what was probed and found
    sect('What we set out to probe — and what was found', evalY, ev.answered.length ? `${ev.answered.length} finding${ev.answered.length === 1 ? '' : 's'} recorded` : undefined);
    let y = evalY + 22;
    if (!placed.length) { g.text(ev.answered.length ? '' : 'No findings recorded yet. Ask the questions on the screening sheet, then record what the candidate said.', M, y + 12, { size: 8.6, italic: true, color: K.faint }); y += 22; }
    for (const p of placed) {
      const d = p.it.delta ?? 0; const colr = d > 0 ? K.up : d < 0 ? K.down : K.gold;
      g.box(M, y, CW, p.h, 6, K.card, K.line); g.box(M, y, 3.2, p.h, 1.6, colr);
      g.text(p.topic, M + 12, y + 17, { size: 9.6, weight: 700, color: K.ink }); g.text(signed(d), M + CW - 10, y + 17, { size: 8.2, weight: 800, color: d > 0 ? K.up : d < 0 ? K.down : K.faint, align: 'right' });
      let yy = y + 17; if (p.ask) { yy += 10; g.text(p.ask, M + 12, yy, { size: 7.6, color: K.faint }); }
      for (const ln of p.found) { yy += 11; g.text(ln, M + 12, yy, { size: 8.7, color: K.ink }); } if (p.read) { yy += 10; g.text(p.read, M + 12, yy, { size: 7.6, italic: true, color: K.muted }); }
      y += p.h + 6;
    }
    if (placed.length < ev.answered.length) { g.text(`+ ${ev.answered.length - placed.length} more finding${ev.answered.length - placed.length === 1 ? '' : 's'} in full on the next page`, M, y + 8, { size: 7.8, weight: 600, color: K.goldInk }); y += 14; }
    if (chips.length) {
      y += 4; g.text(`STILL TO PROBE${ev.open.length ? `  (${ev.open.length})` : ''}`, M, y + 8, { size: 7.4, weight: 800, color: K.goldInk, spacing: 1.2 });
      for (const ch of chips) { const cx2 = M + ch.x, cy2 = y + 16 + ch.row * 19; g.box(cx2, cy2, ch.w, 14.5, 7.2, 'rgba(212,175,55,0.14)', 'rgba(158,127,28,0.5)'); g.text(ch.s, cx2 + 7, cy2 + 10.4, { size: 7.6, weight: 600, color: K.ink }); }
      if (moreChips) { const last = chips[chips.length - 1]; g.text(`+${moreChips} more`, M + last.x + last.w + 8, y + 16 + last.row * 19 + 10.4, { size: 7.6, weight: 600, color: K.goldInk }); }
    }
    if (note) {
      const ny = LIMIT - noteH + 2; g.box(M, ny, CW, noteH - 4, 7, '#FFF6D6', 'rgba(158,127,28,0.6)', 0.8); g.box(M, ny, 3.2, noteH - 4, 1.6, K.gold);
      g.text('RECRUITER’S NOTE', M + 12, ny + 14, { size: 7.6, weight: 800, color: K.goldInk, spacing: 1.2 }); noteLines.lines.forEach((ln, i) => g.text(ln, M + 12, ny + 27 + i * 11.2, { size: 8.6, color: K.ink }));
    }
  };
  const paintAnnex = (g: G, idx: number) => {
    const c = g.c; c.fillStyle = K.ink; c.fillRect(0, 0, PAGE_W, 38); c.fillStyle = K.gold; c.fillRect(0, 38, PAGE_W, 2);
    g.text('THE SLATE', M, 24, { size: 8.2, weight: 800, color: K.gold2, spacing: 2.4 }); g.text(g.fit(`${input.name}  ·  ${input.mandate}`, 330, { size: 8.6, weight: 600 }), M + g.width('THE SLATE', { size: 8.2, weight: 800 }) + 9 * 2.4 + 16, 24, { size: 8.6, weight: 600, color: '#FFF9E3' }); g.text('ANNEXURE', M + CW, 24, { size: 7.4, weight: 700, color: K.soft, align: 'right', spacing: 1.6 });
    let y = ANNEX_TOP; for (const op of annex[idx]) { op.draw(g, y); y += op.h; }
  };
  return {
    pages, summary: { shown: placed.length, findings: ev.answered.length, open: ev.open.length, annexPages: annex.length },
    paint(page, ctx, scale) {
      const g = new G(ctx); ctx.save(); ctx.scale(scale, scale); ctx.fillStyle = K.paper; ctx.fillRect(0, 0, PAGE_W, PAGE_H);
      if (page === 0) paintFirst(g); else paintAnnex(g, page - 1); foot(g, page + 1); ctx.restore(); return g.runs;
    },
  };
}
