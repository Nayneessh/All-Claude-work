/**
 * "Tidy with AI" keeps your phone numbers, e-mail addresses and links out of what is sent and puts them back afterwards: each one is swapped for a marker the AI must keep,
 * and the result is refused (never applied) if any marker is missing — so a tidied note cannot lose or change a contact detail. The server removes identifiers as well; this makes the round trip lossless.
 */
const EMAIL = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63})+/g;
const LINK = /(?:https?:\/\/|www\.)\S+/gi;
const PHONE = /(?<![\d.])(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?){2,4}\d{2,4}(?![\d.])/g;
export const MAX_TIDY = 6000;

export function protectDetails(text: string): { safe: string; tokens: string[] } {
  const tokens: string[] = []; const keep = (m: string) => { tokens.push(m); return `[[c${tokens.length}]]`; };
  const safe = text.replace(EMAIL, keep).replace(LINK, keep).replace(PHONE, (m) => {
    const digits = m.replace(/\D/g, '').length; if (/^(?:(?:19|20)\d{2}[\s-]*)+$/.test(m.trim())) return m; // a run of years is not a number
    return digits >= 10 || (m.trim().startsWith('+') && digits >= 8) ? keep(m) : m;
  });
  return { safe, tokens };
}
/** The tidied text with every detail put back, or null when the AI dropped or invented a marker. */
export function restoreDetails(out: string, tokens: string[]): string | null {
  const found = out.match(/\[\[c\d+\]\]/g) ?? []; if (new Set(found).size !== tokens.length || found.some((f) => Number(f.slice(3, -2)) > tokens.length || Number(f.slice(3, -2)) < 1)) return null;
  return out.replace(/\[\[c(\d+)\]\]/g, (_, n) => tokens[Number(n) - 1]);
}
export const tidyQuestion = (safe: string): string => `TIDY THIS NOTE. Rewrite the recruiter's note below as a clear, concise note in plain English: fix spelling and grammar, order it sensibly, use short lines or "- " bullets where they help. Keep EVERY fact, name, number, date and every marker like [[c1]] exactly as written; add nothing, guess nothing, and give no advice. Put ONLY the rewritten note in "reply" and use no tool.\n\nNOTE:\n${safe}`;
