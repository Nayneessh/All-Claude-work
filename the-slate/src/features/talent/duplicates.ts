import { api } from '../../data/api';
import { digitsOf, sameEmail, samePhone } from '../../domain/contact';

export interface DuplicateHit { id: string; name: string; by: 'email address' | 'phone number' }

/**
 * Looks for someone already in the talent pool with the same e-mail address or phone number.
 * Both of each are checked (first and second), against both of theirs, ignoring spaces, dashes and country-code formatting.
 */
export async function findDuplicate(mine: { emails: string[]; phones: string[] }): Promise<DuplicateHit | null> {
  const emails = mine.emails.map((e) => e.trim()).filter(Boolean); const phones = mine.phones.map((p) => p.trim()).filter(Boolean);
  const probes = [...emails, ...phones.map((p) => digitsOf(p).slice(-10)).filter((d) => d.length >= 7)];
  for (const q of probes) {
    const r = await api.searchCandidates({ q, limit: 8 }).catch(() => null);
    for (const c of r?.rows ?? []) {
      if (emails.some((e) => sameEmail(e, c.email) || sameEmail(e, c.email2))) return { id: c.id, name: c.name, by: 'email address' };
      if (phones.some((p) => samePhone(p, c.phone) || samePhone(p, c.phone2))) return { id: c.id, name: c.name, by: 'phone number' };
    }
  }
  return null;
}

/** Two entries of the same batch that look like one person (same e-mail or same number). */
export function sameBatchPerson(a: { email: string; email2: string; phone: string; phone2: string }, b: { email: string; email2: string; phone: string; phone2: string }): boolean {
  const ea = [a.email, a.email2].filter((x) => x.trim()); const eb = [b.email, b.email2].filter((x) => x.trim());
  const pa = [a.phone, a.phone2].filter((x) => x.trim()); const pb = [b.phone, b.phone2].filter((x) => x.trim());
  return ea.some((x) => eb.some((y) => sameEmail(x, y))) || pa.some((x) => pb.some((y) => samePhone(x, y)));
}
