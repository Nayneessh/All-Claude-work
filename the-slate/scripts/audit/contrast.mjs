#!/usr/bin/env node
// Colour-contrast audit of what is actually rendered: every visible piece of text vs the background really behind it (alpha layers composited).
// Library:  import { contrastViolations } from './contrast.mjs'  → (page, { min }) => violations[]   ·   CLI: see bottom.

/** Runs inside the page. Returns one entry per text-bearing element whose contrast is below its WCAG threshold. */
function inPage(opts) {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const over = (top, bot) => { const a = top.a + bot.a * (1 - top.a); if (a === 0) return { r: 0, g: 0, b: 0, a: 0 }; const f = (t, b) => (t * top.a + b * bot.a * (1 - top.a)) / a; return { r: f(top.r, bot.r), g: f(top.g, bot.g), b: f(top.b, bot.b), a }; };
  const lum = ({ r, g, b }) => { const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  /** The colour behind an element: layers from the element up to the first opaque one. Gradients count as their first colour stop. */
  /** Every colour a layer can show: all stops of a gradient (worst case), or its one solid colour. Top-most layer first. */
  const layersOf = (cs) => {
    const out = []; const img = cs.backgroundImage;
    if (img && img !== 'none') { const parts = []; let d = 0, cur = ''; for (const ch of img) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { parts.push(cur); cur = ''; } else cur += ch; } parts.push(cur);
      for (const part of parts) { if (/conic-gradient/.test(part)) continue; /* a ring, not a uniform backdrop */ const cols = (part.match(/rgba?\([^)]+\)/g) || []).map(parse).filter(Boolean); if (cols.length) out.push(cols); } }
    const bg = parse(cs.backgroundColor); if (bg && bg.a > 0) out.push([bg]); return out;
  };
  /** The possible backdrops behind an element (one per gradient stop), so the audit judges the worst point of a gradient page. */
  const backdrops = (el) => {
    const stack = []; let e = el;
    while (e) { const ls = layersOf(getComputedStyle(e)); stack.push(...ls); if (ls.some((l) => l.every((c) => c.a >= 0.999))) break; e = e.parentElement; }
    const compose = (pick) => { let out = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) { const c = pick(stack[i], i); if (c) out = over(c, out); } return out; };
    const variants = [compose((l) => l[0])]; stack.forEach((l, i) => { for (let k = 1; k < l.length; k++) variants.push(compose((m, j) => (j === i ? m[k] : m[0]))); }); return variants;
  };
  const seen = []; const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = (n.nodeValue || '').trim(); if (!t) continue; const el = n.parentElement; if (!el || el.closest('script,style,noscript,svg title')) continue; if (el.closest('[disabled],:disabled,[aria-disabled="true"]')) continue; // inactive controls are exempt (WCAG 1.4.3)
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const rect = el.getBoundingClientRect(); if (rect.width < 1 || rect.height < 1) continue; if (rect.bottom < 0 || rect.top > 100000) continue;
    let hidden = false; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.opacity === '0' || s.display === 'none' || (e.className && String(e.className).includes('sr-only'))) { hidden = true; break; } } if (hidden) continue;
    const fg0 = parse(cs.color); if (!fg0) continue; const vs = backdrops(el); const op = (() => { let o = 1; for (let e = el; e; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity); return o; })();
    const size = parseFloat(cs.fontSize); const bold = parseInt(cs.fontWeight, 10) >= 700; const large = size >= 24 || (bold && size >= 18.66); const need = large ? 3 : opts.min;
    let worst = null; for (const bg of vs) { const fg = over({ ...fg0, a: fg0.a * op }, bg); const r = ratio(fg, bg); if (!worst || r < worst.r) worst = { r, fg, bg }; }
    if (worst.r < need) seen.push({ ratio: Math.round(worst.r * 100) / 100, need, text: t.slice(0, 40), where: `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`, fg: `rgb(${Math.round(worst.fg.r)},${Math.round(worst.fg.g)},${Math.round(worst.fg.b)})`, bg: `rgb(${Math.round(worst.bg.r)},${Math.round(worst.bg.g)},${Math.round(worst.bg.b)})` });
  }
  return seen;
}
export async function contrastViolations(page, { min = 4.5 } = {}) { return page.evaluate(inPage, { min }); }
/** Group by element class so a hundred identical cells read as one finding. */
export function summarize(list) {
  const m = new Map(); for (const v of list) { const k = `${v.where} ${v.fg} on ${v.bg}`; const e = m.get(k) ?? { ...v, count: 0 }; e.count++; if (v.ratio < e.ratio) e.ratio = v.ratio; m.set(k, e); }
  return [...m.values()].sort((a, b) => a.ratio - b.ratio);
}

// ---------------------------------------------------------------- CLI:  node scripts/audit/contrast.mjs <baseUrl>   (needs E2E_EMAIL / E2E_PASSWORD)
if (import.meta.url === `file://${process.argv[1]}`) {
  const { chromium } = await import('@playwright/test'); const base = (process.argv[2] ?? 'http://127.0.0.1:4175').replace(/\/$/, ''); const min = Number(process.env.MIN ?? 4.5);
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); let bad = 0;
  const audit = async (label) => { const v = summarize(await contrastViolations(page, { min })); bad += v.length; console.log(`\n## ${label}: ${v.length} finding(s)`); for (const x of v.slice(0, 14)) console.log(`  ${x.ratio}:1 (need ${x.need})  ${x.where}  "${x.text}" ×${x.count}  ${x.fg} on ${x.bg}`); };
  await page.goto(base + '/'); await page.waitForTimeout(800); await audit('login');
  await page.getByLabel('Email').fill(process.env.E2E_EMAIL); await page.getByLabel('Password').fill(process.env.E2E_PASSWORD); await page.getByRole('button', { name: 'Sign in' }).click(); await page.getByRole('button', { name: 'Open menu' }).waitFor();
  for (const [label, path, wait] of [['dashboard (sample)', '/?sample=1', '.donut-svg'], ['candidates (sample)', '/?sample=1&tab=candidates', '.donut-svg'], ['dashboard (your data)', '/', null], ['mandates', '/mandates', null], ['talent', '/talent', null], ['the slate', '/slate', null], ['sop', '/sop', null], ['settings', '/settings', null]]) {
    await page.goto(base + path); if (wait) await page.locator(wait).first().waitFor(); await page.waitForTimeout(1200); await audit(label);
  }
  await page.goto(base + '/mandates'); await page.getByRole('button', { name: 'New mandate' }).click(); await page.waitForTimeout(500); await audit('new-mandate dialog');
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Open menu' }).click(); await page.waitForTimeout(400); await audit('menu open');
  await b.close(); console.log(`\n${bad} grouped finding(s) in total (threshold ${min}:1, large text 3:1)`); process.exit(bad ? 1 : 0);
}
