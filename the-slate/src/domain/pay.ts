/** Pay as lakhs of rupees ("65 lakhs", "1.2 crore", "65 LPA", "₹65,00,000"). A range gives its upper end. Foreign currencies are left unread. */
export function lakhsOf(s: string | null | undefined): number | null {
  if (!s || /\$|usd|€|eur|£|gbp|aed|sgd|dirham/i.test(s)) return null; const t = s.toLowerCase().replace(/,/g, ''); let best: number | null = null;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(crores?|cr\b|lakhs?|lacs?|lpa|l\b)?/g)) {
    let v = Number(m[1]); const u = m[2]; if (!Number.isFinite(v)) continue;
    if (u && /^cr/.test(u)) v *= 100; else if (!u && v >= 100000) v /= 100000; else if (!u && v >= 1000) continue;
    best = Math.max(best ?? 0, v);
  }
  return best;
}
