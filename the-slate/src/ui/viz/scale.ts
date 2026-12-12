/** Pure geometry and number helpers for the chart kit. No React, no DOM — unit-tested. */

/**
 * Round a maximum up to a "nice" axis top (1, 2, 2.5, 5, 10 × 10ⁿ) and return evenly spaced ticks from 0.
 * `integer` (default) keeps every tick a whole number: these charts count people, tasks and mandates, and "0.3 tasks" is meaningless.
 */
export function niceTicks(max: number, target = 4, integer = true): number[] {
  if (!Number.isFinite(max) || max <= 0) return [0, 1];
  const raw = max / target; const pow = 10 ** Math.floor(Math.log10(raw)); const f = raw / pow; let step = 10 * pow;
  for (const c of [1, 2, 2.5, 5, 10]) { const s = Math.round(c * pow * 1e6) / 1e6; if (c >= f - 1e-9 && (!integer || Number.isInteger(s))) { step = s; break; } }
  if (integer && step < 1) step = 1;
  const top = Math.ceil(max / step - 1e-9) * step; const out: number[] = [];
  for (let v = 0; v <= top + step / 1e6; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** 1,284 · 12.9K · 4.2M — one style per axis. */
export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '')}K`;
  return Number.isInteger(n) ? n.toLocaleString('en-IN') : String(Math.round(n * 10) / 10);
}
export const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Index of the entry in a sorted ascending array that is nearest to `x`. */
export function nearestIndex(xs: number[], x: number): number {
  if (!xs.length) return -1;
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
  return Math.abs(xs[lo] - x) <= Math.abs(xs[hi] - x) ? lo : hi;
}

// ------------------------------------------------------------------------------------------------ donut
export interface Arc { key: string; start: number; end: number; frac: number; path: string; mid: number }
const polar = (cx: number, cy: number, r: number, a: number): [number, number] => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
/**
 * Donut segments. Angles start at 12 o'clock and run clockwise. A fixed angular gap separates segments
 * (white space does the separating — never a stroke). A lone segment becomes a full ring.
 */
export function donutArcs(items: { key: string; value: number }[], cx: number, cy: number, rOuter: number, rInner: number, gapPx = 2): Arc[] {
  const live = items.filter((i) => i.value > 0); const total = live.reduce((s, i) => s + i.value, 0);
  if (!total) return [];
  const gap = live.length > 1 ? gapPx / rOuter : 0; const tau = Math.PI * 2; let a = 0; const out: Arc[] = [];
  for (const i of live) {
    const frac = i.value / total; const span = frac * tau; const s = a + gap / 2; const e = a + span - gap / 2; a += span;
    const full = live.length === 1; const end = full ? s + tau - 0.0001 : Math.max(s + 0.0001, e);
    const large = end - s > Math.PI ? 1 : 0;
    const [x1, y1] = polar(cx, cy, rOuter, s); const [x2, y2] = polar(cx, cy, rOuter, end); const [x3, y3] = polar(cx, cy, rInner, end); const [x4, y4] = polar(cx, cy, rInner, s);
    const f = (n: number) => Math.round(n * 100) / 100;
    out.push({ key: i.key, start: s, end, frac, mid: (s + end) / 2,
      path: `M${f(x1)} ${f(y1)}A${rOuter} ${rOuter} 0 ${large} 1 ${f(x2)} ${f(y2)}L${f(x3)} ${f(y3)}A${rInner} ${rInner} 0 ${large} 0 ${f(x4)} ${f(y4)}Z` });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ lines
export const linePath = (pts: [number, number][]): string => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`).join('');
export const areaPath = (pts: [number, number][], baseY: number): string => (pts.length ? `${linePath(pts)}L${pts[pts.length - 1][0]} ${baseY}L${pts[0][0]} ${baseY}Z` : '');

// ------------------------------------------------------------------------------------------------ treemap
export interface TreeRect { key: string; x: number; y: number; w: number; h: number; value: number }
/** Squarified treemap (Bruls et al.). Items with value ≤ 0 are dropped. Rects tile the w×h area exactly. */
export function squarify(items: { key: string; value: number }[], w: number, h: number): TreeRect[] {
  const live = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = live.reduce((s, i) => s + i.value, 0);
  if (!live.length || w <= 0 || h <= 0 || !total) return [];
  const scale = (w * h) / total; const nodes = live.map((i) => ({ ...i, area: i.value * scale }));
  const out: TreeRect[] = []; let x = 0, y = 0, rw = w, rh = h; let row: typeof nodes = [];
  const worst = (r: typeof nodes, side: number) => {
    const s = r.reduce((t, n) => t + n.area, 0); const mx = Math.max(...r.map((n) => n.area)); const mn = Math.min(...r.map((n) => n.area));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  const flush = () => {
    if (!row.length) return;
    const s = row.reduce((t, n) => t + n.area, 0);
    if (rw >= rh) { const cw = s / rh; let cy = y; for (const n of row) { const ch = n.area / cw; out.push({ key: n.key, x, y: cy, w: cw, h: ch, value: n.value }); cy += ch; } x += cw; rw -= cw; }
    else { const ch = s / rw; let cx = x; for (const n of row) { const cw = n.area / ch; out.push({ key: n.key, x: cx, y, w: cw, h: ch, value: n.value }); cx += cw; } y += ch; rh -= ch; }
    row = [];
  };
  for (const n of nodes) {
    const side = Math.min(rw, rh);
    if (!row.length || worst([...row, n], side) <= worst(row, side)) row.push(n); else { flush(); row.push(n); }
  }
  flush();
  return out;
}

// ------------------------------------------------------------------------------------------------ colour
const hex = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
/** Mix two #rrggbb colours (t = 0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hex(a); const [r2, g2, b2] = hex(b); const k = clamp(t, 0, 1);
  const h = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${h(lerp(r1, r2, k))}${h(lerp(g1, g2, k))}${h(lerp(b1, b2, k))}`;
}
/** Relative luminance 0..1 (WCAG). */
export function luminance(c: string): number {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = hex(c); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** White or near-black, whichever has the higher contrast on this fill (not a fixed brightness cut-off, which fails on mid tones). */
export const inkOn = (fill: string): string => {
  const L = luminance(fill); const dark = '#0b1220';
  return (L + 0.05) / (luminance(dark) + 0.05) >= 1.05 / (L + 0.05) ? dark : '#ffffff';
};
const ratioOf = (a: string, b: string): number => { const x = luminance(a); const y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** A tile fill and its ink such that the text reaches WCAG AA (4.5:1). On a mid-tone neither white nor near-black may reach it, so the fill is eased a few per cent towards the nearer end — the ramp stays recognisable, the numbers stay readable. */
export function readableFill(fill: string): { fill: string; ink: string } {
  let f = fill; let ink = inkOn(f); const toward = ink === '#ffffff' ? '#000000' : '#ffffff';
  for (let i = 0; i < 40 && ratioOf(f, ink) < 4.6; i++) { f = mix(f, toward, 0.03); ink = inkOn(f); }
  return { fill: f, ink };
}
