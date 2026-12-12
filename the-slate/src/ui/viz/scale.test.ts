import { describe, expect, it } from 'vitest';
import { areaPath, clamp, donutArcs, fmtCompact, inkOn, luminance, linePath, mix, nearestIndex, niceTicks, pct, readableFill, squarify } from './scale';

describe('niceTicks', () => {
  it('rounds the top up to a clean number and starts at 0', () => {
    expect(niceTicks(87)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(1000)).toEqual([0, 250, 500, 750, 1000]);
  });
  it('counts never get fractional ticks', () => {
    expect(niceTicks(1)).toEqual([0, 1]); expect(niceTicks(3)).toEqual([0, 1, 2, 3]); expect(niceTicks(2)).toEqual([0, 1, 2]);
    for (let m = 1; m <= 60; m++) for (const t of niceTicks(m)) expect(Number.isInteger(t), `max ${m} tick ${t}`).toBe(true);
    expect(niceTicks(1, 4, false)).toEqual([0, 0.25, 0.5, 0.75, 1]); // still available for real-valued data
  });
  it('survives empty or invalid data', () => { expect(niceTicks(0)).toEqual([0, 1]); expect(niceTicks(NaN)).toEqual([0, 1]); });
  it('always covers the maximum', () => { for (const m of [1, 3, 9, 13, 99, 101, 4321]) expect(Math.max(...niceTicks(m))).toBeGreaterThanOrEqual(m); });
});

describe('number formatting', () => {
  it('uses one compact style', () => { expect(fmtCompact(950)).toBe('950'); expect(fmtCompact(12900)).toBe('12.9K'); expect(fmtCompact(4_200_000)).toBe('4.2M'); expect(fmtCompact(0)).toBe('0'); });
  it('percentages never divide by zero', () => { expect(pct(1, 0)).toBe(0); expect(pct(1, 3)).toBe(33); expect(pct(2, 3)).toBe(67); });
  it('clamp', () => { expect(clamp(5, 0, 3)).toBe(3); expect(clamp(-1, 0, 3)).toBe(0); });
});

describe('nearestIndex', () => {
  it('snaps to the closest x', () => { const xs = [0, 10, 20, 40]; expect(nearestIndex(xs, 4)).toBe(0); expect(nearestIndex(xs, 6)).toBe(1); expect(nearestIndex(xs, 31)).toBe(3); expect(nearestIndex(xs, 999)).toBe(3); expect(nearestIndex([], 1)).toBe(-1); });
});

describe('donutArcs', () => {
  it('fractions add up to 1 and zero-value parts draw nothing', () => {
    const a = donutArcs([{ key: 'a', value: 2 }, { key: 'b', value: 0 }, { key: 'c', value: 6 }], 100, 100, 80, 50);
    expect(a.map((x) => x.key)).toEqual(['a', 'c']); expect(a.reduce((s, x) => s + x.frac, 0)).toBeCloseTo(1, 6); expect(a[0].frac).toBeCloseTo(0.25, 6);
  });
  it('a single part becomes a full ring (no gap)', () => { const a = donutArcs([{ key: 'x', value: 5 }], 100, 100, 80, 50); expect(a).toHaveLength(1); expect(a[0].end - a[0].start).toBeGreaterThan(Math.PI * 2 - 0.01); });
  it('empty input gives no arcs', () => { expect(donutArcs([], 0, 0, 10, 5)).toEqual([]); expect(donutArcs([{ key: 'a', value: 0 }], 0, 0, 10, 5)).toEqual([]); });
  it('paths are well-formed', () => { for (const x of donutArcs([{ key: 'a', value: 1 }, { key: 'b', value: 3 }], 100, 100, 80, 50)) expect(x.path).toMatch(/^M[\d.\- ]+A.*Z$/); });
});

describe('squarify', () => {
  const items = [{ key: 'a', value: 6 }, { key: 'b', value: 6 }, { key: 'c', value: 4 }, { key: 'd', value: 3 }, { key: 'e', value: 2 }, { key: 'f', value: 2 }, { key: 'g', value: 1 }];
  it('tiles the area exactly, in proportion, inside the bounds', () => {
    const r = squarify(items, 400, 200); const area = r.reduce((s, t) => s + t.w * t.h, 0);
    expect(area).toBeCloseTo(400 * 200, 3);
    for (const t of r) { expect(t.x).toBeGreaterThanOrEqual(-1e-6); expect(t.y).toBeGreaterThanOrEqual(-1e-6); expect(t.x + t.w).toBeLessThanOrEqual(400 + 1e-6); expect(t.y + t.h).toBeLessThanOrEqual(200 + 1e-6); }
    const total = items.reduce((s, i) => s + i.value, 0); const a = r.find((t) => t.key === 'a')!; expect((a.w * a.h) / (400 * 200)).toBeCloseTo(6 / total, 6);
  });
  it('tiles do not overlap', () => {
    const r = squarify(items, 300, 300);
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const a = r[i], b = r[j]; const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x); const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); expect(ox > 1e-6 && oy > 1e-6).toBe(false); }
  });
  it('drops zero values and handles degenerate input', () => { expect(squarify([{ key: 'a', value: 0 }], 10, 10)).toEqual([]); expect(squarify([], 10, 10)).toEqual([]); expect(squarify(items, 0, 10)).toEqual([]); expect(squarify([{ key: 'a', value: 5 }], 50, 20)[0]).toMatchObject({ x: 0, y: 0, w: 50, h: 20 }); });
});

describe('paths and colour', () => {
  it('line and area paths', () => { expect(linePath([[0, 1], [2, 3]])).toBe('M0 1L2 3'); expect(areaPath([[0, 1], [2, 3]], 10)).toBe('M0 1L2 3L2 10L0 10Z'); expect(areaPath([], 10)).toBe(''); });
  it('mix blends endpoints', () => { expect(mix('#000000', '#ffffff', 0)).toBe('#000000'); expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff'); expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080'); });
  it('picks whichever ink has more contrast, also on mid tones', () => {
    const ratio = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    for (const fill of ['#8F8147', '#A48F43', '#6D6B4F', '#D4AF37', '#1B3563', '#4F8FEA', '#7A8DB3']) expect(ratio(fill, inkOn(fill)), fill).toBeGreaterThanOrEqual(4.5);
  });
  it('a tile fill is eased until its ink reaches 4.5:1 — every step of the night and day ramps, including the dead mid-tone where neither white nor near-black reaches it', () => {
    const ratio = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    expect(ratio('#867B4A', inkOn('#867B4A'))).toBeLessThan(4.5); // the colour the audit caught on the location tile
    for (const [lo, hi] of [['#1B3563', '#D4AF37'], ['#CFE3C4', '#B98A12']]) for (let i = 0; i <= 100; i++) { const raw = mix(lo, hi, 0.12 + (i / 100) * 0.88); const r = readableFill(raw); expect(ratio(r.fill, r.ink), `${raw} → ${r.fill}`).toBeGreaterThanOrEqual(4.5); }
    expect(readableFill('#0F1E3A').fill).toBe('#0F1E3A'); // a colour that already reads well is not touched
  });
  it('picks readable ink', () => { expect(inkOn('#ffffff')).toBe('#0b1220'); expect(inkOn('#0F1E3A')).toBe('#ffffff'); expect(inkOn('#D4AF37')).toBe('#0b1220'); });
});
