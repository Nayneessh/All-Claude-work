/**
 * Phone numbers and email addresses as people type them → links that open the right app.
 * Pure functions, no browser APIs, so they are unit-tested and portable.
 *
 * What a link can and cannot do:
 *  - `tel:` hands the number to whatever calling app the device has registered (the phone's dialler, or on a laptop Phone Link, FaceTime, Teams, Skype …).
 *  - `https://wa.me/<number>` opens that person's WhatsApp chat (WhatsApp app or WhatsApp Web), optionally with a message already typed.
 *    WhatsApp offers no link that starts a *call*; the call button is one tap inside the chat.
 */

/** Digits only. */
export const digitsOf = (s: string | null | undefined): string => (s ?? '').replace(/\D/g, '');

/** How many digits a national number has (without trunk "0"), for the countries recruiters most often dial. Unknown → no rule. */
const NATIONAL_LENGTH: Record<string, number> = { '91': 10, '1': 10, '44': 10, '971': 9, '65': 8, '61': 9, '966': 9, '974': 8, '968': 8, '973': 8, '965': 8, '49': 10, '33': 9, '81': 10 };

export interface IntlNumber { ok: boolean; /** E.164 digits, no "+": 919820012345 */ digits: string; /** "+919820012345" or "" */ e164: string; /** true when the country code was not in the number and the default was used */ assumedCountry: boolean }
const NO: IntlNumber = { ok: false, digits: '', e164: '', assumedCountry: false };

/**
 * Turns "98200 12345", "09820012345", "+91-98200-12345", "0091 98200 12345", "919820012345" or "022 2555 0101" into international form.
 * A leading "+" or "00" means the country code is already there; otherwise the default country code is added.
 */
export function toInternational(raw: string | null | undefined, defaultCc = '91'): IntlNumber {
  const text = (raw ?? '').trim(); if (!text) return NO;
  const cc = digitsOf(defaultCc) || '91'; let d = digitsOf(text);
  if (!d) return NO;
  let assumed = false;
  if (text.startsWith('+')) { /* country code present */ }
  else if (d.startsWith('00')) d = d.slice(2);
  else {
    const nat = NATIONAL_LENGTH[cc];
    if (d.startsWith(cc) && (nat ? d.length === cc.length + nat : d.length >= cc.length + 8 && d.length >= 11)) { /* typed with the country code but no "+" */ }
    else { if (d.startsWith('0')) d = d.replace(/^0+/, ''); d = cc + d; assumed = true; } // national number (a leading 0 is the trunk prefix)
  }
  if (d.length < 8 || d.length > 15) return NO; // E.164: 8–15 digits is all a phone number can be
  return { ok: true, digits: d, e164: `+${d}`, assumedCountry: assumed };
}

/** Is this good enough to dial? */
export const isDialable = (raw: string | null | undefined, cc = '91'): boolean => toInternational(raw, cc).ok;

/** `tel:+919820012345`, or null when the number cannot be dialled. */
export const telHref = (raw: string | null | undefined, cc = '91'): string | null => { const n = toInternational(raw, cc); return n.ok ? `tel:${n.e164}` : null; };
/** `sms:+919820012345` */
export const smsHref = (raw: string | null | undefined, cc = '91'): string | null => { const n = toInternational(raw, cc); return n.ok ? `sms:${n.e164}` : null; };
/** `https://wa.me/919820012345?text=Hi%20Rahul` — opens the WhatsApp chat; `text` is typed for you, never sent. */
export function whatsappHref(raw: string | null | undefined, cc = '91', text?: string): string | null {
  const n = toInternational(raw, cc); if (!n.ok) return null;
  const t = (text ?? '').trim();
  return `https://wa.me/${n.digits}${t ? `?text=${encodeURIComponent(t)}` : ''}`;
}
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** `mailto:name@example.com?subject=…` */
export function mailtoHref(email: string | null | undefined, subject?: string): string | null {
  const e = (email ?? '').trim(); if (!EMAIL_RE.test(e)) return null;
  const s = (subject ?? '').trim();
  return `mailto:${e}${s ? `?subject=${encodeURIComponent(s)}` : ''}`;
}

const TITLES = /^(mr|mrs|ms|miss|dr|prof|shri|smt|sri|er|ca|cs|adv)\.?$/i;
/** "Dr. Rahul Sharma" → "Rahul" */
export function firstName(full: string | null | undefined): string {
  const parts = (full ?? '').trim().split(/\s+/).filter(Boolean);
  const first = parts.find((p) => !TITLES.test(p)) ?? parts[0] ?? '';
  return first.charAt(0).toUpperCase() + first.slice(1);
}
/** Fills {first_name} and {name} in the WhatsApp opening message. Unknown {words} are left as typed. */
export const fillTemplate = (tpl: string | null | undefined, name: string | null | undefined): string =>
  (tpl ?? '').replace(/\{first_name\}/gi, firstName(name)).replace(/\{name\}/gi, (name ?? '').trim());

/** Same person's number? Compares the last 10 digits, so "+91 98200 12345" equals "09820012345" and "9820012345". */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = digitsOf(a), y = digitsOf(b); if (x.length < 7 || y.length < 7) return false;
  const n = Math.min(10, x.length, y.length); return x.slice(-n) === y.slice(-n);
}
export const sameEmail = (a: string | null | undefined, b: string | null | undefined): boolean => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** The reason a typed number is refused, or null. Optional fields pass when empty. */
export function phoneProblem(raw: string | null | undefined): string | null {
  const t = (raw ?? '').trim(); if (!t) return null;
  if (!/^\+?[\d\s().-]{7,20}$/.test(t)) return 'Use digits, spaces, dashes or brackets, with an optional country code such as +91.';
  const n = digitsOf(t).length; if (n < 7 || n > 15) return 'A phone number has 7 to 15 digits.';
  return null;
}
export const emailProblem = (raw: string | null | undefined): string | null => { const t = (raw ?? '').trim(); return !t || EMAIL_RE.test(t) ? null : 'That email address looks wrong.'; };
