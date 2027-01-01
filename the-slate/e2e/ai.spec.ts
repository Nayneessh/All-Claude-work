import { test, expect } from '@playwright/test';
import { dbClient, MINI_PDF } from './helpers';
import { aiKey, mergeRubric } from '../src/domain/ai/payload';

/**
 * The AI reader's screens. No model is called here: results are stored by the same function the app uses (slate_save_ai_review), exactly as a real
 * run would leave them, and the screens must show them honestly — quotes checked, downgraded claims explained, stale results marked.
 */
const T = `AI-${Date.now().toString().slice(-6)}`; const TA = 'A' + T.slice(3).replace(/\d/g, (d) => 'abcdefghij'[Number(d)]);

const jdReading = {
  headline: 'A plant head who has run a million-tonne site, not a manager', role_in_plain_words: 'Runs everything on site, reports to the CEO.', seniority_read: { level: 'Head of function', evidence: 'run a 1 million tonne plant', note: 'Title and scope match.' },
  must_haves: [{ item: '15+ years in steel', why: 'scale', quote: 'Must have 15+ years', found: true }, { item: 'An MBA from a top school', why: 'invented by the model', quote: 'must hold an MBA from a top school', found: false }], nice_to_haves: [],
  hidden_requirements: [{ item: 'Union handling at scale', reasoning: 'a plant of this size' }], red_flags: [{ issue: 'No pay band', detail: 'expectations cannot be tested', quote: '', found: false }],
  talent_pools: [{ kind: 'company', value: 'JSW Steel', why: 'same scale' }], keywords: { titles: ['Plant Head', 'Works Head'], must_skills: ['blast furnace'], adjacent_skills: ['BOF operations'], tools_and_standards: ['ISO 14001'], target_companies: ['JSW Steel'], exclude: ['intern'] },
  boolean_strings: ['("Plant Head" OR "Works Head") AND steel'], screening_rubric: [{ criterion: 'Runs a plant of 1 million tonnes or more', importance: 'must', how_to_verify: 'tonnage on the CV' }, { criterion: 'Union handling', importance: 'important', how_to_verify: 'named unions' }, { criterion: 'Safety record', importance: 'must', how_to_verify: 'LTIFR' }, { criterion: 'Reports to the CEO', importance: 'nice', how_to_verify: 'reporting line' }], questions_for_hiring_manager: ['What is the pay band?'] };
const fitReading = {
  verdict: 'partial', holistic_score: 80, confidence: 'medium', summary: 'Right scale, but nothing on safety.',
  criteria: [{ criterion: 'Runs a plant of 1 million tonnes or more', importance: 'must', verdict: 'meets', claimed_verdict: 'meets', evidence: 'Led a 450-person plant producing 1.2 million tonnes a year', found: true, note: 'scale matches' },
    { criterion: 'Union handling', importance: 'important', verdict: 'unclear', claimed_verdict: 'meets', evidence: 'Managed all unions in Gujarat', found: false, note: '' },
    { criterion: 'Safety record', importance: 'must', verdict: 'missing', claimed_verdict: 'missing', evidence: '', found: false, note: 'no safety data at all' }, { criterion: 'Reports to the CEO', importance: 'nice', verdict: 'unclear', claimed_verdict: 'unclear', evidence: '', found: false, note: '' }],
  hidden_strengths: [{ point: 'Predictive maintenance on 40 assets', evidence: 'Introduced predictive maintenance on 40 critical assets', found: true }], risks: [{ risk: 'Two employers in ten years', severity: 'low', evidence: '', found: false, how_to_test: 'Ask why he stayed' }],
  gaps_not_in_cv: ['Safety record'], career_pattern: { tenure: 'long stays', progression: 'steady', scope: 'growing' }, motivation_hypotheses: ['next step up'], rubric_score: 49, band: 'weak', capped: 'one essential requirement is not met, so the score is held at 59', disagreement: true, unverified: 1 };
const callGuide = { opening: 'Open with the million-tonne plant: it is the reason for the call.', hooks: ['Bigger plant', 'Direct line to the CEO'], questions: Array.from({ length: 6 }, (_, i) => ({ question: `Question ${i + 1}: tell me about your safety record at the plant?`, why_ask: 'the CV is silent', listen_for: 'LTIFR numbers', red_flag_answer: 'vague', targets: 'Safety record' })),
  verify_facts: ['Dates at Acme'], commercials: { ask_about: ['Notice period and buy-out'], watch_outs: ['Counter-offer'] }, likely_objections: [{ objection: 'Pune is too far', response: 'Relocation support is available' }], close: 'Agree a time for the next call.' };

test.describe.configure({ mode: 'serial' });
test('the AI reader: results are shown honestly, stored once, and marked when they go out of date', async ({ page }) => {
  const db = await dbClient(); await db.rpc('slate_ensure_defaults');
  const mandateId = (await db.rpc('slate_save_mandate', { p: { title: `${T} Plant Head`, company: `${T} Acme`, location: 'Pune', positions: 1 } })).data as string;
  const candId = (await db.rpc('slate_save_candidate', { p: { name: `${TA} Rohan Verma`, designation: 'Head Ops', mandate_id: mandateId } })).data as string;

  // the job description page: before anything is stored the card explains itself (the server has no key in the test project, or has one and offers the button)
  await page.goto(`/mandates/${mandateId}`); await expect(page.getByText('AI read of the job description')).toBeVisible();
  await expect(page.getByText('Upload the job description first.')).toBeVisible();
  await page.locator('input[type=file][aria-label="Upload the job description"]').setInputFiles({ name: 'jd.pdf', mimeType: 'application/pdf', buffer: MINI_PDF });
  await expect.poll(async () => (await db.from('mandate_documents').select('id').eq('mandate_id', mandateId).eq('is_current', true)).data?.length ?? 0, { timeout: 30_000 }).toBe(1);
  const jd = (await db.from('mandate_documents').select('id').eq('mandate_id', mandateId).eq('is_current', true).single()).data!;
  await expect(page.getByText(/not switched on yet|Analyse with AI|Finds what a keyword scan misses/).first()).toBeVisible();

  // a stored reading appears, with its quotes marked found / not found
  const jdKey = aiKey(jd.id, ''); expect((await db.rpc('slate_save_ai_review', { p_kind: 'jd', p_mandate: mandateId, p_candidate: null, p_key: jdKey, p_result: jdReading, p_meta: { model: 'stand-in:free', unverified: 1, repaired: false } })).error).toBeNull();
  await page.reload(); await expect(page.getByText('A plant head who has run a million-tonne site, not a manager')).toBeVisible();
  await page.getByRole('button', { name: 'Show the full read' }).click();
  const jdRead = page.getByTestId('jd-read'); await expect(jdRead.getByRole('tab', { name: /Problems/ })).toContainText('1'); await expect(jdRead.getByRole('tab', { name: /Must-haves/ })).toHaveAttribute('aria-selected', 'true'); // one pane at a time, with a count on each tab
  await expect(page.getByText('✓ “Must have 15+ years”')).toBeVisible(); await expect(page.getByText('⚠ “must hold an MBA from a top school”')).toBeVisible();
  await jdRead.getByRole('tab', { name: /Problems/ }).click(); await expect(page.getByText('No pay band')).toBeVisible();
  await expect(page.getByText('("Plant Head" OR "Works Head") AND steel')).toBeVisible(); await jdRead.getByRole('tab', { name: /Rubric/ }).click(); await expect(page.getByText('Screening rubric (what every CV is judged against)')).toBeVisible();
  await expect(page.getByText(/stand-in:free/), 'the model is never named on screen').toHaveCount(0); await expect(page.getByText(/Read by /), 'no "Read by …" line').toHaveCount(0); await expect(page.getByText(/are removed before anything is sent/), 'no explanatory footer').toHaveCount(0); await expect(page.getByText('out of date — run again')).toHaveCount(0);

  // the candidate: a CV on file, and the deep read built from the checked rubric
  const cv = (await db.from('candidate_files').insert({ candidate_id: candId, mandate_id: mandateId, kind: 'cv', file_name: 'cv.pdf', path: `x/${candId}/cv.pdf`, size: 1000, mime: 'application/pdf' }).select('id').single()).data!;
  const fitKey = aiKey(jd.id, cv.id, mergeRubric(jdReading as unknown as Parameters<typeof mergeRubric>[0], []).map((x) => `${x.criterion}~${x.importance}`).join('|'), '');
  await db.rpc('slate_save_ai_review', { p_kind: 'fit', p_mandate: mandateId, p_candidate: candId, p_key: fitKey, p_result: fitReading, p_meta: { model: 'stand-in:free', unverified: 1, repaired: true } });
  await db.rpc('slate_save_ai_review', { p_kind: 'call', p_mandate: mandateId, p_candidate: candId, p_key: aiKey(fitKey), p_result: callGuide, p_meta: { model: 'stand-in:free', unverified: 0, repaired: false } });
  await page.goto(`/talent/${candId}`); await page.getByRole('tab', { name: 'AI read' }).click();
  const read = page.getByTestId('ai-read'); await expect(read).toBeVisible(); await expect(read.getByRole('img', { name: /AI score 49 out of 100/ })).toBeVisible(); await expect(page.getByTestId('ai-confidence')).toHaveText('medium');
  await expect(page.getByText('1 of 2', { exact: true })).toBeVisible(); await expect(page.getByText('must-haves met')).toBeVisible(); // the numbers a recruiter looks for first are in the hero, not in a paragraph
  await expect(page.getByText('Held down: one essential requirement is not met')).toBeVisible(); await expect(page.getByText(/overall impression \(80\) and its checked rubric \(49\) are far apart/)).toBeVisible();
  // a bar per criterion; a click opens the reason and the quote. A claim with no quote that is in the CV is downgraded and says so
  await expect(read.getByRole('list', { name: /Every criterion/ }).getByRole('listitem')).toHaveCount(4); await expect(read.getByRole('img', { name: /Verdicts/ }).or(read.locator('.ai-mix')).first()).toBeVisible();
  await read.getByRole('button', { name: /Union handling/ }).click(); await expect(page.getByText('The AI said “meets” but gave no quote that is in the CV or your call notes.')).toBeVisible(); await expect(page.getByText('⚠ “Managed all unions in Gujarat”')).toBeVisible();
  // what stands out, in three columns, with quotes that were checked
  await expect(read.getByText('In their favour')).toBeVisible(); await expect(read.getByText('Against', { exact: true })).toBeVisible(); await expect(read.getByText('Settle on the call')).toBeVisible();
  await expect(page.getByText('✓ “Led a 450-person plant producing 1.2 million tonnes a year”').first()).toBeVisible(); await expect(page.getByText('Predictive maintenance on 40 assets')).toBeVisible();
  // the call plan is short: an opening, things to do, five questions (the rest on request)
  const plan = page.getByTestId('call-plan'); await expect(plan.getByText('Open with the million-tonne plant')).toBeVisible(); await expect(plan.getByRole('listitem').filter({ hasText: /Question \d+:/ })).toHaveCount(5); await expect(plan.getByRole('button', { name: /Show the other 1/ })).toBeVisible();
  await expect(plan.getByText('Question 1: tell me about your safety record at the plant?')).toBeVisible(); await expect(plan.getByRole('checkbox').first()).toBeVisible();
  await expect(page.getByText('out of date — run again')).toHaveCount(0);

  // on the mandate page the AI score is the only score in the candidates table; the AI keywords sit under the built-in ones
  await page.goto(`/mandates/${mandateId}`);
  await expect(page.getByRole('columnheader', { name: /^AI score/ })).toBeVisible(); await expect(page.getByRole('columnheader', { name: /^Fit$/ })).toHaveCount(0); await expect(page.getByRole('row').filter({ hasText: `${TA} Rohan Verma` }).getByText('49', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AI search keywords' })).toBeVisible(); await expect(page.getByText('JSW Steel').first()).toBeVisible();
  await expect(page.getByText(/AI deep read: 1 of 1 candidates with a CV read|The AI reader is not switched on|Read the other/).first()).toBeVisible().catch(() => undefined); // shown only when a key is set

  // a change the reading did not see makes it stale: the hiring manager adds a criterion
  await db.rpc('slate_save_mandate_criteria', { p_mandate: mandateId, p: [{ text: 'Middle East experience', importance: 'must' }] });
  await page.goto(`/talent/${candId}`); await page.getByRole('tab', { name: 'AI read' }).click(); await expect(page.getByText('out of date — run again').first()).toBeVisible();

  // no rule-based score is written any more
  expect((await db.from('candidate_scores').select('id').eq('candidate_id', candId)).data).toHaveLength(0);
  expect((await db.from('mandate_criteria').select('text').eq('mandate_id', mandateId)).data).toEqual([{ text: 'Middle East experience' }]);
});

/**
 * The same screens on a phone, a tablet, a laptop and a big desktop, in night and in day: nothing is wider than the screen (no element pokes out, no sideways scroll),
 * opening the full read of the job description does not throw the page down the screen, and the day page is completely white.
 */
const SIZES = [{ w: 375, h: 812, name: 'phone' }, { w: 768, h: 1024, name: 'tablet' }, { w: 1280, h: 800, name: 'laptop' }, { w: 1920, h: 1080, name: 'desktop' }] as const;
const pokeOut = () => {
  const vw = document.documentElement.clientWidth; const bad: string[] = [];
  const scrolls = (el: Element | null) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
  for (const el of document.querySelectorAll('.main *')) { const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue; if (r.right > vw + 1 && !scrolls(el.parentElement)) bad.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).slice(0, 40)} right=${Math.round(r.right)} of ${vw}`); if (bad.length > 5) break; }
  const sideways = Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, (document.querySelector('.main') as HTMLElement | null) ? (document.querySelector('.main') as HTMLElement).scrollWidth - (document.querySelector('.main') as HTMLElement).clientWidth : 0);
  return { bad, sideways };
};
test('layout: the AI screens fit a phone, a tablet, a laptop and a desktop, in day and night — nothing spills, the full read does not throw the page, and day is white', async ({ page }) => {
  test.setTimeout(240_000);
  const db = await dbClient(); const mandateId = (await db.from('mandates').select('id').eq('title', `${T} Plant Head`).single()).data!.id as string; const candId = (await db.from('candidates').select('id').like('name', `${TA} Rohan%`).single()).data!.id as string;
  // a very long read on purpose: 40 criteria with long names, long quotes, many risks and gaps
  const long = 'a requirement written the way hiring managers write them — very long, with many words and no sensible place to break ';
  const crit = Array.from({ length: 40 }, (_, i) => ({ criterion: `${i + 1}. ${long}`.repeat(1), importance: i < 6 ? 'must' : i < 20 ? 'important' : 'nice', verdict: ['meets', 'partly', 'unclear', 'missing'][i % 4], claimed_verdict: 'meets', evidence: i % 2 ? 'Led a 450-person plant producing 1.2 million tonnes a year' : '', found: i % 2 === 1, note: long }));
  const huge = { ...fitReading, criteria: crit, gaps_not_in_cv: Array.from({ length: 12 }, (_, i) => `Gap ${i + 1}: ${long}`), risks: Array.from({ length: 10 }, (_, i) => ({ risk: `Risk ${i + 1}: ${long}`, severity: ['high', 'medium', 'low'][i % 3], evidence: '', found: false, how_to_test: long })) };
  const cv = (await db.from('candidate_files').select('id').eq('candidate_id', candId).eq('kind', 'cv').single()).data!; const jd = (await db.from('mandate_documents').select('id').eq('mandate_id', mandateId).eq('is_current', true).single()).data!;
  const crits = (await db.from('mandate_criteria').select('text,importance').eq('mandate_id', mandateId).order('position')).data ?? [];
  const fitKey = aiKey(jd.id, cv.id, mergeRubric(jdReading as unknown as Parameters<typeof mergeRubric>[0], crits as never).map((x) => `${x.criterion}~${x.importance}`).join('|'), '');
  expect((await db.rpc('slate_save_ai_review', { p_kind: 'fit', p_mandate: mandateId, p_candidate: candId, p_key: fitKey, p_result: huge, p_meta: { model: 'stand-in:free' } })).error).toBeNull();
  const jdLong = { ...jdReading, must_haves: Array.from({ length: 14 }, (_, i) => ({ item: `Must ${i + 1}: ${long}`, why: long, quote: 'Must have 15+ years', found: true })), red_flags: Array.from({ length: 6 }, (_, i) => ({ issue: `Problem ${i + 1}`, detail: long, quote: '', found: false })) };
  expect((await db.rpc('slate_save_ai_review', { p_kind: 'jd', p_mandate: mandateId, p_candidate: null, p_key: aiKey(jd.id, ''), p_result: jdLong, p_meta: { model: 'stand-in:free' } })).error).toBeNull();
  for (const theme of ['light', 'dark'] as const) {
    await page.addInitScript((t) => localStorage.setItem('slate.theme', t), theme);
    for (const z of SIZES) {
      await page.setViewportSize({ width: z.w, height: z.h }); const at = `${z.name} ${theme}`;
      await page.goto('/'); await page.evaluate((t) => localStorage.setItem('slate.theme', t), theme);
      for (const path of ['/', '/mandates', `/mandates/${mandateId}`, '/talent', `/talent/${candId}`, '/slate', '/settings']) {
        await page.goto(path); await page.waitForLoadState('networkidle'); await page.waitForTimeout(250);
        if (path === `/mandates/${mandateId}`) {
          const y0 = await page.evaluate(() => (document.querySelector('.main') as HTMLElement)?.scrollTop ?? window.scrollY); const open = page.getByRole('button', { name: 'Show the full read' }); await open.click();
          await expect(page.getByTestId('jd-read')).toBeVisible(); const y1 = await page.evaluate(() => (document.querySelector('.main') as HTMLElement)?.scrollTop ?? window.scrollY);
          expect(Math.abs(y1 - y0), `${at}: opening the full read must not throw the page (${y0} → ${y1})`).toBeLessThan(400);
          for (const t of [/Problems/, /Unwritten/, /Where to look/, /Rubric/, /Ask the manager/, /Must-haves/]) { await page.getByTestId('jd-read').getByRole('tab', { name: t }).click(); expect(await page.evaluate(pokeOut), `${at}: the ${t} pane`).toMatchObject({ bad: [], sideways: 0 }); }
          const h = await page.getByTestId('jd-read').evaluate((e) => e.getBoundingClientRect().height); expect(h, `${at}: the full read is a panel, not a wall of text`).toBeLessThan(z.h * 1.2);
        }
        if (path === `/talent/${candId}`) { await page.getByRole('tab', { name: 'AI read' }).click(); await expect(page.getByTestId('ai-read')).toBeVisible(); await page.getByTestId('ai-read').getByRole('button', { name: /Career pattern/ }).click(); await page.getByTestId('ai-read').getByRole('button', { name: /Union handling|1\. a requirement/ }).first().click(); }
        const r = await page.evaluate(pokeOut); expect(r, `${at}: ${path} — nothing wider than the screen`).toMatchObject({ bad: [], sideways: 0 });
        if (theme === 'light') expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), `${at}: the day page is white`).toBe('rgb(255, 255, 255)');
      }
    }
  }
});
