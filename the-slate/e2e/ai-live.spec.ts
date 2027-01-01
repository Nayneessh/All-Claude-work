import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dbClient } from './helpers';

/**
 * The AI reader through the REAL screens and the REAL free models (invented documents only). It uses part of the free daily allowance
 * (about 6 requests), takes several minutes and depends on the free pools being up, so it never runs in the normal suite:
 *   E2E_LIVE_AI=1 npx playwright test --project=ai-live
 */
test.skip(!process.env.E2E_LIVE_AI, 'uses real AI requests: run with E2E_LIVE_AI=1');
const T = `LIVE-${Date.now().toString().slice(-6)}`; const TA = 'L' + T.slice(5).replace(/\d/g, (d) => 'abcdefghij'[Number(d)]);
const FIT = (n: string) => ({ name: n, mimeType: n.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync(`src/domain/scoring/files/${n}`) });

test('live AI: read the job description, deep-read a CV and prepare the call — with the real buttons', async ({ page }) => {
  test.setTimeout(600_000);
  const db = await dbClient(); await db.rpc('slate_ensure_defaults');
  const mid = (await db.rpc('slate_save_mandate', { p: { title: `${T} Chief Financial Officer`, company: `${T} Corp`, location: 'Mumbai', exp_min: 15 } })).data as string; expect(mid).toBeTruthy();
  const cid = (await db.rpc('slate_save_candidate', { p: { name: `${TA} Strong Candidate`, designation: 'Director Finance', current_company: 'Foo Industries', mandate_id: mid } })).data as string; expect(cid).toBeTruthy();

  // 1. the job description and the AI's read of it
  await page.goto(`/mandates/${mid}`); await expect(page.getByText('AI read of the job description')).toBeVisible();
  await page.locator('input[type=file][aria-label="Upload the job description"]').setInputFiles(FIT('jd-cfo.pdf'));
  await expect(page.getByText('JD uploaded', { exact: true })).toBeVisible({ timeout: 60_000 });
  const analyse = page.getByRole('button', { name: 'Analyse with AI' }); await expect(analyse, 'the AI reader is switched on').toBeVisible({ timeout: 30_000 });
  await analyse.click(); await expect(page.getByText('AI read of the job description saved')).toBeVisible({ timeout: 240_000 });
  await expect(page.getByRole('button', { name: 'Show the full read' })).toBeVisible(); await page.getByRole('button', { name: 'Show the full read' }).click();
  await expect(page.getByTestId('jd-read').getByRole('tab', { name: /Must-haves/ })).toBeVisible(); await page.getByTestId('jd-read').getByRole('tab', { name: /Rubric/ }).click(); await expect(page.getByText('Screening rubric (what every CV is judged against)')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AI search keywords' })).toBeVisible(); await expect(page.getByText('Titles to search')).toBeVisible();
  const stored = (await db.from('ai_reviews').select('kind,result,meta').eq('mandate_id', mid).eq('kind', 'jd').single()).data!; const r = stored.result as { screening_rubric: unknown[]; keywords: { titles: string[] } };
  expect(r.screening_rubric.length).toBeGreaterThanOrEqual(4); expect(r.keywords.titles.length).toBeGreaterThan(0); console.log('JD read by', (stored.meta as { model: string }).model, 'rubric', r.screening_rubric.length, 'titles', r.keywords.titles.slice(0, 4).join(' | '));

  // 2. a CV, deep-read against it
  await page.goto(`/talent/${cid}`); await page.getByRole('tab', { name: /Documents/ }).click();
  await page.locator('input[type=file]').first().setInputFiles(FIT('cv-cfo-strong.pdf')); await expect(page.getByText('cv-cfo-strong.pdf')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('tab', { name: 'AI read' }).click();
  const deep = page.getByRole('button', { name: /Read this CV with AI|Run again/ }).last(); await expect(deep).toBeVisible({ timeout: 30_000 }); await deep.click();
  await expect(page.getByText('AI read saved')).toBeVisible({ timeout: 300_000 }); await expect(page.getByTestId('ai-read').getByRole('img', { name: /AI score \d+ out of 100/ })).toBeVisible(); await expect(page.getByText('Criterion by criterion')).toBeVisible();
  const fit = (await db.from('ai_reviews').select('result,meta').eq('candidate_id', cid).eq('kind', 'fit').single()).data!; const f = fit.result as { rubric_score: number; band: string; criteria: unknown[]; unverified: number };
  expect(f.criteria.length).toBeGreaterThanOrEqual(4); console.log('CV read by', (fit.meta as { model: string }).model, 'score', f.rubric_score, f.band, 'unverified', f.unverified);

  // 3. the call guide
  await page.getByRole('button', { name: /Prepare the call|Prepare again/ }).click(); await expect(page.getByText('Call guide saved')).toBeVisible({ timeout: 240_000 });
  await expect(page.getByText('Ask, in this order')).toBeVisible(); const call = (await db.from('ai_reviews').select('result').eq('candidate_id', cid).eq('kind', 'call').single()).data!.result as { questions: unknown[] }; expect(call.questions.length).toBeGreaterThanOrEqual(5);

  // 4. on the mandate page the AI score is the only score
  await page.goto(`/mandates/${mid}`); await expect(page.getByRole('columnheader', { name: /^AI score/ })).toBeVisible({ timeout: 30_000 });
});
