import { describe, expect, it } from 'vitest';
import { withClocks } from '../../domain/analytics';
import { mandate, pipeline } from '../../domain/fixtures';
import { routeIntent } from '../../domain/chat/intents';
import { routeQuestion } from '../../domain/chat/router';
import { asksForOffer } from '../../domain/offer';
import { STRIP, type StripPage } from './AiStrip';

const mandates = withClocks([mandate({ id: 'a', title: 'VP Sales', company_name: 'Acme', location: 'Mumbai' })], { today: '2026-12-29', inactivityDays: 5 });
const ctx = { mandates, pipeline: [pipeline({ association_id: '1', candidate_id: 'p1', mandate_id: 'a', name: 'Divya Wadhiya' })], today: '2026-12-29', stageLabel: (k: string) => k };
const focusOf = (page: StripPage) => (page === 'mandate' ? { mandateId: 'a' } : page === 'candidate' ? { candidateId: 'p1' } : {});

describe('the AI strip on each page', () => {
  it('every working page has one, with its own questions, and no chip repeats on a page', () => {
    expect(Object.keys(STRIP).sort()).toEqual(['candidate', 'dashboard', 'mandate', 'mandates', 'settings', 'slate', 'sop', 'talent']);
    for (const [page, s] of Object.entries(STRIP)) { expect(s.chips.length, page).toBeGreaterThanOrEqual(2); expect(new Set(s.chips.map((c) => c.label)).size, page).toBe(s.chips.length); for (const c of s.chips) { expect(c.q.length, c.label).toBeGreaterThan(8); expect(c.q.length, c.label).toBeLessThan(200); } }
  });
  it('a chip marked "answered at once" is understood by the app itself; one marked AI goes to the AI (so the label never lies)', () => {
    for (const [page, s] of Object.entries(STRIP) as [StripPage, (typeof STRIP)[StripPage]][]) for (const c of s.chips) {
      const intent = routeIntent(c.q, ctx, focusOf(page)); const routed = routeQuestion(c.q, ctx); const instant = !!(intent?.exact || (!intent && routed?.exact)) || asksForOffer(c.q);
      expect(instant, `${page}: “${c.label}” (${c.q})`).toBe(!c.ai);
    }
  });
  it('nothing in a chip asks for a phone number, an e-mail address or pay', () => { for (const s of Object.values(STRIP)) for (const c of s.chips) expect(c.q).not.toMatch(/phone|e-?mail|ctc|salary|password/i); });
});
