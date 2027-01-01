import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dbClient, MINI_PDF, openMenu } from './helpers';
import { seedDashboard } from './seed';
import { contrastViolations, summarize } from '../scripts/audit/contrast.mjs';

test.describe.configure({ mode: 'serial' });
/** Every data-bearing thing on the dashboard must explain itself on HOVER alone (no click). */
async function hoverShowsData(page: import('@playwright/test').Page, selector: string, label = selector) {
  const loc = page.locator(selector); const n = await loc.count(); expect(n, `${label}: nothing to hover`).toBeGreaterThan(0);
  for (const i of [...new Set([0, Math.floor(n / 2), n - 1])]) {
    await page.mouse.move(0, 0); const el = loc.nth(i); await el.scrollIntoViewIfNeeded(); await el.hover({ timeout: 10_000 });
    const tip = page.locator('.viz-tip'); await expect(tip, `${label}[${i}] shows a tooltip on hover`).toBeVisible(); expect((await tip.innerText()).trim().length, `${label}[${i}] tooltip has content`).toBeGreaterThan(2);
  }
  await page.mouse.move(0, 0); await expect(page.locator('.viz-tip'), `${label}: tooltip hides when the pointer leaves`).toHaveCount(0);
}
/** Donut slices are rings, so aim at a point that is really inside each slice, then hover it. */
async function hoverArcs(page: import('@playwright/test').Page) {
  const arcs = page.locator('.dn-arc'); const n = await arcs.count(); expect(n).toBeGreaterThan(0); let shown = 0;
  for (let i = 0; i < n; i++) {
    const pt = await arcs.nth(i).evaluate((p: SVGPathElement) => {
      const svg = p.ownerSVGElement!; svg.scrollIntoView({ block: 'center' }); const len = p.getTotalLength(); const m = svg.getScreenCTM()!;
      for (let f = 0.01; f < 0.6; f += 0.01) { const a = p.getPointAtLength(len * f); const ang = Math.atan2(a.y - 100, a.x - 100); const q = svg.createSVGPoint(); q.x = 100 + 78 * Math.cos(ang); q.y = 100 + 78 * Math.sin(ang);
        if (p.isPointInFill(q)) { const s = q.matrixTransform(m); return { x: s.x, y: s.y }; } }
      return null; });
    if (!pt) continue; await page.mouse.move(0, 0); await page.mouse.move(pt.x, pt.y); await expect(page.locator('.viz-tip'), `donut slice ${i}`).toBeVisible(); shown++;
  }
  expect(shown, 'at least one donut slice is hoverable').toBeGreaterThan(0); await page.mouse.move(0, 0);
}

/** A screen point really inside donut slice `i` (slices are rings, so the centre is not on them). */
async function pointInArc(page: import('@playwright/test').Page, i: number) {
  return page.locator('.dn-arc').nth(i).evaluate((p: SVGPathElement) => {
    const svg = p.ownerSVGElement!; svg.scrollIntoView({ block: 'center' }); const len = p.getTotalLength(); const m = svg.getScreenCTM()!;
    for (let f = 0.01; f < 0.6; f += 0.01) { const a = p.getPointAtLength(len * f); const ang = Math.atan2(a.y - 100, a.x - 100); const q = svg.createSVGPoint(); q.x = 100 + 78 * Math.cos(ang); q.y = 100 + 78 * Math.sin(ang);
      if (p.isPointInFill(q)) { const r = q.matrixTransform(m); return { x: r.x, y: r.y }; } }
    return null; });
}
const quickAddTask = async (page: import('@playwright/test').Page, text: string, title: string) => {
  await page.getByLabel('Add a task').fill(text); await page.getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.getByText(/^Added/).first()).toBeVisible();
  await expect(page.locator('.task').filter({ hasText: title }).first()).toBeVisible();
};

const today = new Date().toISOString().slice(0, 10);
const T = `E2E-${Date.now().toString().slice(-6)}`; // unique marker so reruns never collide
const TA = 'E' + T.slice(4).replace(/\d/g, (d) => 'abcdefghij'[Number(d)]); // letters-only variant for person names

test('shell: six menu items, logo placeholder, dashboard opens', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('YOUR LOGO HERE')).toBeVisible();
  await page.getByRole('button', { name: 'Open menu' }).click();
  for (const n of ['Dashboard', 'Mandates', 'Talent Pool', 'The Slate', 'SOP', 'Settings']) await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: n })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/dashboard-empty.png', fullPage: true });
});

test('mandate: create with every field, consultant, JD; appears as a card with clock + band', async ({ page }) => {
  await openMenu(page, 'Mandates'); await page.getByRole('button', { name: 'New mandate' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Mandate title').fill(`${T} Chief Financial Officer`);
  await page.getByLabel('Company / entity').fill(`${T} Corp`);
  // the form no longer asks for a hiring manager level (the level is in the title); it asks for the experience wanted instead
  await expect(page.getByLabel('Hiring manager level')).toHaveCount(0);
  await page.getByLabel('Experience from (years)').fill('10'); await page.getByLabel('Experience to (years)').fill('5'); await page.getByRole('button', { name: 'Confirm & create mandate' }).click(); await expect(page.getByText('The upper end cannot be below the lower end.')).toBeVisible();
  await page.getByLabel('Experience from (years)').fill('5'); await page.getByLabel('Experience to (years)').fill('10');
  await page.getByLabel('Number of positions').fill('2');
  await page.getByLabel('Work location').fill('Mumbai');
  await page.getByLabel('Work mode').selectOption('Hybrid');
  await page.getByLabel('Reporting to').fill('CEO');
  await page.getByLabel('Span of control').fill('12');
  await page.getByLabel('Budget').fill('2 crore');
  await page.getByLabel('Urgency').selectOption('Critical');
  await page.getByLabel('Mandate received date').fill(today);
  await page.getByLabel('Work start date').fill(today);
  await page.getByLabel('Target close date').fill(new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10));
  await expect(page.getByPlaceholder('Consultant or agency name')).toHaveCount(0); // conditional field hidden until ticked
  await page.getByLabel('Assigned to an external consultant / agency').check();
  await page.getByPlaceholder('Consultant or agency name').fill(`${T} Search Partners`); await page.keyboard.press('Enter');
  await page.getByRole('checkbox', { name: /Confidential mandate|Open for advertisement/ }).check();
  await page.getByLabel(/Job description/).setInputFiles({ name: 'jd-v1.pdf', mimeType: 'application/pdf', buffer: MINI_PDF });
  await page.getByRole('button', { name: 'Confirm & create mandate' }).click();
  await expect(page).toHaveURL(/\/mandates\/[0-9a-f-]{36}/);
  await expect(page.getByText('jd-v1.pdf')).toBeVisible();
  await expect(page.getByText('30-day clock').first()).toBeVisible();
  await expect(page.getByText(`${T} Search Partners`).first()).toBeVisible();
  const db = await dbClient();
  const { data } = await db.from('v_mandate_overview').select('*').like('title', `${T}%`).single();
  expect(data).toMatchObject({ positions: 2, urgency: 'Critical', location: 'Mumbai', work_mode: 'Hybrid', reporting_to: 'CEO', span: '12', budget: '2 crore', confidential: true, started_on: today, exp_min: 5, exp_max: 10, level: null });
  await expect(page.getByText('5–10 years').first()).toBeVisible(); // shown on the mandate page
  // editing it again keeps the range (and sends no hiring level)
  await page.getByRole('button', { name: 'Edit', exact: true }).click(); await expect(page.getByLabel('Experience from (years)')).toHaveValue('5'); await expect(page.getByLabel('Experience to (years)')).toHaveValue('10'); await expect(page.getByLabel('Hiring manager level')).toHaveCount(0);
  await page.getByLabel('Experience to (years)').fill('12'); await page.getByRole('button', { name: 'Save changes' }).click(); await expect(page.getByText('Mandate updated')).toBeVisible();
  await expect.poll(async () => (await db.from('v_mandate_overview').select('exp_min,exp_max').like('title', `${T}%`).single()).data).toEqual({ exp_min: 5, exp_max: 12 });
  expect(data!.consultants).toEqual([`${T} Search Partners`]); expect(data!.jd_file_name).toBe('jd-v1.pdf'); expect(data!.last_activity_at).toBeTruthy();
});

test('mandate: the priority changes with one click — Low, Medium, High, Critical — and nothing but the priority changes', async ({ page }) => {
  const db = await dbClient(); const row = async () => (await db.from('v_mandate_overview').select('id,urgency,status,positions,location,started_on,target_close,last_activity_at,candidate_total').like('title', `${T}%`).single()).data!;
  const before = await row(); expect(before.urgency).toBe('Critical');
  await openMenu(page, 'Mandates'); await page.getByRole('button', { name: new RegExp(`${T} Chief Financial Officer`) }).first().click();
  const group = page.getByRole('radiogroup', { name: 'Priority' }); await expect(group).toBeVisible();
  await expect(group.getByRole('radio')).toHaveCount(4); await expect(group.getByRole('radio', { name: 'Critical' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Change status' })).toBeVisible(); // the status button is untouched
  for (const level of ['Low', 'Medium', 'High', 'Critical'] as const) {
    await group.getByRole('radio', { name: level }).click();
    await expect(group.getByRole('radio', { name: level })).toHaveAttribute('aria-checked', 'true'); await expect(page.getByText(`Priority set to ${level}`).first()).toBeVisible();
    await expect.poll(async () => (await row()).urgency).toBe(level);
    if (level === 'Low') { const low = await row(); expect({ ...low, urgency: before.urgency }, 'only the priority changed — not the status, dates, positions or the idle clock').toEqual(before); }
  }
  await page.reload(); await expect(page.getByRole('radiogroup', { name: 'Priority' }).getByRole('radio', { name: 'Critical' })).toHaveAttribute('aria-checked', 'true'); // it is stored, not just shown
  // the list, the filter and the edit form agree with it
  await group.getByRole('radio', { name: 'High' }).click(); await expect(page.getByText('Priority set to High').first()).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click(); await expect(page.getByLabel('Urgency')).toHaveValue('High'); await page.keyboard.press('Escape');
  await openMenu(page, 'Mandates'); await expect(page.getByRole('button', { name: new RegExp(`${T} Chief Financial Officer`) }).first()).toContainText('High');
  await page.screenshot({ path: 'test-results/shots/mandate-priority.png', fullPage: false });
  // put it back — the next tests rely on this mandate being Critical (its card band)
  await page.getByRole('button', { name: new RegExp(`${T} Chief Financial Officer`) }).first().click(); await page.getByRole('radiogroup', { name: 'Priority' }).getByRole('radio', { name: 'Critical' }).click();
  await expect.poll(async () => (await row()).urgency).toBe('Critical');
});

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
test('chat box: a small button sits bottom right on every page; plain questions are answered from the live data, with no AI', async ({ page }) => {
  const db = await dbClient(); const title = `${T} Chief Financial Officer`;
  await page.route('**/functions/v1/slate-ai', (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 200, headers: CORS }) : route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ ai: false, provider: null }) })); // no AI key: quick answers only
  const m = (await db.from('v_mandate_overview').select('id').like('title', `${T}%`).single()).data!; const vp = page.viewportSize()!;
  const fab = page.getByRole('button', { name: /Open chat/ });
  for (const path of ['/', '/mandates', `/mandates/${m.id}`, '/talent', '/slate', '/sop', '/settings']) {
    await page.goto(path); await expect(fab, `the chat button is on ${path}`).toBeVisible(); const b = (await fab.boundingBox())!;
    expect(vp.width - (b.x + b.width), `${path}: right edge`).toBeLessThanOrEqual(24); expect(vp.height - (b.y + b.height), `${path}: bottom edge`).toBeLessThanOrEqual(24); expect(b.width, 'a small button').toBeLessThan(140);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} has no sideways scroll`).toBeLessThanOrEqual(1);
  }
  await page.goto('/'); await fab.click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' }); await expect(box).toBeVisible(); await expect(box.getByLabel('Ask a question')).toBeFocused();
  await expect(box.getByText(/The AI is not switched on yet/)).toBeVisible(); await expect(box.getByText('Quick answers · from your live data')).toBeVisible();
  // the example from the brief: a list of the open mandates
  const open = (await db.from('v_mandate_overview').select('id,title').in('status', ['active', 'on_hold'])).data!;
  await box.getByLabel('Ask a question').fill('list of total open mandates'); await box.getByLabel('Ask a question').press('Enter');
  const card = box.locator('.chat-card').first(); await expect(box.locator('.chat-text').filter({ hasText: new RegExp(`^${open.length} open mandate`) })).toHaveCount(1); await expect(card.locator('.chat-row')).toHaveCount(Math.min(open.length, 25));
  await expect(card.locator('.chat-row').filter({ hasText: title })).toHaveCount(1); await expect(box.getByText('Quick answer from your live data').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/chat-open-mandates.png', fullPage: false });
  // a row opens the mandate
  await card.locator('.chat-row').filter({ hasText: title }).click(); await expect(page).toHaveURL(new RegExp(`/mandates/${m.id}`)); await expect(page.getByRole('radiogroup', { name: 'Priority' })).toBeVisible(); await expect(box, 'the chat stays open while you move between pages').toBeVisible();
  // "check the status": one mandate's status card
  await box.getByLabel('Ask a question').fill(`what is the status of ${title}`); await box.getByLabel('Ask a question').press('Enter');
  const facts = box.locator('.chat-facts').last(); await expect(facts.locator('div').filter({ hasText: /^Status/ })).toContainText(/Active|On hold/); await expect(facts.locator('div').filter({ hasText: /^Priority/ })).toContainText('Critical'); await expect(facts.locator('div').filter({ hasText: /^Company/ })).toContainText(`${T} Corp`);
  // something it cannot read says what it can do — it never makes up an answer; Escape closes it and gives the focus back
  await box.getByLabel('Ask a question').fill('write me a poem'); await box.getByLabel('Ask a question').press('Enter'); await expect(box.getByText(/I can look things up and prepare changes for you to confirm/)).toBeVisible();
  await box.getByLabel('Ask a question').press('Escape'); await expect(box).toHaveCount(0); await expect(fab).toBeFocused();
  // nothing was written: the mandate is exactly as before
  expect((await db.from('v_mandate_overview').select('urgency,status').eq('id', m.id).single()).data).toMatchObject({ urgency: 'Critical' });
});

test('chat box: with the AI switched on it asks first, sends no contact details, plans look-ups that run on your screen and follows up; without it, it still answers', async ({ page }) => {
  const db = await dbClient(); const title = `${T} Chief Financial Officer`; const calls: { payload: { question: string; history: { role: string; content: string }[]; stages: string[]; categories: string[]; focus: string; today: string } }[] = []; let mode: 'ok' | 'down' = 'ok';
  await page.route('**/functions/v1/slate-ai', async (route) => {
    const req = route.request(); const m = req.method(); const json = (o: unknown, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(o) });
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS }); if (m === 'GET') return json({ ai: true, provider: 'openrouter' });
    const body = req.postDataJSON(); calls.push(body); if (mode === 'down') return json({ error: 'no_key', message: 'The AI reader is not switched on yet. The built-in screening still works.' }, 503);
    const q = String(body.payload.question); const meta = { provider: 'openrouter', model: 'mock', unverified: 0, repaired: false };
    const plan = /needs me most/.test(q) ? { reply: 'Your critical mandate is listed below.', tools: [{ name: 'list_mandates', args: { view: 'critical' } }] } : /counter-offer/.test(q) ? { reply: '- Ask early whether a counter-offer is likely.\n- Close fast after the offer.', tools: [] } : { reply: 'Only the Mumbai ones: see below.', tools: [{ name: 'list_mandates', args: { view: 'critical', location: 'Mumbai' } }] };
    return json({ task: 'chat', result: plan, meta });
  });
  await page.goto('/'); await page.getByRole('button', { name: /Open chat/ }).click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' });
  // the first time: an explicit choice, and what is sent is spelled out
  const notice = box.getByRole('group', { name: 'Use the AI?' }); await expect(notice).toBeVisible(); await expect(notice).toContainText(/Never phone numbers, e-mail addresses, CVs or notes/);
  await notice.getByRole('button', { name: 'Use the AI' }).click(); await expect(notice).toHaveCount(0); await expect(box.getByRole('button', { name: /AI on/ })).toBeVisible();
  // a plain list never needs the AI
  await box.getByLabel('Ask a question').fill('open mandates'); await box.getByLabel('Ask a question').press('Enter'); await expect(box.locator('.chat-card').first()).toBeVisible(); expect(calls, 'a plain question is answered without the AI').toHaveLength(0);
  // a free-form question goes to the AI as ONE request; it plans a look-up, the app runs it on the screen; the table is the real data
  await box.getByLabel('Ask a question').fill('which of my mandates needs me most this week?'); await box.getByLabel('Ask a question').press('Enter');
  await expect(box.getByText('Your critical mandate is listed below.')).toBeVisible(); await expect(box.getByText('AI-planned · figures come from your live data')).toBeVisible();
  const critical = box.locator('.chat-card').last(); await expect(critical.locator('.chat-row').filter({ hasText: title })).toHaveCount(1);
  expect(calls, 'a ranking question is answered in two steps: plan the look-up, then read what it found').toHaveLength(2); expect(calls[0].payload.question).toBe('which of my mandates needs me most this week?'); expect(calls[0].payload.today).toMatch(/^\d{4}-\d\d-\d\d$/); expect(JSON.stringify(calls[0].payload.history), 'the plain list answered just before is part of the conversation').toContain('open mandates');
  expect(JSON.stringify(calls), 'no phone number, e-mail address, CV text, note or click target goes to the AI').not.toMatch(/phone|e-?mail|@example|\bnotes?\b|href|\/mandates\//i);
  // a follow-up: the AI is told what was shown, so "the ones" means something
  await box.getByLabel('Ask a question').fill('only the ones in Mumbai please'); await box.getByLabel('Ask a question').press('Enter');
  await expect(box.getByText('Only the Mumbai ones: see below.')).toBeVisible(); expect(calls).toHaveLength(3);
  expect(JSON.stringify(calls[2].payload.history), 'the earlier answer, with what it showed, is part of the conversation').toContain('[Shown to the user]'); expect(JSON.stringify(calls[2].payload.history)).toContain(title);
  // recruiting advice is answered in words, with no look-up
  await box.getByLabel('Ask a question').fill('how do I handle a counter-offer?'); await box.getByLabel('Ask a question').press('Enter'); await expect(box.getByText(/Close fast after the offer/)).toBeVisible(); expect(calls).toHaveLength(4);
  // readable, night and day
  await page.waitForTimeout(500); expect(summarize(await contrastViolations(page, { min: 4.5 })), 'the chat panel is readable at night').toEqual([]);
  await page.getByRole('button', { name: 'Switch to day mode' }).click(); await page.waitForTimeout(500); expect(summarize(await contrastViolations(page, { min: 4.5 })), 'and by day').toEqual([]);
  await page.screenshot({ path: 'test-results/shots/chat-ai-day.png', fullPage: false }); await page.getByRole('button', { name: 'Switch to night mode' }).click();
  // the AI cannot answer (no key, or down): a question that can be read is still answered, and the note says so; one that cannot says what it can do
  mode = 'down';
  await box.getByLabel('Ask a question').fill('which mandates are idle for more than 5 days'); await box.getByLabel('Ask a question').press('Enter');
  await expect(box.getByText(/The AI reader is not switched on yet\. The built-in screening still works\. Here is the quick answer\./)).toBeVisible();
  await box.getByLabel('Ask a question').fill('compare the pipeline health across my plants'); await box.getByLabel('Ask a question').press('Enter'); await expect(box.getByText(/I can look things up and prepare changes for you to confirm/).last()).toBeVisible();
  // AI off: the same free-form question is not sent anywhere
  mode = 'ok'; const before = calls.length; await box.getByRole('button', { name: /AI on/ }).click(); await expect(box.getByRole('button', { name: /AI off/ })).toBeVisible();
  await box.getByLabel('Ask a question').fill('which of my mandates needs me most this week?'); await box.getByLabel('Ask a question').press('Enter'); await expect(box.getByText('Quick answer from your live data').last()).toBeVisible(); expect(calls.length, 'with the AI off nothing is sent').toBe(before);
  // the choice is remembered on this device
  await page.reload(); await page.getByRole('button', { name: /Open chat/ }).click(); await expect(box.getByRole('button', { name: /AI off/ })).toBeVisible(); await expect(box.getByRole('group', { name: 'Use the AI?' })).toHaveCount(0);
  expect((await db.from('v_mandate_overview').select('urgency').like('title', `${T}%`).single()).data!.urgency, 'the chat changed nothing').toBe('Critical');
});

test('chat box: tasks typed as "Task - Time - Effort - Category" are previewed, saved only on Confirm, and show in the calendar; nothing else is changed', async ({ page }) => {
  const db = await dbClient(); const stamp = `${T} chat task`; const mine = async () => (await db.from('slate_tasks').select('title,due_time,difficulty,category,est_minutes,start_date').like('title', `${stamp}%`).order('title')).data!;
  await page.route('**/functions/v1/slate-ai', (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 200, headers: CORS }) : route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ ai: false, provider: null }) }));
  try {
    await page.goto('/'); await page.getByRole('button', { name: /Open chat/ }).click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' }); const input = box.getByLabel('Ask a question');
    await input.fill(`${stamp} A - 4pm - easy - Calls\n${stamp} B - tomorrow 11am - focus - Sourcing`); await input.press('Enter');
    const card = box.getByTestId('chat-action'); await expect(card).toContainText('Add 2 tasks to The Slate'); await expect(card).toContainText(`${stamp} A`); await expect(card).toContainText('Easy'); await expect(card).toContainText('Focus');
    expect(await mine(), 'a preview saves nothing').toHaveLength(0);
    await card.getByRole('button', { name: 'Cancel' }).click(); await expect(card).toContainText('Cancelled'); expect(await mine(), 'cancel saves nothing').toHaveLength(0);
    await input.fill(`add tasks:\n${stamp} A - 4pm - easy - Calls\n${stamp} B - tomorrow 11am - focus - Sourcing`); await input.press('Enter');
    const again = box.getByTestId('chat-action').last(); await again.getByRole('button', { name: 'Confirm' }).click(); await expect(again).toContainText('2 tasks added to The Slate');
    const rows = await mine(); expect(rows).toHaveLength(2); expect(rows[0]).toMatchObject({ title: `${stamp} A`, due_time: '16:00:00', difficulty: 'easy' }); expect(rows[0].category).toMatch(/calls/i); expect(rows[1]).toMatchObject({ title: `${stamp} B`, due_time: '11:00:00', difficulty: 'focus' }); expect(rows[1].category).toMatch(/sourcing/i);
    expect(rows[1].start_date > rows[0].start_date, 'B is tomorrow').toBe(true);
    await page.goto('/slate'); await expect(page.getByText(`${stamp} A`).first()).toBeVisible();
    await page.screenshot({ path: 'test-results/shots/chat-tasks-slate.png', fullPage: false });
  } finally { await db.from('slate_tasks').delete().like('title', `${stamp}%`); }
});

const sortIds = async (db: Awaited<ReturnType<typeof dbClient>>) => {
  const M = `SRT-${T}`; const mand = await db.rpc('slate_save_mandate', { p: { title: `${M} Plant Head`, company: `${M} Works`, location: 'Pune' } }); expect(mand.error).toBeNull(); const mid = mand.data as string;
  const mk = async (name: string, source: string, company: string, stage: string | null, reason?: string) => {
    const r = await db.rpc('slate_save_candidate', { p: { name: `${M} ${name}`, source, current_company: company, designation: 'Manager', mandate_id: mid } }); expect(r.error).toBeNull(); const cid = r.data as string;
    if (stage) { const st = await db.rpc('slate_set_candidate_stage', { p_candidate: cid, p_mandate: mid, p_stage: stage, p_reason: reason ?? null, p_comment: null, p_joining_date: null, p_offered_ctc: null, p_joining_status: null }); expect(st.error).toBeNull(); }
    return cid;
  };
  await db.rpc('slate_ensure_defaults'); // a freshly emptied account has no stages until the app (or this call) creates the defaults
  // the stages of this account, by what they mean (the keys are the account's own)
  const st = (await db.from('config_options').select('key,meta,sort_order').eq('kind', 'pipeline_stage').eq('active', true).order('sort_order')).data!; const kindOf = (x: { meta: unknown }) => ((x.meta as { kind?: string } | null)?.kind ?? 'progress');
  const progress = st.filter((x) => kindOf(x) === 'progress').map((x) => x.key as string); const offeredKey = st.find((x) => kindOf(x) === 'offered')!.key as string; const rejectedKey = st.find((x) => kindOf(x) === 'rejected')!.key as string;
  const zed = await mk('Zed Alpha', 'LinkedIn', 'Beta Corp', progress[0]); const asha = await mk('Asha Bravo', 'Referral', 'Acme', offeredKey); const mira = await mk('Mira Charlie', 'LinkedIn', 'Delta', rejectedKey, 'Hiring manager did not like the profile'); await mk('Ravi Delta', 'Agency', 'Eta', progress[1]);
  for (const [cid, score, band] of [[zed, 60, 'possible'], [asha, 85, 'strong'], [mira, 90, 'strong']] as const) { const r = await db.from('candidate_scores').insert({ candidate_id: cid, mandate_id: mid, score, band, result: {}, engine: 'fit-5' }); expect(r.error).toBeNull(); }
  return { M, mid };
};

test('AI strip: every working page says what the AI can do there; a chip asks the assistant, waits for the one-time choice, sends the page\'s records (no contact details) and the reply can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const db = await dbClient(); const title = `${T} Chief Financial Officer`; const m = (await db.from('v_mandate_overview').select('id').like('title', `${T}%`).single()).data!;
  const calls: { payload: { question: string; facts?: string; mask?: string[]; focus: string } }[] = [];
  await page.route('**/functions/v1/slate-ai', async (route) => {
    const req = route.request(); const json = (o: unknown, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS }); if (req.method() === 'GET') return json({ ai: true, provider: 'openrouter', allowance: { used: 3, limit: 50 } });
    const body = req.postDataJSON(); calls.push(body); const q = String(body.payload.question);
    return json({ task: 'chat', result: /client/.test(q) ? { reply: 'Dear client, we have screened the first candidates and will share profiles this week.\n- Keep it short.', tools: [] } : { reply: 'Here is how to plan it.', tools: [] }, meta: { provider: 'openrouter', model: 'mock', unverified: 0, repaired: false } });
  });
  const cname = `${TA} Strip Candidate`; await db.rpc('slate_save_candidate', { p: { name: cname, email: `strip.page.${Date.now()}@example.com`, phone: '+91 98200 55555' } });
  const cid = (await db.from('candidates').select('id').eq('name', cname).single()).data!.id as string;
  try {
    // 1. every working page has the strip, with its own questions and the day's free requests
    const strip = page.getByRole('region', { name: 'AI shortcuts for this page' }); const vp = page.viewportSize()!; void vp;
    for (const path of ['/', '/mandates', `/mandates/${m.id}`, '/talent', `/talent/${cid}`, '/slate', '/sop']) {
      await page.goto(path); await expect(strip, `the AI strip is on ${path}`).toBeVisible(); expect(await strip.locator('.ai-chip').count(), path).toBeGreaterThanOrEqual(2);
      await expect(strip, `${path}: the AI requests left today are shown`).toContainText('AI requests left today: 47 of 50');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} has no sideways scroll`).toBeLessThanOrEqual(1);
    }
    await page.goto('/settings'); await expect(strip, 'Settings has a strip too').toBeVisible(); await expect(strip.getByRole('button', { name: 'What can you do here?' })).toBeVisible();
    await expect(page.getByText('AI assistant', { exact: true })).toBeVisible(); await expect(page.getByText('AI is on.')).toBeVisible(); await expect(page.getByText('47 of 50').first()).toBeVisible(); // Settings says whether the AI is on and what is left of the day
    // 2. readable, night and day (the strip is new gold-on-green: it must pass the same contrast audit as everything else)
    await page.goto(`/mandates/${m.id}`); await expect(strip).toBeVisible(); await page.waitForTimeout(400);
    const mine = (list: Awaited<ReturnType<typeof contrastViolations>>) => summarize(list).filter((v: { where: string }) => /ai-strip|ai-chip/.test(String(v.where)));
    expect(mine(await contrastViolations(page, { min: 4.5 })), 'the strip is readable at night').toEqual([]);
    await page.getByRole('button', { name: 'Switch to day mode' }).click(); await page.waitForTimeout(400); expect(mine(await contrastViolations(page, { min: 4.5 })), 'and by day').toEqual([]);
    await page.screenshot({ path: 'test-results/shots/ai-strip-mandate-day.png', fullPage: false }); await page.getByRole('button', { name: 'Switch to night mode' }).click();
    // 3. a chip on the mandate page: the chat opens, asks for the one-time choice, and sends the question by itself once it is given
    await page.evaluate(() => localStorage.removeItem('slate-chat-ai')); await page.reload(); await expect(strip).toBeVisible();
    await strip.getByRole('button', { name: 'Write a client update' }).click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' }); await expect(box).toBeVisible();
    const notice = box.getByRole('group', { name: 'Use the AI?' }); await expect(notice).toBeVisible(); expect(calls, 'nothing is sent before the choice').toHaveLength(0);
    await notice.getByRole('button', { name: 'Use the AI' }).click();
    await expect(box.getByText(/Dear client, we have screened/)).toBeVisible(); expect(calls).toHaveLength(1);
    await expect(box.getByText(/AI requests left today: 47 of 50/)).toBeVisible();
    // the records it may write from: this mandate and its (no) candidates — and nothing private
    const sent = calls[0].payload; expect(sent.question).toBe('Write a short update for the client on this mandate.'); expect(sent.focus).toMatch(/mandate/); expect(sent.facts ?? '').toContain(title);
    expect(sent.facts, 'the page records are sent').toMatch(/THE MANDATE ON SCREEN/); expect(JSON.stringify(sent), 'no contact detail, pay or notice goes to the AI').not.toMatch(/@|\+91|98200|\bCTC\b|\bLPA\b|notice period/i);
    // 4. the reply can be copied, ready to paste
    await box.getByRole('button', { name: 'Copy this reply' }).click(); await expect(page.getByText('Copied').first()).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Dear client, we have screened the first candidates');
    // 5. a chip that needs no AI is answered at once, from the records, and costs no request
    await strip.getByRole('button', { name: 'Search strategy' }).click(); await expect(box.getByText('Quick answer from your live data').last()).toBeVisible(); expect(calls, 'a plain look-up is not an AI request').toHaveLength(1);
    // 6. on the candidate page a chip carries that candidate (and still no contact detail); the chat stays usable from the strip with the choice already made
    await page.goto(`/talent/${cid}`); await page.getByRole('region', { name: 'AI shortcuts for this page' }).getByRole('button', { name: 'Write a follow-up' }).click(); await expect(page.getByRole('dialog', { name: 'Ask THE SLATE' }).getByText('Here is how to plan it.')).toBeVisible();
    expect(calls).toHaveLength(2); expect(calls[1].payload.facts).toContain(cname); expect(JSON.stringify(calls[1].payload)).not.toMatch(/@|98200|strip\.page/i);
    // 7. the chat changed nothing
    expect((await db.from('v_mandate_overview').select('urgency').eq('id', m.id).single()).data!.urgency).toBe('Critical');
  } finally { await db.from('candidates').delete().eq('id', cid); }
});

test('chat box: an offer brief is worked out by code — with a candidate page open it is not mistaken for interview prep, nothing goes to the AI, the figures are right and the draft can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const db = await dbClient(); const calls: unknown[] = [];
  await page.route('**/functions/v1/slate-ai', async (route) => {
    const req = route.request(); const json = (o: unknown) => route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS }); if (req.method() === 'GET') return json({ ai: true, provider: 'openrouter', allowance: { used: 3, limit: 50 } });
    calls.push(req.postDataJSON()); return json({ task: 'chat', result: { reply: 'The AI should not have been asked.', tools: [] }, meta: { provider: 'openrouter', model: 'mock', unverified: 0, repaired: false } });
  });
  const cname = `${TA} Chetan Offer`; await db.rpc('slate_save_candidate', { p: { name: cname, email: `chetan.offer.${Date.now()}@example.com`, phone: '+91 98200 66666' } });
  const cid = (await db.from('candidates').select('id').eq('name', cname).single()).data!.id as string;
  const brief = `I want you to prepare an offer proposal. Details below.\n1. The company has a rule of 75% fixed CTC and 25% variable CTC\n2. Only 60% of the fixed CTC is given in ESOPs vested over 3 years eaqually\n3. The candidate is currently drawing 1.78 Crore slipt as 1.43 Crore fixed and 34 Lac variale.\n4. Our budget is 1.80 Crore (fixed + variable) ESOPs over and above.\n5. Think and create a lucrative offer out of this information.`;
  try {
    await page.goto(`/talent/${cid}`); await page.getByRole('button', { name: /Open chat/ }).click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' });
    await box.getByRole('group', { name: 'Use the AI?' }).getByRole('button', { name: 'Use the AI' }).click();
    // the chip asks for the details, with an example, and costs nothing
    await page.getByRole('region', { name: 'AI shortcuts for this page' }).getByRole('button', { name: 'Prepare an offer' }).click(); await expect(box.getByText(/I still need the budget/)).toBeVisible(); await expect(box.getByText(/Budget 1\.80 Crore/).first()).toBeVisible();
    // the brief itself, typed with the candidate's page open
    const input = box.getByLabel('Ask a question'); await input.fill(brief); await input.press('Enter');
    await expect(box.getByText('Offer proposal worked out: fixed 1.35 Cr, variable 45 Lac, ESOPs 27 Lac a year — 2.07 Cr a year in all.', { exact: false })).toBeVisible();
    await expect(box.getByText(/Interview prep for/i), 'not mistaken for interview prep').toHaveCount(0); expect(calls, 'the arithmetic and the card are the app\'s, not the AI\'s').toHaveLength(0);
    const card = box.locator('.chat-card').filter({ has: page.locator('.chat-rows') }).last();
    await expect(card).toContainText('Fixed'); await expect(card).toContainText('1.35 Cr'); await expect(card).toContainText('1.43 Cr'); await expect(card).toContainText('−8 Lac (−5.59%)'); await expect(card).toContainText('+11 Lac (+32.35%)'); await expect(card).toContainText('2.07 Cr'); await expect(card).toContainText('81 Lac');
    await expect(box.getByText('The problem to fix before you send it')).toBeVisible(); await expect(box.getByText(/1\.43 Cr fixed, 37 Lac variable \(79\.44 \/ 20\.56\)/)).toBeVisible(); await expect(box.getByText(/one-time joining bonus of 8 Lac/)).toBeVisible();
    await expect(box.getByText(/add up to 1\.77 Cr/)).toBeVisible(); await expect(box.getByText('Worked out by the app from the figures you gave — no AI, nothing sent anywhere').last()).toBeVisible();
    // the draft is addressed to the candidate and copies as text, without their current pay
    const draftCard = box.locator('.chat-sec').filter({ hasText: 'Draft message to the candidate' }); await draftCard.getByRole('button', { name: 'Copy all' }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText()); expect(copied).toContain(`Hi ${TA},`); expect(copied).toContain('Fixed pay: 1.35 Cr a year'); expect(copied).toContain('27 Lac a year'); expect(copied).not.toMatch(/1\.43|1\.77|1\.78|34 Lac/);
    // later AI questions never carry the pay figures
    const history = await page.evaluate(() => document.body.innerText); expect(history).toContain('Offer proposal worked out');
    // readable, night and day
    await page.waitForTimeout(400); expect(summarize(await contrastViolations(page, { min: 4.5 })), 'the offer card is readable at night').toEqual([]);
    await page.getByRole('button', { name: 'Switch to day mode' }).click(); await page.waitForTimeout(400); expect(summarize(await contrastViolations(page, { min: 4.5 })), 'and by day').toEqual([]);
    await page.screenshot({ path: 'test-results/shots/chat-offer-day.png', fullPage: false }); await page.getByRole('button', { name: 'Switch to night mode' }).click();
    // "offered", "offers" and advice questions are not offer requests: a plain list still answers as before
    await input.fill('list candidates who are offered'); await input.press('Enter'); await expect(box.getByText('Quick answer from your live data').last()).toBeVisible(); expect(calls).toHaveLength(0);
  } finally { await db.from('candidates').delete().eq('id', cid); }
});

test('chat box: a list of tasks to lay out in a time window — 17 tasks from 11 AM to 7:30 PM, 30 minutes each — is previewed, saved only on Confirm, and is not mistaken for an offer request', async ({ page }) => {
  const db = await dbClient(); const calls: unknown[] = [];
  await page.route('**/functions/v1/slate-ai', async (route) => {
    const req = route.request(); const json = (o: unknown) => route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS }); if (req.method() === 'GET') return json({ ai: true, provider: 'openrouter', allowance: { used: 3, limit: 50 } });
    calls.push(req.postDataJSON()); return json({ task: 'chat', result: { reply: 'The AI should not have been asked.', tools: [] }, meta: { provider: 'openrouter', model: 'mock', unverified: 0, repaired: false } });
  });
  const names = ['Quick meeting with Aniket - focus', 'Quick connect Nelson & Dinesh- focus', 'Interview - Divya - CHRO office US Rec - extra focus', 'Coordination with Pinky - focus', 'Called Bipul - easy', 'Call with Nelson - extra focus', 'Quick meeting with Meenakshi - extra focus', 'Meeting with Biswajit, Aniket - extra focus', 'Send invite to Mehul & Meenakshi - moderate', 'Speak to Jaidit about Dinesh & Mapping - moderate', 'Send invite to Ram & Ninad - moderate', 'Send invoice to AP team & Ninad - easy', 'Send mapping to Mr. Pant - focus', 'Interview coordination - moderate', 'Screening with Aniket - focus', 'Prepare offer proposal for Dinesh - focus', 'Contract signing - Nikhil - moderate'];
  const msg = `Put all the below tasks in The Slate. Starting from 11 AM until 7:30 PM today. Roughly give 30 mins to each task. Efforts I have mentioned so carry on as guided.\n${names.map((n, i) => `${i + 1}. ${n}`).join('\n')}`;
  const titles = ['Quick meeting with Aniket', 'Quick connect Nelson & Dinesh', 'Interview - Divya - CHRO office US Rec', 'Contract signing - Nikhil'];
  try {
    await page.goto('/slate'); await page.getByRole('button', { name: /Open chat/ }).click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' });
    await box.getByRole('group', { name: 'Use the AI?' }).getByRole('button', { name: 'Use the AI' }).click();
    const input = box.getByLabel('Ask a question'); await input.fill(msg); await input.press('Enter');
    const card = box.getByTestId('chat-action'); await expect(card).toContainText('Add 17 tasks to The Slate'); await expect(box.getByText(/Offer proposal worked out/), 'not an offer').toHaveCount(0); expect(calls, 'laid out by code, no AI request').toHaveLength(0);
    await expect(card).toContainText('17 tasks laid out one after another, 11:00 AM to 7:30 PM today, 30 min each.'); await expect(card).toContainText('Quick meeting with Aniket'); await expect(card).toContainText('Interview - Divya - CHRO office US Rec'); await expect(card).toContainText('11:00 AM'); await expect(card).toContainText('7:00 PM'); await expect(card).toContainText('Extra Focus');
    expect((await db.from('slate_tasks').select('id').in('title', titles)).data, 'a preview saves nothing').toHaveLength(0);
    await card.getByRole('button', { name: 'Confirm' }).click(); await expect(card).toContainText('17 tasks added to The Slate');
    const rows = (await db.from('slate_tasks').select('title,due_time,est_minutes,difficulty,start_date,category').in('title', [...titles, 'Called Bipul', 'Prepare offer proposal for Dinesh']).order('due_time')).data!; expect(rows).toHaveLength(6);
    const first = rows[0]; expect(first).toMatchObject({ title: 'Quick meeting with Aniket', due_time: '11:00:00', est_minutes: 30, difficulty: 'focus' }); const last = rows.at(-1)!; expect(last).toMatchObject({ title: 'Contract signing - Nikhil', due_time: '19:00:00', est_minutes: 30, difficulty: 'moderate' });
    expect(rows.find((r) => r.title === 'Interview - Divya - CHRO office US Rec')).toMatchObject({ due_time: '12:00:00', difficulty: 'extra_focus' }); expect(rows.find((r) => r.title === 'Called Bipul')).toMatchObject({ due_time: '13:00:00', difficulty: 'easy' });
    const all = (await db.from('slate_tasks').select('start_date,due_time').in('title', names.map((n) => n.replace(/\s*-\s*(extra focus|focus|easy|moderate)\s*$/i, '')))).data!; expect(all).toHaveLength(17); expect(new Set(all.map((r) => r.start_date)).size, 'all on one day').toBe(1);
    await page.goto('/slate'); await expect(page.getByText('Quick meeting with Aniket').first()).toBeVisible();
  } finally { await db.from('slate_tasks').delete().in('title', names.map((n) => n.replace(/\s*-\s*(extra focus|focus|easy|moderate)\s*$/i, ''))); }
});

test('chat box: a question that asks for a view is answered in two steps — the look-ups run on your screen, then the AI reads what they found; a plain list needs only one request', async ({ page }) => {
  const db = await dbClient(); const title = `${T} Chief Financial Officer`; const calls: { payload: { question: string; facts?: string } }[] = [];
  await page.route('**/functions/v1/slate-ai', async (route) => {
    const req = route.request(); const json = (o: unknown) => route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS }); if (req.method() === 'GET') return json({ ai: true, provider: 'openrouter', allowance: { used: 3, limit: 50 } });
    const body = req.postDataJSON(); calls.push(body); const meta = { provider: 'openrouter', model: 'mock', unverified: 0, repaired: false };
    return json({ task: 'chat', meta, result: String(body.payload.facts ?? '').includes('WHAT THE LOOK-UPS FOUND') ? { reply: 'My view: the Chief Financial Officer search is the one that needs you most — it is critical and nothing is moving.', tools: [] } : { reply: 'I will look at your critical mandates.', tools: [{ name: 'list_mandates', args: { view: 'critical' } }] } });
  });
  await page.goto('/'); await page.getByRole('button', { name: /Open chat/ }).click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' });
  await box.getByRole('group', { name: 'Use the AI?' }).getByRole('button', { name: 'Use the AI' }).click(); const input = box.getByLabel('Ask a question');
  await input.fill('Which of my critical mandates needs me most this week, and why? Give me your view.'); await input.press('Enter');
  await expect(box.getByText(/My view: the Chief Financial Officer search is the one that needs you most/)).toBeVisible();
  expect(calls, 'step one plans the look-ups, step two reads what they found').toHaveLength(2); expect(calls[0].payload.facts ?? '', 'the first step has no results to read').not.toContain('WHAT THE LOOK-UPS FOUND');
  expect(calls[1].payload.facts, 'the second step is given what the look-up found').toContain('WHAT THE LOOK-UPS FOUND'); expect(calls[1].payload.facts).toContain(title); expect(JSON.stringify(calls[1]), 'no contact detail or pay goes with it').not.toMatch(/@|\+91|\bCTC\b|\bLPA\b/i);
  await expect(box.locator('.chat-card').last().locator('.chat-row').filter({ hasText: title })).toHaveCount(1); // the real rows are still shown under the view
  expect((await db.from('v_mandate_overview').select('urgency').like('title', `${T}%`).single()).data!.urgency, 'the chat changed nothing').toBe('Critical');
});

test('long texts: a comment of 12,000 characters (about 2,000 words) is accepted and saved whole — on a candidate and on a mandate — and the chat takes a long message; nothing is cut at a few thousand characters', async ({ page }) => {
  const db = await dbClient(); const stamp = `${TA} Long`;
  const longText = (n: number, tag: string) => Array.from({ length: Math.ceil(n / 40) }, (_, i) => `${tag} note ${String(i).padStart(5, '0')}: notice period and pay were discussed.`).join(' ').slice(0, n);
  const sent: { payload: { question: string } }[] = [];
  await page.route('**/functions/v1/slate-ai', (route) => { const req = route.request(); const json = (o: unknown) => route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS }); if (req.method() === 'GET') return json({ ai: true, provider: 'openrouter', allowance: { used: 3, limit: 50 } });
    sent.push(req.postDataJSON()); return json({ task: 'chat', result: { reply: 'Read it all.', tools: [] }, meta: { provider: 'openrouter', model: 'mock-model:free', unverified: 0, repaired: false } }); });
  const mid = (await db.rpc('slate_save_mandate', { p: { title: `${stamp} CFO`, company: `${stamp} Corp` } })).data as string;
  const cid = (await db.rpc('slate_save_candidate', { p: { name: `${stamp} Person`, mandate_id: mid } })).data as string;
  try {
    // a candidate's comment: 12,000 characters (it was cut at 4,000)
    const one = longText(12_000, 'C'); await page.goto(`/talent/${cid}`); const box = page.getByPlaceholder('Add a comment…'); await box.fill(one);
    expect((await box.inputValue()).length, 'the box takes all of it').toBe(12_000); await page.getByRole('button', { name: 'Add comment' }).click(); await expect(page.getByText('Comment added').first()).toBeVisible();
    await expect.poll(async () => ((await db.from('comments').select('body').eq('candidate_id', cid)).data ?? []).map((r) => r.body.length)).toEqual([12_000]); expect((await db.from('comments').select('body').eq('candidate_id', cid).single()).data!.body, 'saved word for word').toBe(one);
    // a mandate's comment
    const two = longText(9_000, 'M'); await page.goto(`/mandates/${mid}`); await page.getByRole('tab', { name: /Comments/ }).click(); const mbox = page.getByPlaceholder(/^Add a comment/); await mbox.fill(two); expect((await mbox.inputValue()).length).toBe(9_000);
    await mbox.locator('xpath=../..').getByRole('button', { name: 'Add', exact: true }).click(); await expect(page.getByText('Comment added').first()).toBeVisible();
    await expect.poll(async () => ((await db.from('comments').select('body').eq('mandate_id', mid).is('candidate_id', null)).data ?? []).map((r) => r.body.length)).toEqual([9_000]);
    // a call finding of 6,000 characters (the database used to refuse anything over 4,000)
    const ins = await db.from('screening_findings').insert({ candidate_id: cid, mandate_id: mid, key: 'q:notice', topic: 'Notice', kind: 'general', verdict: 'neutral', answer: longText(60_000, 'F') }); expect(ins.error?.message ?? '').not.toMatch(/check|violat/i);
    // the chat takes a long message whole
    await page.goto('/'); await page.getByRole('button', { name: /Open chat/ }).click(); const chat = page.getByRole('dialog', { name: 'Ask THE SLATE' });
    await chat.getByRole('group', { name: 'Use the AI?' }).getByRole('button', { name: 'Use the AI' }).click();
    const long = longText(30_000, 'Q'); const input = chat.getByLabel('Ask a question'); await input.fill(long); expect((await input.inputValue()).length, 'the chat box takes 30,000 characters').toBe(30_000); await input.press('Enter');
    await expect(chat.getByText('Read it all.')).toBeVisible(); expect(sent, 'one request to the AI').toHaveLength(1); expect(sent[0].payload.question.length, 'the whole message is sent, not the first 1,200 characters').toBe(30_000); expect(sent[0].payload.question).toBe(long);
    // nothing on screen names the service or the model: not in the chat, its notice or its footer
    const shown = (await page.locator('body').innerText()).toLowerCase(); for (const word of ['openrouter', 'nemotron', 'mock-model', ':free', 'free ai', 'read by ']) expect(shown, `"${word}" is never shown`).not.toContain(word);
    await expect(chat.getByRole('button', { name: /AI on/ })).toHaveAttribute('title', /external AI service/); await expect(chat).toContainText('AI requests left today: 47 of 50');
  } finally { await db.rpc('slate_delete_candidate', { p_id: cid }); await db.rpc('slate_delete_mandate', { p_id: mid, p_with_candidates: false }); }
});

test('signals: a forecast on a search, a joining outlook on an offered candidate, a radar on the dashboard and the load of a day — worked out from your records, handed to the AI as its only basis for a prediction, and a note tidied without losing a phone number', async ({ page }) => {
  const db = await dbClient(); const stamp = `${TA} Sig`; const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const calls: { payload: { question: string; facts?: string } }[] = []; let tidyMode: 'keep' | 'drop' = 'keep';
  await page.route('**/functions/v1/slate-ai', (route) => { const req = route.request(); const json = (o: unknown) => route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS }); if (req.method() === 'GET') return json({ ai: true, provider: 'openrouter', allowance: { used: 3, limit: 50 } });
    const body = req.postDataJSON(); calls.push(body); const meta = { provider: 'openrouter', model: 'mock-model:free', unverified: 0, repaired: false };
    if (/^TIDY THIS NOTE/.test(body.payload.question)) { const markers = body.payload.question.match(/\[\[c\d+\]\]/g) ?? []; return json({ task: 'chat', result: { reply: tidyMode === 'keep' ? `Spoke to Meera. Her number: ${markers[0] ?? ''}.\n- Notice 90 days.` : 'Spoke to Meera. Notice 90 days.', tools: [] }, meta }); }
    return json({ task: 'chat', result: { reply: 'It is behind: the app says so. Chase the hiring manager first.', tools: [] }, meta }); });
  await db.rpc('slate_ensure_defaults');
  const st = (await db.from('config_options').select('key,meta,sort_order').eq('kind', 'pipeline_stage').eq('active', true).order('sort_order')).data!; const offeredKey = st.find((x) => ((x.meta as { kind?: string } | null)?.kind ?? 'progress') === 'offered')!.key as string;
  const mid = (await db.rpc('slate_save_mandate', { p: { title: `${stamp} Plant Head`, company: `${stamp} Works`, location: 'Pune', started_on: day(-60), target_close: day(-20) } })).data as string;
  const cid = (await db.rpc('slate_save_candidate', { p: { name: `${stamp} Meera`, mandate_id: mid, notice_period: '90 days', expected_ctc: '1.5 crore', current_company: 'Acme', designation: 'Head' } })).data as string;
  expect((await db.rpc('slate_set_candidate_stage', { p_candidate: cid, p_mandate: mid, p_stage: offeredKey, p_reason: null, p_comment: null, p_joining_date: null, p_offered_ctc: '1.1 crore', p_joining_status: null })).error).toBeNull();
  try {
    // the forecast on the search: overdue, with the reasons in words and a next step; the basis says how little history there is
    await page.goto(`/mandates/${mid}`); const fc = page.getByRole('region', { name: 'Forecast for this search' }); await expect(fc).toBeVisible();
    await expect(fc).toContainText('Some risk'); await expect(fc).toContainText('Behind target'); await expect(fc).toContainText(/past the target close date/); await expect(fc).toContainText(/Next:/); await expect(fc).toContainText(/rule of thumb|Your \d+ filled searches/);
    // the joining outlook on the offered candidate: reasons in words, never a figure
    await page.goto(`/talent/${cid}`); const jo = page.getByRole('region', { name: 'Joining outlook' }); await expect(jo).toBeVisible(); await expect(jo).toContainText('Likely to slip'); await expect(jo).toContainText(/long notice period \(90 days\)/); await expect(jo).toContainText(/below what they said they expect/);
    expect(await jo.innerText(), 'no pay figure on the card').not.toMatch(/crore|lakh|1\.1|1\.5/i);
    // the radar on the dashboard, with a button that asks the AI what to do first
    await page.goto('/'); const radar = page.getByRole('region', { name: 'Radar' }); await expect(radar).toBeVisible(); await expect(radar).toContainText(/at risk|may not join/); await expect(page.getByRole('button', { name: /Ask AI what to do first/ })).toBeVisible();
    await radar.getByRole('button', { name: 'Show details' }).click(); await expect(radar.getByRole('link', { name: new RegExp(`${stamp} Plant Head`) }).first()).toBeVisible(); await radar.getByRole('button', { name: 'Hide details' }).click();
    // the AI is asked from the mandate page; the signals travel as its only basis for a prediction, with no contact detail or pay
    await page.goto(`/mandates/${mid}`); await page.getByRole('button', { name: /Open chat/ }).click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' }); await box.getByRole('group', { name: 'Use the AI?' }).getByRole('button', { name: 'Use the AI' }).click(); await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Will it close on time?' }).click(); await expect(box.getByText(/Chase the hiring manager first/)).toBeVisible();
    const ask = calls.find((c) => /close on time/.test(c.payload.question))!; expect(ask.payload.facts, 'the forecast is in the facts').toMatch(/SIGNALS FOR THIS MANDATE[\s\S]*only basis for any prediction/); expect(ask.payload.facts).toMatch(/past the target close date/); expect(ask.payload.facts).not.toMatch(/crore|lakh|@|\+91/i);
    // tidy a note: the phone number never leaves, comes back exactly; a result that drops it is refused
    await page.goto(`/talent/${cid}`); const note = 'spoke to meera, her number is +91 98765 43210 and she said notice is 90 days, wants a bigger team'; const cbox = page.getByPlaceholder('Add a comment…'); await cbox.fill(note);
    await page.getByRole('button', { name: 'Tidy with AI' }).click(); const tidy = page.getByRole('region', { name: 'Tidied note' }); await expect(tidy).toContainText('+91 98765 43210'); await expect(tidy).toContainText('Notice 90 days.');
    const sentTidy = calls.find((c) => /^TIDY THIS NOTE/.test(c.payload.question))!.payload.question; expect(sentTidy, 'the number is not sent').not.toMatch(/98765/); expect(sentTidy).toMatch(/\[\[c1\]\]/);
    await tidy.getByRole('button', { name: 'Use this' }).click(); await expect(cbox).toHaveValue(/Spoke to Meera\. Her number: \+91 98765 43210\./); await expect(tidy).toHaveCount(0);
    tidyMode = 'drop'; await cbox.fill(note); await page.getByRole('button', { name: 'Tidy with AI' }).click(); await expect(page.getByRole('alert')).toContainText(/changed a phone number, address or link, so nothing was changed/); await expect(cbox).toHaveValue(note);
    // the load of a day on The Slate, and the strip on Settings
    await page.goto('/slate'); await quickAddTask(page, 'Call the panel 3pm', 'Call the panel'); await expect(page.getByRole('region', { name: 'Load of today' })).toContainText(/planned against a 7 h 30 min day/);
    await page.goto('/settings'); const strip = page.getByRole('region', { name: 'AI shortcuts for this page' }); await expect(strip).toBeVisible(); await expect(strip.getByRole('button', { name: 'What can you do here?' })).toBeVisible();
  } finally { for (const t of (await db.from('tasks').select('id').eq('title', 'Call the panel')).data ?? []) await db.rpc('slate_delete_task', { p_id: t.id }); await db.rpc('slate_delete_candidate', { p_id: cid }); await db.rpc('slate_delete_mandate', { p_id: mid, p_with_candidates: false }); }
});

test('lists: the candidates of a mandate can be searched, filtered and sorted — by fit, stage, status, source, updated and more', async ({ page }) => {
  const db = await dbClient(); const { M, mid } = await sortIds(db);
  await page.goto(`/mandates/${mid}`); await expect(page.locator('table.t tbody tr')).toHaveCount(4);
  await expect(page.getByLabel('Stage', { exact: true }).locator('option'), 'the pipeline stages have loaded').toHaveCount(5); // "any" + the four stages in use — sorting by stage needs them
  const names = async () => (await page.locator('table.t tbody tr td:first-child b').allInnerTexts()).map((x) => x.replace(/^#\d+\s*/, '').replace(`${M} `, '').split(' ')[0]);
  const bar = page.getByRole('group', { name: 'Search, filter and sort' }); await expect(bar).toBeVisible(); await expect(bar).toContainText('4 candidates');
  // the page's own order is unchanged: best fit first, the candidate the hiring manager turned down last
  await expect(page.getByLabel('Sort by', { exact: true })).toHaveValue('ranked'); await expect.poll(names).toEqual(['Asha', 'Zed', 'Ravi', 'Mira']);
  const sortBy = async (v: string) => { await page.getByLabel('Sort by', { exact: true }).selectOption(v); await page.waitForTimeout(150); };
  await sortBy('fit'); await expect.poll(names, { message: 'fit score, highest first, unscored last' }).toEqual(['Mira', 'Asha', 'Zed', 'Ravi']);
  await bar.getByRole('button', { name: /Sort direction/ }).click(); await expect.poll(names, { message: 'reversed: lowest first, unscored still last' }).toEqual(['Zed', 'Asha', 'Mira', 'Ravi']);
  await sortBy('name'); await expect.poll(names).toEqual(['Asha', 'Mira', 'Ravi', 'Zed']); await bar.getByRole('button', { name: /Sort direction/ }).click(); await expect.poll(names).toEqual(['Zed', 'Ravi', 'Mira', 'Asha']);
  await sortBy('stage'); await expect.poll(names, { message: 'by the pipeline: Round 1, Round 2, Offered, Rejected' }).toEqual(['Zed', 'Ravi', 'Asha', 'Mira']);
  await page.locator('table.t').scrollIntoViewIfNeeded(); await page.screenshot({ path: 'test-results/shots/sort-candidates.png' });
  await sortBy('status'); await expect.poll(async () => (await names())[0], { message: 'offered first' }).toBe('Asha'); await expect.poll(async () => (await names())[3], { message: 'rejected last' }).toBe('Mira');
  await sortBy('source'); await expect.poll(async () => (await names())[0], { message: 'Agency first' }).toBe('Ravi'); await expect.poll(async () => (await names())[3], { message: 'Referral last' }).toBe('Asha');
  await sortBy('company'); await expect.poll(names, { message: 'Acme, Beta Corp, Delta, Eta' }).toEqual(['Asha', 'Zed', 'Mira', 'Ravi']);
  await sortBy('updated'); await expect(page.locator('table.t tbody tr')).toHaveCount(4); await sortBy('added'); await expect.poll(names, { message: 'newest added first' }).toEqual(['Ravi', 'Mira', 'Asha', 'Zed']);
  // the column headings sort too, and say which way
  const th = (n: string) => page.locator('table.t thead th').filter({ hasText: new RegExp(`^${n}`) });
  await th('Source').getByRole('button').click(); await expect(th('Source')).toHaveAttribute('aria-sort', 'ascending'); await expect(page.getByLabel('Sort by', { exact: true })).toHaveValue('source'); await expect.poll(async () => (await names())[0]).toBe('Ravi');
  await th('Source').getByRole('button').click(); await expect(th('Source')).toHaveAttribute('aria-sort', 'descending'); await expect.poll(async () => (await names())[0]).toBe('Asha');
  await th('Source').getByRole('button').click(); await expect(th('Source')).toHaveAttribute('aria-sort', 'none'); await expect.poll(names, { message: 'a third click goes back to the page\'s own order' }).toEqual(['Asha', 'Zed', 'Ravi', 'Mira']);
  await th('Fit').getByRole('button').click(); await expect(th('Fit')).toHaveAttribute('aria-sort', 'descending'); await expect.poll(async () => (await names())[0]).toBe('Mira');
  // filters: words, stage, status, source and fit — together
  await page.getByLabel('Search these candidates').fill('acme'); await expect(page.locator('table.t tbody tr')).toHaveCount(1); await expect(bar).toContainText('Showing 1 of 4 candidates'); await page.getByLabel('Search these candidates').fill('');
  await page.getByLabel('Status', { exact: true }).selectOption('rejected'); await expect.poll(names).toEqual(['Mira']);
  await page.getByLabel('Status', { exact: true }).selectOption('live'); expect((await names()).sort(), 'still in the process').toEqual(['Asha', 'Ravi', 'Zed']);
  await page.getByLabel('Source', { exact: true }).selectOption('LinkedIn'); await expect.poll(names).toEqual(['Zed']);
  await page.getByRole('button', { name: 'Clear filters' }).click(); await expect(bar).toContainText('4 candidates');
  await page.getByLabel('Fit', { exact: true }).selectOption('strong'); expect((await names()).sort()).toEqual(['Asha', 'Mira']); await page.getByLabel('Fit', { exact: true }).selectOption('none'); await expect.poll(names).toEqual(['Ravi']);
  await page.getByLabel('Stage', { exact: true }).selectOption('offered'); await expect(page.getByText('No candidates match these filters')).toBeVisible(); await page.getByRole('button', { name: 'Clear filters' }).first().click(); await expect(page.locator('table.t tbody tr')).toHaveCount(4);
  // sorting never opens or changes anything: a row still opens its candidate
  await sortBy('name'); await page.locator('table.t tbody tr').filter({ hasText: 'Zed' }).click(); await expect(page).toHaveURL(/\/talent\//);
  await page.goto('/mandates'); await page.screenshot({ path: 'test-results/shots/sort-mandates.png' });
  expect((await db.from('candidate_mandates').select('id').eq('mandate_id', mid)).data).toHaveLength(4); // nothing was changed
});

test('lists: the Talent Pool, the Mandates page, the Slate list and the tables on the dashboard and in Settings sort and filter too', async ({ page }) => {
  const db = await dbClient(); const M = `SRT-${T}`;
  // ---- Talent Pool: the default order is unchanged; any other order reads every match and sorts here
  await page.goto(`/talent?q=${M}`); await expect(page.locator('button.ccard').first()).toBeVisible();
  const cards = async () => (await page.locator('button.ccard').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))).map((x) => x.replace(`Open ${M} `, '').split(' ')[0]);
  expect(new URL(page.url()).searchParams.get('sort'), 'no sort chosen = the order it always had').toBeNull(); const first = await cards(); expect([...first].sort()).toEqual(['Asha', 'Mira', 'Ravi', 'Zed']);
  const tsort = page.getByLabel('Sort by', { exact: true }); await expect(tsort).toHaveValue(''); await expect(tsort.locator('option[value="fit"]'), 'fit needs a mandate to measure against').toHaveCount(0);
  await tsort.selectOption('name'); await expect.poll(cards).toEqual(['Asha', 'Mira', 'Ravi', 'Zed']); await page.getByRole('button', { name: /Sort direction/ }).click(); await expect.poll(cards).toEqual(['Zed', 'Ravi', 'Mira', 'Asha']);
  await tsort.selectOption('company'); await expect.poll(cards).toEqual(['Asha', 'Zed', 'Mira', 'Ravi']); await tsort.selectOption('source'); await expect.poll(async () => (await cards())[0]).toBe('Ravi');
  const mand = (await db.from('mandates').select('id').like('title', `${M}%`).single()).data!; await page.getByLabel('Mandate', { exact: true }).selectOption(mand.id); await expect(tsort.locator('option[value="fit"]')).toHaveCount(1);
  await tsort.selectOption('fit'); await expect.poll(cards).toEqual(['Mira', 'Asha', 'Zed', 'Ravi']); expect(new URL(page.url()).searchParams.get('sort')).toBe('fit');
  await page.getByRole('button', { name: 'Clear', exact: true }).click(); await expect(tsort).toHaveValue('');
  // ---- Mandates: more ways to order
  await page.goto('/mandates'); const msort = page.getByLabel('Sort', { exact: true }); for (const v of ['title', 'company', 'location', 'oldest']) await expect(msort.locator(`option[value="${v}"]`)).toHaveCount(1);
  await msort.selectOption('title'); const titles = await page.locator('.mcard .band .t').allInnerTexts(); expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })));
  // ---- the Slate list: search, effort, category and order
  await page.goto('/slate'); for (const t of [`Easy: ${M} Task A`, `Focus: ${M} Task B`, `Extra focus: ${M} Task C`]) { await quickAddTask(page, t, `${M} Task ${t.slice(-1)}`); await expect(page.getByLabel('Add a task')).toHaveValue(''); /* the box empties when the add has finished */ }
  const bar = page.getByRole('group', { name: 'Search, filter and sort' }); await expect(bar).toBeVisible();
  const rows = async () => (await page.locator('.task .title').allInnerTexts()).filter((x) => x.includes(M)).map((x) => x.replace(`${M} Task `, ''));
  await page.getByLabel('Search tasks').fill(M); expect((await rows()).sort()).toEqual(['A', 'B', 'C']);
  await page.getByLabel('Sort tasks by').selectOption('effort_desc'); await expect.poll(rows).toEqual(['C', 'B', 'A']); await page.getByLabel('Sort tasks by').selectOption('effort_asc'); await expect.poll(rows).toEqual(['A', 'B', 'C']);
  await page.getByLabel('Sort tasks by').selectOption('title_desc'); await expect.poll(rows).toEqual(['C', 'B', 'A']);
  await page.getByLabel('Effort', { exact: true }).selectOption('focus'); await expect.poll(rows).toEqual(['B']); await expect(bar).toContainText('Showing 1 of'); await page.getByRole('button', { name: 'Clear filters' }).click(); await page.getByLabel('Search tasks').fill(`${M} Task C`); await expect.poll(rows).toEqual(['C']);
  await page.getByLabel('Search tasks').fill('zzz-no-such-task'); await expect(page.getByText('No tasks match these filters')).toBeVisible();
  // ---- the dashboard's tables: click a heading
  await seedDashboard(db); await page.goto('/'); await expect(page.locator('.donut-svg').first()).toBeVisible();
  const att = page.locator('section, .card').filter({ has: page.getByText('Critical attention') }).locator('table.t').last(); await att.scrollIntoViewIfNeeded();
  const days = async () => (await att.locator('tbody tr td.num:nth-child(4)').allInnerTexts()).map(Number);
  await att.locator('thead th').filter({ hasText: /^Days open/ }).getByRole('button').click(); await expect(att.locator('thead th').filter({ hasText: /^Days open/ })).toHaveAttribute('aria-sort', 'descending'); { const d = await days(); expect(d).toEqual([...d].sort((a, b) => b - a)); }
  await att.locator('thead th').filter({ hasText: /^Days open/ }).getByRole('button').click(); { const d = await days(); expect(d).toEqual([...d].sort((a, b) => a - b)); }
  const jt = page.locator('table.t').filter({ has: page.locator('th', { hasText: 'Alert' }) }).first(); const jn = async () => (await jt.locator('tbody tr td:first-child b').allInnerTexts());
  await jt.locator('thead th').filter({ hasText: /^Candidate/ }).getByRole('button').click(); { const n = await jn(); expect(n.length).toBeGreaterThan(1); expect(n).toEqual([...n].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))); }
  // ---- Settings: agencies
  const ags: { name: string; kind: string; active?: boolean }[] = [{ name: `${M} Zenith Search`, kind: 'agency' }, { name: `${M} Alpha Search`, kind: 'consultant', active: false }]; for (const a of ags) { const r = await db.from('agencies').insert(a); expect(r.error, `create ${a.name}`).toBeNull(); }
  await page.goto('/settings'); await page.getByRole('tab', { name: /Agencies/ }).click(); await expect(page.getByText(`${M} Alpha Search`)).toBeVisible();
  const ab = page.getByRole('group', { name: 'Search, filter and sort' }).first(); await page.getByLabel('Search agencies and consultants').fill(M); const an = async () => (await page.locator('table.t tbody tr td:first-child b').allInnerTexts()).filter((x) => x.includes(M)).map((x) => x.replace(`${M} `, ''));
  expect((await an()).length).toBeGreaterThanOrEqual(2); await page.locator('table.t thead th').filter({ hasText: /^Name/ }).getByRole('button').click(); { const n = await an(); expect(n).toEqual([...n].sort((a, b) => a.localeCompare(b))); }
  await page.getByLabel('Type', { exact: true }).selectOption('consultant'); await expect.poll(an).toEqual(['Alpha Search']); await page.getByLabel('Type', { exact: true }).selectOption(''); await page.getByLabel('Status', { exact: true }).selectOption('active'); await expect.poll(async () => (await an()).includes('Alpha Search')).toBe(false); await expect(ab).toContainText('Showing');
  await page.screenshot({ path: 'test-results/shots/sort-settings.png' });
});

test('mandate: opening a card right after typing in search still opens it, even when the next page loads slowly', async ({ page }) => {
  // Regression: the debounced search→URL sync used to fire while the (slow) detail page was loading and dragged the user back to the list.
  await page.route(/MandateDetail-[^/]*\.js/, async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.continue(); });
  await openMenu(page, 'Mandates');
  await page.getByPlaceholder(/Search title/).fill(T);
  await page.getByRole('button', { name: new RegExp(`${T} Chief Financial Officer`) }).click();
  await expect(page).toHaveURL(/\/mandates\/[0-9a-f-]{36}/);
  await page.waitForTimeout(1800); // longer than the delay + debounce: the URL must not be pulled back to the list
  await expect(page).toHaveURL(/\/mandates\/[0-9a-f-]{36}/);
  await expect(page.getByText('30-day clock').first()).toBeVisible();
  await page.unroute(/MandateDetail-[^/]*\.js/);
});

test('mandate: JD can be viewed, replaced (history kept) and cards show the colour band', async ({ page }) => {
  await openMenu(page, 'Mandates');
  await page.getByPlaceholder(/Search title/).fill(T);
  const card = page.getByRole('button', { name: new RegExp(`${T} Chief Financial Officer`) });
  await expect(card).toBeVisible();
  await expect(card.locator('.band')).toHaveCSS('background-color', 'rgb(123, 30, 46)'); // Critical = maroon
  await page.screenshot({ path: 'test-results/shots/mandates.png', fullPage: true });
  await card.click();
  await page.locator('input[type=file][aria-label="Upload the job description"]').setInputFiles({ name: 'jd-v2.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK\u0003\u0004 test') });
  await page.getByRole('button', { name: 'Replace' }).last().click().catch(() => {});
  await expect(page.getByText('jd-v2.docx').first()).toBeVisible();
  await expect(page.getByText(/1 earlier version/)).toBeVisible();
  const db = await dbClient();
  const { data: mm } = await db.from('mandates').select('id').like('title', `${T}%`).single();
  const { data } = await db.from('mandate_documents').select('file_name,is_current').eq('mandate_id', mm!.id).order('created_at'); const cur = data!.filter((d) => d.is_current);
  expect(cur.map((d) => d.file_name)).toEqual(['jd-v2.docx']); expect(data).toHaveLength(2);
  // an unsupported file is refused
  await page.locator('input[type=file][aria-label="Upload the job description"]').setInputFiles({ name: 'virus.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') });
  await expect(page.getByText(/Only PDF and Word/)).toBeVisible();
});

test('natural-language mandate: understood, flagged, edited, saved only after confirmation', async ({ page }) => {
  await openMenu(page, 'Mandates'); await page.getByRole('button', { name: 'Describe a mandate' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill(`VP Procurement for ${T} Retail, Mumbai, reporting to the CEO, budget 80 lakhs, immediate requirement, two positions, confidential mandate.`);
  await page.getByRole('button', { name: /Fill the form/ }).click();
  await expect(page.getByText(/fields? understood/)).toBeVisible();
  await expect(page.getByLabel('Mandate title')).toHaveValue('VP Procurement');
  await expect(page.getByLabel('Company / entity')).toHaveValue(`${T} Retail`);
  await expect(page.getByLabel('Number of positions')).toHaveValue('2');
  await expect(page.getByLabel('Budget')).toHaveValue('80 lakhs');
  await expect(page.getByLabel('Reporting to')).toHaveValue('CEO');
  await expect(page.getByLabel('Urgency')).toHaveValue('High');
  await expect(page.getByText(/“immediate” was read as High urgency|"immediate" was read as High/).first()).toBeVisible(); // ambiguity highlighted
  await expect(page.getByText(/Not provided:/)).toBeVisible(); // missing info highlighted, nothing invented
  const db = await dbClient();
  expect((await db.from('mandates').select('id').eq('company', `${T} Retail`)).data).toHaveLength(0); // NOT saved yet
  await page.getByLabel('Urgency').selectOption('Critical'); // user edits the inferred value
  await page.getByRole('button', { name: 'Confirm & create mandate' }).click();
  await expect(page).toHaveURL(/\/mandates\/[0-9a-f-]{36}/);
  await expect(page.getByText('VP Procurement').first()).toBeVisible();
  const { data } = await db.from('mandates').select('urgency,confidential,positions,budget').eq('company', `${T} Retail`).single();
  expect(data).toMatchObject({ urgency: 'Critical', confidential: true, positions: 2, budget: '80 lakhs' });
});

test('talent: create via form, natural language, duplicate warning, partial-text search and filters', async ({ page }) => {
  await openMenu(page, 'Talent Pool'); await page.getByRole('button', { name: 'New candidate' }).click();
  await page.getByPlaceholder('Search or choose a mandate…').click();
  await page.getByRole('dialog').getByRole('option', { name: new RegExp(`${T} Chief Financial Officer`) }).click();
  await page.getByLabel('Candidate name').fill(`${TA} Asha Kapoor`);
  await page.getByLabel('Current company').fill('Tata Projects'); await page.getByLabel('Current designation').fill('Director Finance');
  await page.getByLabel('Phone number').fill('9876543210'); await page.getByLabel('Email ID').fill(`asha.${T.toLowerCase()}@example.com`);
  await page.getByRole('dialog').getByLabel('Source').selectOption('Naukri'); await page.getByLabel('Current CTC').fill('90 lakhs'); await page.getByLabel('Expected CTC').fill('1.2 crore');
  await page.getByLabel('Additional benefits').fill('Car, ESOPs'); await page.getByLabel('Notice period').fill('60 days'); await page.getByLabel('Current location').fill('Pune');
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm & add candidate' }).click();
  await expect(page.getByRole('heading', { name: `${TA} Asha Kapoor` })).toBeVisible();
  // natural language
  await openMenu(page, 'Talent Pool'); await page.getByRole('button', { name: 'Describe a candidate' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill(`${TA} Rahul Sharma, currently VP Operations at ABC Ltd, Mumbai, current CTC 65 lakhs, expecting 80 lakhs, notice period 90 days, sourced through LinkedIn.`);
  await page.getByRole('button', { name: /Fill the form/ }).click();
  await expect(page.getByLabel('Candidate name')).toHaveValue(`${TA} Rahul Sharma`);
  await expect(page.getByLabel('Current designation')).toHaveValue('VP Operations'); await expect(page.getByLabel('Current company')).toHaveValue('ABC Ltd');
  await expect(page.getByLabel('Current CTC')).toHaveValue('65 lakhs'); await expect(page.getByLabel('Expected CTC')).toHaveValue('80 lakhs');
  await expect(page.getByLabel('Notice period')).toHaveValue('90 days'); await expect(page.getByRole('dialog').getByLabel('Source')).toHaveValue('LinkedIn'); await expect(page.getByLabel('Phone number')).toHaveValue('');
  await page.getByPlaceholder('Search or choose a mandate…').click(); await page.getByRole('dialog').getByRole('option', { name: new RegExp(`${T} Chief Financial Officer`) }).click();
  await page.getByRole('button', { name: 'Confirm & add candidate' }).click();
  await expect(page.getByRole('heading', { name: `${TA} Rahul Sharma` })).toBeVisible();
  // duplicate detection
  await openMenu(page, 'Talent Pool'); await page.getByRole('button', { name: 'New candidate' }).click();
  await page.getByLabel('Candidate name').fill(`${TA} Asha K.`); await page.getByLabel('Email ID').fill(`asha.${T.toLowerCase()}@example.com`);
  await page.getByRole('button', { name: 'Confirm & add candidate' }).click();
  await expect(page.getByText(/Possible duplicate/)).toBeVisible();
  page.once('dialog', (d) => d.accept()); await page.getByRole('button', { name: 'Cancel' }).click();
  // search: partial text on name, company, designation, mandate
  await openMenu(page, 'Talent Pool');
  const search = page.getByLabel('Search candidates');
  for (const [q, name] of [[`${TA} asha`, 'Asha Kapoor'], ['tata proj', 'Asha Kapoor'], ['director fin', 'Asha Kapoor'], [`${T} vp oper`, 'Rahul Sharma'], [`${T} chief financial`, 'Rahul Sharma'], ['pune', 'Asha Kapoor']] as const) {
    await search.fill(q); await expect(page.getByRole('button', { name: new RegExp(`Open .*${name}`) }).first()).toBeVisible();
  }
  await search.fill(`${TA} zzzz`); await expect(page.getByText('No candidates match')).toBeVisible();
  await search.fill(T); await page.getByLabel('Source').selectOption('LinkedIn');
  await expect(page.getByRole('button', { name: /Rahul Sharma/ })).toBeVisible(); await expect(page.getByRole('button', { name: /Asha Kapoor/ })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/shots/talent.png', fullPage: true });
});

test('candidate lifecycle: stage change, reject needs a reason, drop is separate, history is append-only', async ({ page }) => {
  await openMenu(page, 'Talent Pool'); await page.getByLabel('Search candidates').fill(`${TA} Asha`);
  await page.getByRole('button', { name: new RegExp(`Open .*Asha Kapoor`) }).click();
  await page.getByRole('button', { name: 'Update status' }).click();
  await page.getByLabel('New status').selectOption({ label: 'Round 1' }); await page.getByLabel('Comment', { exact: true }).fill('Strong first round');
  await page.getByRole('button', { name: 'Record change' }).click();
  await expect(page.getByText('Strong first round').first()).toBeVisible();
  // reject: reason mandatory
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Record change' })).toBeDisabled();
  await page.getByLabel(/Rejection reason/).selectOption('Client rejection'); await page.getByLabel('Comment', { exact: true }).fill('HM not convinced');
  await page.getByRole('button', { name: 'Record change' }).click();
  await expect(page.getByText(/Rejected · Client rejection/)).toBeVisible();
  // reopen then drop (a different classification)
  await page.getByRole('button', { name: 'Reopen' }).click(); await page.getByLabel('New status').selectOption({ label: 'Round 2' }); await page.getByRole('button', { name: 'Record change' }).click();
  await page.getByRole('button', { name: 'Dropped out' }).click(); await page.getByLabel(/Reason the candidate dropped/).selectOption('Accepted another offer');
  await page.getByRole('button', { name: 'Record change' }).click();
  await expect(page.getByText(/Dropped · Accepted another offer/)).toBeVisible();
  const db = await dbClient();
  const { data: ck } = await db.from('candidates').select('id').like('name', `${TA} Asha%`).single();
  const { data: h } = await db.from('candidate_status_history').select('from_stage,to_stage,reason_type,reason,comment').eq('candidate_id', ck!.id).order('changed_at');
  const mine = h!.filter((x) => ['r1', 'rejected', 'r2', 'dropped'].includes(x.to_stage));
  expect(mine.map((x) => x.to_stage)).toEqual(['r1', 'rejected', 'r2', 'dropped']);
  expect(mine[1]).toMatchObject({ from_stage: 'r1', reason_type: 'rejection', reason: 'Client rejection', comment: 'HM not convinced' });
  expect(mine[3]).toMatchObject({ from_stage: 'r2', reason_type: 'drop', reason: 'Accepted another offer' });
  // history cannot be edited or deleted by the user
  const del = await db.from('candidate_status_history').delete().neq('id', '00000000-0000-0000-0000-000000000000').select('id'); expect(del.error !== null || (del.data ?? []).length === 0).toBe(true);
  await page.screenshot({ path: 'test-results/shots/candidate.png', fullPage: true });
  // Rahul: select -> offer with joining date soon -> shows in the joining tracker
  await openMenu(page, 'Talent Pool'); await page.getByLabel('Search candidates').fill(`${TA} Rahul`);
  await page.getByRole('button', { name: /Open .*Rahul Sharma/ }).click();
  await page.getByRole('button', { name: 'Select', exact: true }).click(); await page.getByRole('button', { name: 'Record change' }).click();
  await page.getByRole('button', { name: 'Update status' }).click(); await page.getByLabel('New status').selectOption({ label: 'Offered' });
  await page.getByLabel('Expected joining date').fill(new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)); await page.getByLabel('Offered CTC').fill('85 lakhs');
  await page.getByRole('button', { name: 'Record change' }).click();
  await expect(page.getByText(/Joining \d+ \w+/).first()).toBeVisible();
});

const CV = (n: string) => `src/domain/cv/fixtures/${n}`;
const cvInput = (page: import('@playwright/test').Page) => page.locator('input[type=file][aria-label="Upload a CV"]');
const discardOnConfirm = (page: import('@playwright/test').Page) => page.once('dialog', (d) => d.accept());

test('talent: Upload CV (right at the top) reads the PDF, fills the form, keeps a second phone and email, and stores the CV with the candidate', async ({ page }) => {
  await openMenu(page, 'Talent Pool');
  const upload = page.getByRole('button', { name: 'Upload CV' }); await expect(upload).toBeVisible();
  expect((await upload.boundingBox())!.y, 'the upload option is at the very start of the page').toBeLessThan(150);
  await expect(page.getByRole('region', { name: 'Add a candidate from a CV' })).toBeVisible();
  await cvInput(page).setInputFiles(CV('01-classic.pdf'));
  const dlg = page.getByRole('dialog'); await expect(dlg.getByText('read from the CV')).toBeVisible({ timeout: 30_000 });
  // what the CV says, in the six fields asked for
  await expect(dlg.getByLabel('Candidate name')).toHaveValue('Rahul Sharma'); await expect(dlg.getByLabel('Phone number', { exact: true })).toHaveValue('+91 98200 12345');
  await expect(dlg.getByLabel('Email ID', { exact: true })).toHaveValue('rahul.sharma@example.com'); await expect(dlg.getByLabel('Current company')).toHaveValue('ABC Industries Ltd');
  await expect(dlg.getByLabel('Current designation')).toHaveValue('Vice President - Operations'); await expect(dlg.getByLabel('Current location')).toHaveValue('Mumbai');
  await expect(dlg.getByText('01-classic.pdf')).toBeVisible(); await expect(dlg.getByText('saved with the candidate')).toBeVisible();
  // the optional second contacts are empty and not required…
  await expect(dlg.getByLabel('Second phone (optional)')).toHaveValue(''); await expect(dlg.getByLabel('Second email (optional)')).toHaveValue('');
  // …and refuse nonsense when given
  await dlg.getByLabel('Second phone (optional)').fill('call me'); await dlg.getByLabel('Second email (optional)').fill('not-an-email'); await dlg.getByRole('button', { name: /Confirm & add candidate|Save anyway/ }).click();
  await expect(dlg.getByText(/Use digits, spaces, dashes/)).toBeVisible(); await expect(dlg.getByText('That email address looks wrong.')).toBeVisible();
  await dlg.getByLabel('Second phone (optional)').fill('022 2555 0101'); await dlg.getByLabel('Second email (optional)').fill('rahul.s@home.example');
  await dlg.getByRole('button', { name: /Confirm & add candidate/ }).click();
  if (await page.getByText(/Possible duplicate/).isVisible().catch(() => false)) await page.getByRole('button', { name: 'Save anyway' }).click();
  await expect(page).toHaveURL(/\/talent\/[0-9a-f-]{36}/, { timeout: 30_000 });
  // profile: every number and address is one click from a call, a chat or an email
  await expect(page.getByRole('heading', { name: 'Rahul Sharma' })).toBeVisible();
  const call = page.getByRole('link', { name: 'Call Rahul Sharma on +91 98200 12345' }); await expect(call).toHaveAttribute('href', 'tel:+919820012345');
  const wa = page.getByRole('link', { name: 'WhatsApp Rahul Sharma on +91 98200 12345' }); await expect(wa).toHaveAttribute('href', 'https://wa.me/919820012345'); await expect(wa).toHaveAttribute('target', '_blank'); await expect(wa).toHaveAttribute('rel', /noopener/);
  await expect(page.getByRole('link', { name: 'Send Rahul Sharma an SMS' }).first()).toHaveAttribute('href', 'sms:+919820012345');
  await expect(page.getByRole('link', { name: 'Call Rahul Sharma on 022 2555 0101' })).toHaveAttribute('href', 'tel:+912225550101'); // a number typed without a country code gets the default one
  await expect(page.getByRole('link', { name: 'Email Rahul Sharma at rahul.sharma@example.com' })).toHaveAttribute('href', 'mailto:rahul.sharma@example.com');
  await expect(page.getByRole('link', { name: 'Email Rahul Sharma at rahul.s@home.example' })).toHaveAttribute('href', 'mailto:rahul.s@home.example');
  await expect(page.getByText('Second phone')).toBeVisible(); await expect(page.getByText('Second email')).toBeVisible();
  // the CV is on file even though no mandate is linked yet
  await page.getByRole('tab', { name: /Documents/ }).click(); await expect(page.getByText('01-classic.pdf')).toBeVisible();
  const db = await dbClient(); const { data: cand } = await db.from('candidates').select('id,phone,phone2,email,email2,current_company,designation,current_location').eq('email', 'rahul.sharma@example.com').single();
  expect(cand).toMatchObject({ phone: '+91 98200 12345', phone2: '022 2555 0101', email2: 'rahul.s@home.example', current_company: 'ABC Industries Ltd', designation: 'Vice President - Operations', current_location: 'Mumbai' });
  const { data: files } = await db.from('candidate_files').select('mandate_id,file_name,path,size,mime').eq('candidate_id', cand!.id); expect(files).toHaveLength(1);
  expect(files![0]).toMatchObject({ mandate_id: null, file_name: '01-classic.pdf', mime: 'application/pdf' }); expect(files![0].size).toBeGreaterThan(1000);
  const signed = await db.storage.from('cvs').createSignedUrl(files![0].path, 60); expect(signed.error, 'the file really is in storage').toBeNull();
  await page.screenshot({ path: 'test-results/shots/candidate-contact-actions.png', fullPage: false });
  // search finds the person by the SECOND number (any formatting) and the second email
  await openMenu(page, 'Talent Pool');
  for (const q of ['02225550101', '022-2555 0101', 'rahul.s@home', '9820012345', '+91 98200 12345']) {
    await page.getByLabel('Search candidates').fill(q); await expect(page.getByRole('button', { name: 'Open Rahul Sharma' }), `search "${q}"`).toBeVisible({ timeout: 15_000 });
  }
  await page.getByLabel('Search candidates').fill('9820012346'); await expect(page.getByText('No candidates match')).toBeVisible(); // one digit off finds nobody
});

test('talent: Word and old .doc CVs are read too; a scan or a wrong file type is handled in plain words', async ({ page }) => {
  await openMenu(page, 'Talent Pool');
  const dlg = page.getByRole('dialog');
  // .docx with a two-column layout and TWO numbers / TWO emails → both second contacts are picked up
  await cvInput(page).setInputFiles(CV('02-sidebar.docx')); await expect(dlg.getByText('read from the CV')).toBeVisible({ timeout: 30_000 });
  await expect(dlg.getByLabel('Candidate name')).toHaveValue('Priya Menon'); await expect(dlg.getByLabel('Phone number', { exact: true })).toHaveValue('98765 43210'); await expect(dlg.getByLabel('Second phone (optional)')).toHaveValue('022 2555 0101');
  await expect(dlg.getByLabel('Email ID', { exact: true })).toHaveValue('priya.menon@example.com'); await expect(dlg.getByLabel('Second email (optional)')).toHaveValue('priya.m@home.example');
  await expect(dlg.getByLabel('Current company')).toHaveValue('Tata Projects Limited'); await expect(dlg.getByLabel('Current designation')).toHaveValue('Director - Procurement'); await expect(dlg.getByLabel('Current location')).toHaveValue('Chennai');
  discardOnConfirm(page); await dlg.getByRole('button', { name: 'Cancel' }).click(); await expect(dlg).toHaveCount(0);
  // old binary .doc
  await cvInput(page).setInputFiles(CV('11-old-doc-format.doc')); await expect(dlg.getByText('read from the CV')).toBeVisible({ timeout: 30_000 });
  await expect(dlg.getByLabel('Candidate name')).toHaveValue('Suresh Pillai'); await expect(dlg.getByLabel('Current company')).toHaveValue('Cochin Marine Services Ltd'); await expect(dlg.getByLabel('Current location')).toHaveValue('Kochi');
  discardOnConfirm(page); await dlg.getByRole('button', { name: 'Cancel' }).click(); await expect(dlg).toHaveCount(0);
  // a CV with no job marked "Present" is flagged for checking rather than trusted
  // a scanned CV has no text: an empty form opens with the file attached and a plain explanation
  await cvInput(page).setInputFiles(CV('09-scanned.pdf')); await expect(dlg.getByText(/looks like a scan or a photo/)).toBeVisible({ timeout: 30_000 });
  await expect(dlg.getByLabel('Candidate name')).toHaveValue(''); await expect(dlg.getByText('09-scanned.pdf')).toBeVisible();
  discardOnConfirm(page); await dlg.getByRole('button', { name: 'Cancel' }).click(); await expect(dlg).toHaveCount(0);
  // the wrong kind of file never opens a form
  await cvInput(page).setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }); await expect(page.getByText(/Only PDF and Word documents/)).toBeVisible(); await expect(dlg).toHaveCount(0);
});

test('talent: several CVs at once — read on the device, one card each; duplicates are held back; scroll, fix and Save; the CV is stored with each', async ({ page }) => {
  const db = await dbClient(); const uid = (await db.auth.getUser()).data.user!.id;
  if (((await db.from('candidates').select('id').eq('email', 'rahul.sharma@example.com')).data ?? []).length === 0) await db.rpc('slate_save_candidate', { p: { name: `${TA} Rahul Existing`, email: 'rahul.sharma@example.com', phone: '+91 98200 12345' } });
  const mand = await mkMandate(db, `${T} Bulk Target`);
  await page.goto('/talent'); const dlg = page.getByRole('dialog');
  const docx = readFileSync(CV('02-sidebar.docx'));
  const payload = (n: string) => ({ name: n, mimeType: n.endsWith('.pdf') ? 'application/pdf' : n.endsWith('.docx') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/msword', buffer: readFileSync(CV(n)) });
  await cvInput(page).setInputFiles([payload('01-classic.pdf'), payload('02-sidebar.docx'), payload('11-old-doc-format.doc'), payload('09-scanned.pdf'),
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a cv') }, { name: 'priya-copy.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx }]);
  await expect(dlg.getByRole('heading', { name: 'Add candidates from 6 CVs' })).toBeVisible();
  const status = dlg.locator('.modal-f [role=status]'); await expect(status).not.toContainText('Reading', { timeout: 60_000 });
  const card = (name: string) => dlg.getByRole('region', { name: new RegExp(`CV \\d+: ${name.replace('.', '\\.')}`) });
  // each CV became a card, filled in from the file
  await expect(card('02-sidebar.docx').getByLabel('Candidate name')).toHaveValue('Priya Menon'); await expect(card('02-sidebar.docx').getByLabel('Current company')).toHaveValue('Tata Projects Limited');
  await expect(card('02-sidebar.docx').getByLabel('Phone number', { exact: true })).toHaveValue('98765 43210'); await expect(card('02-sidebar.docx').getByLabel('Second email (optional)')).toHaveValue('priya.m@home.example');
  await expect(card('11-old-doc-format.doc').getByLabel('Candidate name')).toHaveValue('Suresh Pillai'); await expect(card('11-old-doc-format.doc').getByLabel('Current location')).toHaveValue('Kochi');
  await expect(card('01-classic.pdf').getByLabel('Candidate name')).toHaveValue('Rahul Sharma');
  // problem files are explained in plain words, never silently dropped
  await expect(card('notes.txt')).toContainText(/Only PDF and Word documents/); await expect(card('notes.txt').getByText('Can’t use this file')).toBeVisible();
  await expect(card('09-scanned.pdf')).toContainText(/looks like a scan or a photo/); await expect(card('09-scanned.pdf').getByLabel('Candidate name')).toHaveValue('');
  // already in the pool → held back until you decide
  await expect(card('01-classic.pdf').getByText('Possible duplicate').first()).toBeVisible(); await expect(card('01-classic.pdf')).toContainText('has the same'); await expect(card('01-classic.pdf').getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  // the same person twice in one batch → the second is held back
  await expect(card('priya-copy.docx')).toContainText('the same person as CV “02-sidebar.docx”'); await expect(card('priya-copy.docx').getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.screenshot({ path: 'test-results/shots/bulk-cv.png', fullPage: false });
  // shared choices apply to everyone saved
  const picker = dlg.getByRole('combobox', { name: /Add all of them to a mandate/ }); await picker.click(); await picker.fill(`${T} Bulk Target`); await dlg.getByRole('option', { name: new RegExp(`${T} Bulk Target`) }).click();
  // names carry the run marker so the test data is easy to recognise and remove
  await card('02-sidebar.docx').getByLabel('Candidate name').fill(`${TA} Priya Menon`); await card('11-old-doc-format.doc').getByLabel('Candidate name').fill(`${TA} Suresh Pillai`);
  // their numbers (also on a person saved by an earlier test in this run) would rightly be held as duplicates — clear them so the test is about saving
  for (const f of ['02-sidebar.docx', '11-old-doc-format.doc']) { await card(f).getByLabel('Phone number', { exact: true }).fill(''); await card(f).getByLabel('Second phone (optional)').fill(''); }
  // Save on one card
  await card('02-sidebar.docx').getByRole('button', { name: 'Save', exact: true }).click(); await expect(dlg.locator('.bulk-card.saved')).toHaveCount(1); await expect(dlg.locator('.bulk-card.saved')).toContainText(`${TA} Priya Menon`);
  // the copy and the existing Rahul are skipped; a scanned CV needs its details typed — Save all stays honest about it
  await card('priya-copy.docx').getByRole('button', { name: 'Skip priya-copy.docx' }).click(); await card('01-classic.pdf').getByRole('button', { name: 'Skip 01-classic.pdf' }).click();
  await dlg.getByRole('button', { name: /^Save all/ }).click(); await expect(card('09-scanned.pdf').getByText('Enter the candidate\'s name.')).toBeVisible(); // held, with the reason
  await expect(dlg.locator('.bulk-card.saved')).toHaveCount(2); // Suresh went through
  await card('09-scanned.pdf').getByLabel('Candidate name').fill(`${TA} Scanned Person`); await card('09-scanned.pdf').getByLabel('Phone number', { exact: true }).fill('+91 90000 11122');
  await dlg.getByRole('button', { name: /^Save all/ }).click(); await expect(dlg.locator('.bulk-card.saved')).toHaveCount(3);
  await expect(status).toContainText('3 saved'); await expect(dlg.getByRole('button', { name: 'Done' })).toBeVisible();
  // what was stored: three people, each with the CV file (really in storage), all on the chosen mandate, nothing extra for the skipped ones
  for (const [nm, file] of [[`${TA} Priya Menon`, '02-sidebar.docx'], [`${TA} Suresh Pillai`, '11-old-doc-format.doc'], [`${TA} Scanned Person`, '09-scanned.pdf']]) {
    const { data: c } = await db.from('candidates').select('id,phone').eq('name', nm).single(); expect(c, nm).toBeTruthy();
    const { data: files } = await db.from('candidate_files').select('file_name,path,mandate_id').eq('candidate_id', c!.id); expect(files, `${nm} has its CV`).toHaveLength(1); expect(files![0]).toMatchObject({ file_name: file, mandate_id: mand });
    expect(await inStorage(db, 'cvs', files![0].path), `${file} is in storage`).toBe(true); expect((await db.from('candidate_mandates').select('mandate_id').eq('candidate_id', c!.id)).data).toEqual([{ mandate_id: mand }]);
  }
  expect((await db.from('candidates').select('id').eq('email', 'priya.menon@example.com')).data, 'the skipped copy did not create a second Priya').toHaveLength(1);
  expect((await db.from('candidates').select('id').eq('email', 'rahul.sharma@example.com')).data, 'the existing Rahul was not duplicated').toHaveLength(1);
  void uid;
  await dlg.getByRole('button', { name: 'Done' }).click(); await expect(dlg).toHaveCount(0);
  await page.getByLabel('Search candidates').fill(`${TA} Suresh`); await expect(page.getByRole('button', { name: /Open .*Suresh Pillai/ })).toBeVisible();
});

const FIT = (n: string) => ({ name: n, mimeType: n.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync(`src/domain/scoring/files/${n}`) });
const pct = async (loc: import('@playwright/test').Locator) => Number((await loc.first().innerText()).replace(/[^0-9]/g, ''));

test('fit: a CV is scored against the job description on upload — ranked as a percentage, five reasons, the approach, screening questions and what to probe; the JD changing re-scores; nothing leaves the device', async ({ page }) => {
  test.setTimeout(240_000);
  const db = await dbClient(); const seen = new Set<string>(); page.on('request', (r) => { try { seen.add(new URL(r.url()).host); } catch { /* data: urls */ } });
  const mid = await (async () => { const { data, error } = await db.rpc('slate_save_mandate', { p: { title: 'Chief Financial Officer', company: `${T} FitCo`, location: 'Mumbai', level: 'CXO / C-suite', budget: '2.5 crore' } }); expect(error).toBeNull(); return data as string; })();
  // 1 — no JD yet: the page says what to do
  await page.goto(`/mandates/${mid}`); await expect(page.getByText('No JD uploaded')).toBeVisible();
  // 2 — upload the JD (read on this device)
  await page.locator('input[type=file][aria-label="Upload the job description"]').setInputFiles(FIT('jd-cfo.pdf')); await expect(page.getByText('JD uploaded', { exact: true })).toBeVisible();
  const jdRow = (await db.from('mandate_documents').select('id').eq('mandate_id', mid).eq('is_current', true).single()).data!;
  await expect.poll(async () => ((await db.from('mandate_document_text').select('body').eq('doc_id', jdRow.id)).data ?? []).length, { message: 'the JD text was saved' }).toBe(1);
  // 3 — bulk-upload four CVs to this mandate; each is scored the moment it is saved
  await page.goto('/talent'); const dlg = page.getByRole('dialog');
  await cvInput(page).setInputFiles([FIT('cv-cfo-strong.pdf'), FIT('cv-cfo-good.docx'), FIT('cv-cfo-partial.pdf'), FIT('cv-dev.pdf')]);
  await expect(dlg.getByRole('heading', { name: 'Add candidates from 4 CVs' })).toBeVisible(); await expect(dlg.locator('.modal-f [role=status]')).not.toContainText('Reading', { timeout: 60_000 });
  const lo = T.toLowerCase(); const who: [string, string, string][] = [['cv-cfo-strong.pdf', 'Rajiv', 'a'], ['cv-cfo-good.docx', 'Anita', 'b'], ['cv-cfo-partial.pdf', 'Vikram', 'c'], ['cv-dev.pdf', 'Karthik', 'd']];
  const card = (f: string) => dlg.getByRole('region', { name: new RegExp(`CV \\d+: ${f.replace('.', '\\.')}`) });
  for (const [f, nm, k] of who) { await card(f).getByLabel('Candidate name').fill(`${TA} ${nm}`); await card(f).getByLabel('Email ID', { exact: true }).fill(`${lo}.${k}@example.com`); await card(f).getByLabel('Phone number', { exact: true }).fill(''); }
  const picker = dlg.getByRole('combobox', { name: /Add all of them to a mandate/ }); await picker.click(); await picker.fill(`Chief Financial Officer`); await dlg.getByRole('option', { name: new RegExp(`Chief Financial Officer.*${T} FitCo`) }).click();
  await dlg.getByRole('button', { name: /^Save all/ }).click(); await expect(dlg.locator('.bulk-card.saved .fit')).toHaveCount(4, { timeout: 90_000 });
  const saved = dlg.locator('.bulk-card.saved'); const got: Record<string, number> = {};
  for (const [, nm] of who) got[nm] = await pct(saved.filter({ hasText: `${TA} ${nm}` }).locator('.fit'));
  expect(got.Rajiv, 'the strong CV').toBeGreaterThanOrEqual(80); expect(got.Rajiv).toBeGreaterThan(got.Anita); expect(got.Anita).toBeGreaterThan(got.Vikram); expect(got.Vikram).toBeGreaterThan(got.Karthik); expect(got.Karthik, 'a software engineer for a CFO job').toBeLessThan(35);
  await page.screenshot({ path: 'test-results/shots/fit-bulk.png', fullPage: false }); await dlg.getByRole('button', { name: 'Done' }).click();
  // 4 — the mandate page ranks them by percentage
  await page.goto(`/mandates/${mid}`); const rows = page.locator('table.t tbody tr'); await expect(rows).toHaveCount(4);
  await expect(page.getByText(/Ranked by fit with/)).toBeVisible();
  const order = await rows.locator('td:first-child').allInnerTexts(); expect(order.map((t) => t.replace(/#\d\s*/, '').trim())).toEqual([`${TA} Rajiv`, `${TA} Anita`, `${TA} Vikram`, `${TA} Karthik`]); expect(order[0]).toMatch(/#1/);
  await rows.first().getByRole('button', { name: /Fit: \d+%/ }).click();
  const drawer = page.getByRole('dialog'); await expect(drawer.getByRole('heading', { name: /Fit — .*Rajiv/ })).toBeVisible();
  await expect(drawer.locator('.fit-reasons li')).toHaveCount(5); await expect(drawer.getByRole('heading', { name: /Why this score/ })).toBeVisible();
  const prof = drawer.getByRole('region', { name: 'Profile read' }); await expect(prof, 'what kind of profile, read from the CV').toContainText('Functional head'); await expect(prof).toContainText('Steady career'); await expect(prof).toContainText(/owns the function/); await expect(prof.getByText('What this is based on')).toBeVisible();
  await expect(drawer.getByRole('heading', { name: 'Suggested approach' })).toBeVisible(); expect(await drawer.locator('section[aria-label="Suggested approach"] li').count()).toBeGreaterThanOrEqual(2);
  const qn = await drawer.locator('section[aria-label="Screening questions"] li').count(); expect(qn).toBeGreaterThanOrEqual(5); expect(qn).toBeLessThanOrEqual(10);
  await expect(drawer.getByRole('heading', { name: /Probe — missing or unclear/ })).toBeVisible(); await expect(drawer.getByRole('button', { name: /Copy the whole screening sheet/ })).toBeVisible();
  await expect(drawer.getByText(/not sent to any AI service/)).toBeVisible(); await page.screenshot({ path: 'test-results/shots/fit-report.png', fullPage: false });
  await page.keyboard.press('Escape');
  // the weak one explains itself too, and its approach says not to proceed
  await rows.last().getByRole('button', { name: /Fit: \d+%/ }).click(); await expect(page.getByRole('dialog').locator('section[aria-label="Suggested approach"]')).toContainText('Do not put this CV forward'); await expect(page.getByRole('dialog').getByRole('region', { name: 'Profile read' })).toContainText('Technical specialist'); await page.keyboard.press('Escape');
  // 5 — on the profile: the "Fit & screening" tab
  await rows.first().click(); await expect(page).toHaveURL(/\/talent\//); await page.getByRole('tab', { name: 'Fit & screening' }).click(); await expect(page.locator('.fit-reasons li')).toHaveCount(5); await expect(page.getByText(/Questions to ask when you speak to/)).toBeVisible(); await expect(page.getByRole('region', { name: 'Profile read' })).toContainText('Functional head');
  // 5b — a CV with several short stints is highlighted (the read comes from the stored CV text, so changing that text for a moment shows it; the text is put back straight after)
  { const rid = (await db.from('candidates').select('id').like('name', `${TA} Rajiv`).single()).data!.id; const fid = (await db.from('candidate_scores').select('cv_file_id').eq('candidate_id', rid).eq('mandate_id', mid).single()).data!.cv_file_id as string;
    const orig = (await db.from('candidate_file_text').select('body').eq('file_id', fid).single()).data!.body as string;
    const hop = `Priya Nair\nSenior Manager – Finance\n\nExperience\nSenior Manager – Finance, Alpha Ltd, Mumbai — Mar 2026 – Present\nManager – Finance, Beta Ltd — Aug 2025 – Feb 2026\nManager – Accounts, Gamma Ltd — Feb 2024 – Apr 2025\nAssistant Manager, Delta Ltd — Mar 2023 – Dec 2023\nExecutive – Accounts, Epsilon Ltd — Jun 2021 – Feb 2023\nExecutive, Zeta Ltd — Jan 2019 – May 2021\n\nSkills: budgeting, audit, treasury, financial reporting. ${'Led month-end close and reporting with measurable savings. '.repeat(12)}`;
    try { await db.from('candidate_file_text').update({ body: hop }).eq('file_id', fid); await page.reload(); await page.getByRole('tab', { name: 'Fit & screening' }).click(); const pr = page.getByRole('region', { name: 'Profile read' });
      await expect(pr.getByRole('note'), 'job changes are highlighted').toContainText('Frequent job changes', { timeout: 30_000 }); await expect(pr.getByRole('note')).toContainText(/under a year and a half/); await expect(pr.getByRole('note')).toContainText('Aug 2025 – Feb 2026 (7 months)'); await expect(pr.getByRole('note')).toContainText(/promotions inside one employer/); await expect(pr).toContainText('Functional leader');
      await page.screenshot({ path: 'test-results/shots/profile-read-hopper.png', fullPage: false });
    } finally { await db.from('candidate_file_text').update({ body: orig }).eq('file_id', fid); } }
  // 6 — what was stored
  const { data: sc } = await db.from('candidate_scores').select('score,band,engine,inputs_key,result').eq('mandate_id', mid); expect(sc).toHaveLength(4); for (const r of sc!) { expect(r.engine).toBe('fit-5'); expect(r.inputs_key).toBeTruthy(); expect((r.result as { reasons: unknown[] }).reasons).toHaveLength(5); }
  // 7 — the mandate becomes a software role: replace the JD, and everyone is re-scored against it — the ranking turns over
  await db.from('mandates').update({ title: 'Senior Backend Engineer', location: 'Bengaluru', level: 'Senior Manager', budget: '60 lakhs' }).eq('id', mid);
  await page.goto(`/mandates/${mid}`); await expect(page.getByText('jd-cfo.pdf').first()).toBeVisible(); await expect(page.getByText(/have a fit score that is out of date/)).toBeVisible(); // the mandate's title and location changed, so the old scores say so
  await page.locator('input[type=file][aria-label="Upload the job description"]').setInputFiles(FIT('jd-dev.pdf')); await expect(page.getByRole('dialog')).toContainText('Replace the job description?'); await page.getByRole('dialog').getByRole('button', { name: 'Replace' }).click();
  await expect(page.getByText('JD replaced')).toBeVisible(); await expect(page.getByText(/Scored 4 candidates/)).toBeVisible({ timeout: 60_000 });
  await expect(rows.first().locator('td:first-child')).toContainText(`${TA} Karthik`); const order2 = await rows.locator('td:first-child').allInnerTexts(); expect(order2[0]).toContain(`${TA} Karthik`);
  expect(await pct(rows.first().locator('.fit'))).toBeGreaterThanOrEqual(70); expect(await pct(rows.last().locator('.fit'))).toBeLessThan(40);
  // 8 — change a detail the score uses: it is marked out of date and one click brings it back
  await db.from('candidates').update({ current_location: 'Delhi', designation: 'Software Architect' }).like('name', `${TA} Karthik`); await page.reload();
  await expect(page.getByText(/have a fit score that is out of date/)).toBeVisible(); await expect(rows.first().locator('.fit')).toContainText('*');
  await page.getByRole('button', { name: 'Score now' }).click(); await expect(page.getByText(/Scored 1 candidate/)).toBeVisible({ timeout: 60_000 }); await expect(page.getByText(/have a fit score that is out of date/)).toHaveCount(0);
  // 9 — privacy: the CV and JD text only ever went to the app and its own database — no third-party host was contacted
  const allowed = new Set([new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4175').host, new URL(process.env.VITE_SUPABASE_URL ?? 'http://x').host, 'vercel.live']); // vercel.live is Vercel's own preview-only toolbar: it is never loaded on the production address
  expect([...seen].filter((h) => !allowed.has(h)), 'hosts contacted').toEqual([]);
  expect(((await db.from('audit_log').select('id').like('changes', '%Chartered Accountant%')).data ?? []).length, 'no CV text in the audit log').toBe(0);
});

test('mandate page: upload CVs right there (the mandate carries through), update a status without leaving, add what the hiring manager also wants, and record what you found on the call — the score follows', async ({ page }) => {
  test.setTimeout(300_000);
  const db = await dbClient(); const lo = T.toLowerCase(); const TM = TA + "M"; // its own people: the fit test above also has a Rajiv, an Anita, a Vikram and a Karthik
  const { data: mid, error } = await db.rpc('slate_save_mandate', { p: { title: 'Chief Financial Officer', company: `${T} PageCo`, location: 'Mumbai', level: 'CXO / C-suite', budget: '2.5 crore' } }); expect(error).toBeNull();
  const cv = page.locator('input[type=file][aria-label="Upload a CV"]'); const jdIn = page.locator('input[type=file][aria-label="Upload the job description"]'); const dlg = page.getByRole('dialog');
  await page.goto(`/mandates/${mid}`); await expect(page.getByRole('button', { name: 'Upload CVs' }).first()).toBeVisible(); await jdIn.setInputFiles(FIT('jd-cfo.pdf')); await expect(page.getByText('JD uploaded', { exact: true })).toBeVisible();
  const rows = page.locator('table.t tbody tr'); const url = page.url();
  // 1 — one CV: the form opens filled in, with THIS mandate already chosen; saving keeps you on the mandate page
  await cv.setInputFiles(FIT('cv-cfo-partial.pdf')); await expect(dlg.getByText('read from the CV')).toBeVisible({ timeout: 30_000 });
  await expect(dlg.getByLabel('Candidate name')).toHaveValue('Vikram Joshi'); await expect(dlg.getByRole('combobox', { name: /Associated mandate/ })).toHaveValue(/Chief Financial Officer/);
  await dlg.getByLabel('Candidate name').fill(`${TM} Vikram`); await dlg.getByLabel('Phone number', { exact: true }).fill(''); await dlg.getByLabel('Email ID', { exact: true }).fill(`${lo}.v@example.com`); await dlg.getByRole('button', { name: /Confirm & add candidate/ }).click();
  await expect(page.getByText('Candidate added to this mandate')).toBeVisible({ timeout: 60_000 }); expect(page.url(), 'still on the mandate').toBe(url); await expect(rows).toHaveCount(1); await expect(rows.first().locator('.fit')).toContainText('%');
  // 2 — several CVs: the queue starts with the mandate chosen
  await cv.setInputFiles([FIT('cv-cfo-strong.pdf'), FIT('cv-dev.pdf')]); await expect(dlg.getByRole('heading', { name: 'Add candidates from 2 CVs' })).toBeVisible(); await expect(dlg.locator('.modal-f [role=status]')).not.toContainText('Reading', { timeout: 60_000 });
  await expect(dlg.getByRole('combobox', { name: /Add all of them to a mandate/ })).toHaveValue(/Chief Financial Officer/);
  const card = (f: string) => dlg.getByRole('region', { name: new RegExp(`CV \\d+: ${f.replace('.', '\\.')}`) });
  for (const [f, nm, k] of [['cv-cfo-strong.pdf', 'Rajiv', 'r'], ['cv-dev.pdf', 'Karthik', 'k']]) { await card(f).getByLabel('Candidate name').fill(`${TM} ${nm}`); await card(f).getByLabel('Email ID', { exact: true }).fill(`${lo}.${k}@example.com`); await card(f).getByLabel('Phone number', { exact: true }).fill(''); }
  await dlg.getByRole('button', { name: /^Save all/ }).click(); await expect(dlg.locator('.bulk-card.saved .fit')).toHaveCount(2, { timeout: 90_000 }); await dlg.getByRole('button', { name: 'Done' }).click(); await expect(rows).toHaveCount(3);
  // 3 — "Add candidate" also takes a CV, with this mandate chosen
  await page.getByRole('button', { name: 'Add candidate' }).click(); await expect(dlg.getByRole('combobox', { name: /Associated mandate/ })).toHaveValue(/Chief Financial Officer/); await expect(dlg.getByRole('region', { name: 'Fill the form from a CV' })).toBeVisible();
  await dlg.locator('input[type=file][aria-label="Upload a CV to fill this form"]').setInputFiles(FIT('cv-cfo-good.docx')); await expect(dlg.getByLabel('Candidate name')).toHaveValue('Anita Deshpande', { timeout: 30_000 }); await expect(dlg.getByText('cv-cfo-good.docx')).toBeVisible();
  await dlg.getByLabel('Candidate name').fill(`${TM} Anita`); await dlg.getByLabel('Phone number', { exact: true }).fill(''); await dlg.getByLabel('Email ID', { exact: true }).fill(`${lo}.an@example.com`); await dlg.getByRole('button', { name: /Confirm & add candidate/ }).click();
  await expect(rows).toHaveCount(4, { timeout: 60_000 }); expect(page.url()).toBe(url);
  const { data: cm } = await db.from('candidate_mandates').select('candidate_id,mandate_id').eq('mandate_id', mid); expect(cm).toHaveLength(4);
  // 4 — the status changes right in the table (a reason is required to reject), and the history records it
  const vik = rows.filter({ hasText: `${TM} Vikram` }); await vik.getByRole('button', { name: /Update status of/ }).click(); await expect(dlg).toContainText(`Update status — ${TM} Vikram`);
  await dlg.getByLabel('New status').selectOption({ label: 'Rejected' }); await expect(dlg.getByRole('button', { name: 'Record change' })).toBeDisabled(); await dlg.getByLabel(/Rejection reason/).selectOption('Client rejection'); await dlg.getByLabel('Comment', { exact: true }).fill('Not senior enough'); await dlg.getByRole('button', { name: 'Record change' }).click();
  await expect(page.getByText('Status recorded')).toBeVisible(); await expect(vik.getByText('rejected', { exact: true })).toBeVisible(); expect(page.url()).toBe(url);
  // ranking by fit takes the decision into account: the candidate who was just turned down drops to the bottom, whatever the score
  await expect(rows.last()).toContainText(`${TM} Vikram`); await expect(vik).toContainText('Client rejection');
  const vid = (await db.from('candidates').select('id').like('name', `${TM} Vikram`).single()).data!.id;
  expect((await db.from('candidate_mandates').select('status').eq('candidate_id', vid).eq('mandate_id', mid).single()).data!.status).toBe('rejected');
  expect((await db.from('candidate_status_history').select('reason').eq('candidate_id', vid).eq('to_stage', 'rejected')).data![0].reason).toBe('Client rejection');
  // 5 — what the hiring manager also wants: a dialog on the mandate, counted in everyone's score
  const rajiv = rows.filter({ hasText: `${TM} Rajiv` }); await expect(rajiv.locator('.fit')).toContainText('%'); const before = Number((await rajiv.locator('.fit').innerText()).replace(/\D/g, ''));
  await expect(page.getByText(/Nothing beyond the job description yet/)).toBeVisible(); await page.getByRole('button', { name: 'Add', exact: true }).first().click(); await expect(dlg.getByRole('heading', { name: 'What else to look for in the CVs' })).toBeVisible();
  await dlg.getByLabel('Criterion 1', { exact: true }).fill('Middle East expansion'); await dlg.getByLabel('How much criterion 1 matters').selectOption('must'); await dlg.getByRole('button', { name: 'Add another' }).click(); await dlg.getByLabel('Criterion 2', { exact: true }).fill('IFRS'); await dlg.getByLabel('How much criterion 2 matters').selectOption('important');
  await page.screenshot({ path: 'test-results/shots/criteria-dialog.png', fullPage: false }); await dlg.getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByText(/Scored \d+ candidate/)).toBeVisible({ timeout: 90_000 });
  expect((await db.from('mandate_criteria').select('text,importance').eq('mandate_id', mid).order('position')).data).toEqual([{ text: 'Middle East expansion', importance: 'must' }, { text: 'IFRS', importance: 'important' }]);
  await expect(page.locator('.crit-chips')).toContainText('Middle East expansion'); await expect.poll(async () => Number((await rajiv.locator('.fit').innerText()).replace(/\D/g, '')), { message: 'a missing must-have lowers the score' }).toBeLessThan(before);
  // 6 — the report shows the criteria and turns the gap into a question; record the answer from the call and the score rises
  await rajiv.locator('button.fit').click(); const drawer = page.getByRole('dialog'); await expect(drawer.getByRole('region', { name: 'Your extra criteria' })).toContainText('Middle East expansion'); await expect(drawer.getByRole('region', { name: 'Your extra criteria' })).toContainText('not shown in the CV');
  await expect(drawer.getByText(/The hiring manager also wants Middle East expansion/)).toBeVisible(); const lowered = Number((await drawer.getByLabel(/^Fit \d+ percent/).innerText()).replace(/\D/g, ''));
  await drawer.getByRole('button', { name: 'Record what you found on Middle East expansion' }).click(); await drawer.getByLabel('What the candidate said').fill('Ran the GCC business for three years');
  // there is no score to pick: only the words you write
  await expect(drawer.getByLabel('So, does the candidate have it?')).toHaveCount(0); await expect(drawer.getByText(/You do not give a score/)).toBeVisible(); await expect(drawer.getByRole('button', { name: 'Save and re-score' })).toBeEnabled();
  await page.screenshot({ path: 'test-results/shots/finding-open.png', fullPage: false }); await drawer.getByRole('button', { name: 'Save and re-score' }).click();
  await expect(page.getByText(/Saved — the score is now \d+% \(was \d+%\)/)).toBeVisible({ timeout: 60_000 }); await expect(drawer.getByText(/Your findings moved this score/)).toBeVisible();
  const raised = Number((await drawer.getByLabel(/^Fit \d+ percent/).innerText()).replace(/\D/g, '')); expect(raised, 'confirming the gap raises the score').toBeGreaterThan(lowered);
  await expect(drawer.getByRole('region', { name: 'Your extra criteria' })).toContainText('in your call notes'); await expect(drawer.locator('.fit-reasons li.call').first()).toContainText('Your call: Middle East expansion'); await expect(drawer.locator('.fit-reasons li.call').first()).toContainText('Read as: counts as having');
  const rid = (await db.from('candidates').select('id').like('name', `${TM} Rajiv`).single()).data!.id; const f1 = (await db.from('screening_findings').select('key,verdict,answer,kind').eq('candidate_id', rid)).data!; expect(f1).toEqual([{ key: 'skill:middle east expansion', verdict: 'confirmed', answer: 'Ran the GCC business for three years', kind: 'skill' }]); // the verdict was written by the tool from the words
  // a remark about something the job does not ask for (notice period) is kept as a note: there are no points to give, so the score stays
  await drawer.getByRole('button', { name: /Record what you found on .*notice period/i }).first().click(); await expect(drawer.getByLabel('What does this do to your view of the candidate?')).toHaveCount(0); await drawer.getByLabel('What the candidate said').fill('Can join in 30 days'); await drawer.getByRole('button', { name: 'Save and re-score' }).click();
  await expect(page.getByText(/Saved — the score (is now|stays)/)).toBeVisible({ timeout: 60_000 }); await expect(drawer.locator('.fit-moved')).toContainText('Notice period'); await expect(drawer.getByText(/does not change the score/).first()).toBeVisible(); await expect(drawer.locator('.ans.open')).toHaveCount(0); // the saved box has closed (on a slower network the toast can show first)
  // removing a finding takes its effect away again
  await drawer.getByRole('button', { name: /Change your finding on Middle East expansion/ }).click(); await drawer.getByRole('button', { name: 'Remove my finding' }).click(); await expect(page.getByText(/Finding removed/)).toBeVisible({ timeout: 60_000 });
  expect((await db.from('screening_findings').select('key').eq('candidate_id', rid)).data!.map((x) => x.key)).not.toContain('skill:middle east expansion');
  await page.keyboard.press('Escape');
  // 7 — the same findings are on the candidate's profile
  await rajiv.click(); await expect(page).toHaveURL(/\/talent\//); await page.getByRole('tab', { name: 'Fit & screening' }).click(); await expect(page.locator('.fit-moved')).toContainText('Notice period'); await expect(page.getByText('Can join in 30 days').first()).toBeVisible();
});

test('level comes from the job title: the dashboard "Hiring level" box reads the titles, the Mandates page and Settings no longer have a level to pick — and nothing stored is changed', async ({ page }) => {
  const db = await dbClient();
  // a mandate with a stored level that disagrees with its title: the title wins on screen, the stored value stays in the database
  const { data: mid } = await db.rpc('slate_save_mandate', { p: { title: 'VP - Lvl Probe', company: `${T} LvlCo`, location: 'Pune', level: 'CXO / C-suite' } });
  const { data: m1 } = await db.from('mandates').select('level').eq('id', mid).single(); expect(m1!.level).toBe('CXO / C-suite');
  await seedDashboard(db); await page.goto('/'); await expect(page.locator('.treemap .tm-tile').first()).toBeVisible();
  const box = page.locator('.viz-card', { has: page.getByRole('heading', { name: 'Hiring level' }) }); await expect(box).toContainText('read from the job title');
  await expect(box).toContainText('VP'); await expect(box).not.toContainText('CXO / C-suite'); await expect(box).not.toContainText('SVP / VP');
  await page.goto('/mandates'); await expect(page.getByRole('combobox', { name: 'Hiring level' })).toHaveCount(0); await expect(page.getByRole('combobox', { name: 'Company' })).toBeVisible();
  await page.goto('/settings'); await page.getByRole('tab', { name: /Lists/ }).click(); await expect(page.getByRole('button', { name: 'Hiring levels' })).toHaveCount(0); await expect(page.getByRole('button', { name: 'Recruitment stages' })).toBeVisible();
  const { data: m2 } = await db.from('mandates').select('level').eq('id', mid).single(); expect(m2!.level, 'the stored value is untouched').toBe('CXO / C-suite');
});

test('dashboard: upcoming joiners (left) and what stands out (right) share the first row — the joining tracker is no longer at the bottom', async ({ page }) => {
  await seedDashboard(await dbClient()); await page.goto('/'); await expect(page.locator('.treemap .tm-tile').first()).toBeVisible();
  const joiners = page.locator('section.card').filter({ has: page.getByRole('heading', { name: /Upcoming joining tracker/ }) }); const stands = page.locator('section.card').filter({ has: page.getByRole('heading', { name: /What stands out/ }) });
  await expect(joiners).toHaveCount(1); await expect(stands).toHaveCount(1);
  const a = (await joiners.boundingBox())!, b = (await stands.boundingBox())!;
  expect(a.x, 'joiners on the left').toBeLessThan(b.x); expect(Math.abs(a.y - b.y), 'same row').toBeLessThan(6); expect(a.y, 'right under the period bar, near the top').toBeLessThan(420);
  const tiles = (await page.locator('.stat-tiles').boundingBox())!; expect(a.y + a.height, 'above the headline numbers').toBeLessThanOrEqual(tiles.y + 2);
  await page.goto('/?tab=candidates'); await expect(page.locator('.fn-row').first()).toBeVisible();
  const j2 = page.locator('section.card').filter({ has: page.getByRole('heading', { name: /Upcoming joiners/ }) }); const s2 = page.locator('section.card').filter({ has: page.getByRole('heading', { name: /What stands out/ }) });
  await expect(j2).toHaveCount(1); const c = (await j2.boundingBox())!, d = (await s2.boundingBox())!; expect(c.x).toBeLessThan(d.x); expect(Math.abs(c.y - d.y)).toBeLessThan(6);
});

test('candidate: the agency that submitted the profile is typed in the form, saved as the source (so the agency report counts it), shown on the profile, and can be cleared', async ({ page }) => {
  const db = await dbClient(); const ag = `${T} Search Partners`; await db.from('agencies').insert({ name: ag, kind: 'agency' });
  await page.goto('/talent'); await page.getByRole('button', { name: /Add candidate|New candidate/ }).first().click(); const dlg = page.getByRole('dialog'); await dlg.getByRole('tab', { name: /Candidate form/ }).click().catch(() => undefined);
  const nm = `${TA} Agency Person`; await dlg.getByLabel('Candidate name').fill(nm); await expect(dlg.getByLabel('Submitted by agency (optional)')).toHaveAttribute('placeholder', new RegExp(ag)); /* your agencies have loaded */ await dlg.getByLabel('Submitted by agency (optional)').fill(ag.toLowerCase());
  await dlg.getByRole('button', { name: /Confirm & add candidate|Save/ }).click(); await expect(page.getByText('Candidate added')).toBeVisible();
  const { data: c1 } = await db.from('candidates').select('id,source').eq('name', nm).single(); expect(c1!.source, 'saved with the spelling of your Agencies list').toBe(ag);
  await page.goto(`/talent/${c1!.id}`); await expect(page.locator('.chip', { hasText: `Agency: ${ag}` })).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click(); await expect(dlg.getByLabel('Submitted by agency (optional)')).toHaveValue(ag);
  await dlg.getByLabel('Submitted by agency (optional)').fill(''); await dlg.getByRole('button', { name: /Save|Update/ }).click(); await expect(page.getByText('Candidate updated')).toBeVisible();
  const { data: c2 } = await db.from('candidates').select('source').eq('id', c1!.id).single(); expect(c2!.source ?? '', 'clearing the box clears the agency').toBe('');
});

test('candidate checklist: a step can be added (with a due date), ticked and removed — it belongs to one of the candidate’s mandates', async ({ page }) => {
  const db = await dbClient(); const mid = await mkMandate(db, `Checklist Mandate ${T}`); const solo = await mkCandidate(db, `${TA} NoMandate`); const cid = await mkCandidate(db, `${TA} WithMandate`, mid);
  await page.goto(`/talent/${solo}`); await page.getByRole('tab', { name: /Checklist/ }).click(); await expect(page.getByText(/belongs to a mandate/)).toBeVisible(); await expect(page.getByLabel('New checklist step')).toHaveCount(0);
  await page.goto(`/talent/${cid}`); await page.getByRole('tab', { name: /Checklist/ }).click(); await expect(page.getByText('No checklist steps yet')).toBeVisible();
  await page.getByLabel('New checklist step').fill('Collect two references'); await page.getByLabel('Due date of the new step').fill(today); await page.getByRole('button', { name: 'Add step' }).click(); await expect(page.getByText('Step added to the checklist')).toBeVisible();
  const row = page.locator('.row', { hasText: 'Collect two references' }); await expect(row).toBeVisible(); await expect(row).toContainText('Added by you');
  const { data: st } = await db.from('steps').select('scope,is_adhoc,status,due_date,mandate_id,candidate_id').eq('title', 'Collect two references').single(); expect(st).toMatchObject({ scope: 'candidate', is_adhoc: true, status: 'todo', due_date: today, mandate_id: mid, candidate_id: cid });
  await row.getByRole('checkbox').click(); await expect(row.getByRole('checkbox')).toBeChecked(); expect((await db.from('steps').select('status').eq('title', 'Collect two references').single()).data!.status).toBe('done');
  await row.getByRole('button', { name: /Remove the step/ }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click(); await expect(page.getByText('Step removed')).toBeVisible(); expect((await db.from('steps').select('id').eq('title', 'Collect two references')).data).toHaveLength(0);
});

test('mandate page: suggested search keywords come from the JD and the criteria, and change by themselves when a comment is added — a copyable Boolean string, chips that switch off, nothing saved', async ({ page }) => {
  test.setTimeout(150_000);
  const db = await dbClient();
  const { data: mid, error } = await db.rpc('slate_save_mandate', { p: { title: 'Chief Financial Officer', company: `${T} KwCo`, location: 'Mumbai', level: 'CXO / C-suite' } }); expect(error).toBeNull();
  const cid = await mkCandidate(db, `${TA} KwNote`, mid); await db.from('comments').insert({ mandate_id: mid, candidate_id: cid, body: 'Sent a WhatsApp message to the candidate; avoid Ford.' }); // a note about a person: never a keyword
  const jdIn = page.locator('input[type=file][aria-label="Upload the job description"]');
  const card = page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Suggested search keywords' }) });
  await page.goto(`/mandates/${mid}`); await expect(card).toBeVisible(); await expect(card).not.toContainText('WhatsApp'); await expect(card).not.toContainText('Ford');
  // before any JD: the title (and its other spellings) and the place are already there, and it says what to do next
  await expect(card.locator('.kw').filter({ hasText: /^CFO$/ })).toHaveCount(1); await expect(card.locator('.kw').filter({ hasText: /^Mumbai$/ })).toHaveCount(1); await expect(card).toContainText('Upload the job description');
  // upload the JD → skills and tools appear without a reload
  await jdIn.setInputFiles(FIT('jd-cfo.pdf')); await expect(page.getByText('JD uploaded', { exact: true })).toBeVisible({ timeout: 45_000 }); // storage can take a few seconds on a slow day
  await expect(card).toContainText('from the job description', { timeout: 30_000 }); await expect(card.locator('.kw-row').filter({ hasText: 'Skills' }).locator('.kw').first()).toBeVisible();
  const before = await card.locator('.kw').count();
  // a comment that names a company and a place → both appear as soon as it is added
  await page.getByRole('tab', { name: /Comments/ }).click(); await page.getByPlaceholder(/Add a comment/).fill('HM wants people from Tata Motors. Also open to Chennai. Avoid anyone from Bosch.'); await page.locator('button.btn.primary').filter({ hasText: /^Add$/ }).click(); await expect(page.getByText('Comment added')).toBeVisible();
  await expect(card).toContainText('1 comment', { timeout: 30_000 });
  await expect(card.locator('.kw-row').filter({ hasText: 'Companies' }).locator('.kw').filter({ hasText: 'Tata Motors' })).toHaveCount(1); await expect(card.locator('.kw').filter({ hasText: /^Chennai$/ })).toHaveCount(1);
  await expect(card.locator('.kw-row').filter({ hasText: 'Avoid' }).locator('.kw').filter({ hasText: 'Bosch' })).toHaveCount(1); expect(await card.locator('.kw').count()).toBeGreaterThan(before);
  // the Boolean string uses what is switched on; a chip can be switched off and back on
  const bool = card.locator('.kw-code'); await card.locator('summary').click(); await expect(bool).toContainText('"Tata Motors"'); await expect(bool).toContainText('NOT (Bosch)'); await expect(bool).toContainText('Chennai');
  const chen = card.locator('.kw').filter({ hasText: /^Chennai$/ }); await chen.click(); await expect(chen).toHaveAttribute('aria-pressed', 'false'); await expect(bool).not.toContainText('Chennai'); await chen.click(); await expect(bool).toContainText('Chennai');
  // copy + the Talent Pool shortcut; nothing about this card is stored
  await expect(card.getByRole('button', { name: /Copy search/ })).toBeVisible(); await expect(card.getByRole('link', { name: 'Search my Talent Pool' })).toHaveAttribute('href', /\/talent\?q=/);
  const { data: fs } = await db.from('mandate_documents').select('id').eq('mandate_id', mid); expect(fs).toHaveLength(1);
});

test('scorecard: one button on the report makes a one-page PDF and an image — the score, the bars, what was probed and found, your note and the pasted transcript — made on this device, nothing stored or sent', async ({ page }) => {
  test.setTimeout(300_000);
  const db = await dbClient(); const lo = T.toLowerCase(); const TS = TA + 'S'; const mark = `Zq${T.slice(4)}Marker`; const hosts = new Set<string>(); page.on('request', (r) => { try { hosts.add(new URL(r.url()).host); } catch { /* data: urls */ } });
  const { data: mid, error } = await db.rpc('slate_save_mandate', { p: { title: 'Chief Financial Officer', company: `${T} CardCo`, location: 'Mumbai', level: 'CXO / C-suite', budget: '2.5 crore' } }); expect(error).toBeNull();
  const dlg = page.getByRole('dialog'); await page.goto(`/mandates/${mid}`); await page.locator('input[type=file][aria-label="Upload the job description"]').setInputFiles(FIT('jd-cfo.pdf')); await expect(page.getByText('JD uploaded', { exact: true })).toBeVisible();
  await page.locator('input[type=file][aria-label="Upload a CV"]').setInputFiles(FIT('cv-cfo-strong.pdf')); await expect(dlg.getByText('read from the CV')).toBeVisible({ timeout: 30_000 });
  await dlg.getByLabel('Candidate name').fill(`${TS} Rajiv`); await dlg.getByLabel('Phone number', { exact: true }).fill(''); await dlg.getByLabel('Email ID', { exact: true }).fill(`${lo}.sc@example.com`); await dlg.getByRole('button', { name: /Confirm & add candidate/ }).click();
  const rows = page.locator('table.t tbody tr'); await expect(rows).toHaveCount(1, { timeout: 60_000 }); await expect(rows.first().locator('.fit')).toContainText('%', { timeout: 60_000 });
  const cid = (await db.from('candidates').select('id').like('name', `${TS} Rajiv`).single()).data!.id;
  // the report: record what you found on the call (the score follows), then open the scorecard from the buttons under the report
  await rows.first().locator('button.fit').click(); const drawer = page.getByRole('dialog'); await expect(drawer.getByRole('heading', { name: /Fit — / })).toBeVisible();
  await drawer.getByRole('button', { name: /^Record what you found on/ }).first().click(); await drawer.getByLabel('What the candidate said').fill(`Led the treasury team for four years and raised debt from nine banks. ${mark}`); await drawer.getByRole('button', { name: 'Save and re-score' }).click();
  await expect(page.getByText(/Saved — the score (is now|stays)/)).toBeVisible({ timeout: 60_000 }); await expect(drawer.locator('.ans.saved').first()).toBeVisible();
  const countBefore = (await db.from('screening_findings').select('id').eq('candidate_id', cid)).data!.length; const scoreRows = (await db.from('candidate_scores').select('computed_at,score').eq('candidate_id', cid)).data!;
  await expect(drawer.getByRole('button', { name: /^Copy the whole screening sheet/ })).toBeVisible(); await drawer.getByRole('button', { name: 'Make a scorecard to share (PDF or image)' }).click();
  const sc = page.getByRole('dialog').filter({ hasText: 'Scorecard —' }).last(); await expect(sc.getByRole('heading', { name: /^Scorecard — .*Rajiv/ })).toBeVisible();
  // the preview is drawn (not blank), and a stale score would be refused — this one is fresh
  const canvas = sc.locator('canvas[aria-label^="Preview of the scorecard"]'); await expect.poll(async () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL().length), { message: 'the preview was drawn' }).toBeGreaterThan(20_000);
  await expect(sc.getByRole('button', { name: /Save as PDF/ })).toBeEnabled(); await expect(sc.getByText(/nothing is uploaded/)).toBeVisible();
  // your note and the whole transcript: a long paste, spoken as a conversation
  const words = (n: number, w: string) => Array.from({ length: n }, (_, i) => `${w}${i + 1}`).join(' ');
  await expect(sc.getByLabel(/^Prepared by/)).toHaveValue('Nayneessh Joshi');
  await sc.getByLabel(/Your note for the stakeholders/).fill('Strong on treasury and lender relationships. One gap to close: IFRS. I would move him to the next round.');
  const transcript = `Recruiter: Thanks for making the time, tell me about your last three years.\nRajiv: ${words(900, 'alpha')} ${mark}\n\nRecruiter: ${words(700, 'beta')}\nRajiv: ${words(900, 'gamma')} ENDOFTRANSCRIPT`;
  await sc.getByLabel(/^Call transcript/).fill(transcript); await expect(sc.getByText(/\d[\d,]* words/)).toBeVisible(); await expect(sc.getByRole('button', { name: /Save as PDF \(\d+ pages\)/ })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(600); await page.screenshot({ path: 'test-results/shots/scorecard-dialog.png', fullPage: false });
  // the PDF: a real PDF, page 1 is the scorecard, the transcript follows and every word of it is there
  const [pdfDl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), sc.getByRole('button', { name: /Save as PDF/ }).click()]); expect(pdfDl.suggestedFilename()).toMatch(/^e2e.*scorecard\.pdf$|-scorecard\.pdf$/);
  const pdfPath = 'test-results/shots/scorecard.pdf'; await pdfDl.saveAs(pdfPath); const bytes = new Uint8Array(readFileSync(pdfPath)); expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe('%PDF-'); expect(bytes.length, 'a few pages of images, small enough to e-mail').toBeGreaterThan(100_000); expect(bytes.length).toBeLessThan(4_500_000);
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 }).promise; expect(doc.numPages, 'scorecard + transcript pages').toBeGreaterThanOrEqual(3);
  const textOf = async (n: number) => (await (await doc.getPage(n)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' ');
  const p1 = await textOf(1); expect(p1, 'who prepared it, top right, in capitals').toContain('PREPARED BY - NAYNEESSH JOSHI'); expect(p1).not.toMatch(/Questions covered|Gaps probed|STILL TO PROBE/i); expect(p1).toContain(`${TS} Rajiv`); expect(p1).toContain('HOW THE SCORE WAS MADE'); expect(p1).toContain('WHAT WE SET OUT TO PROBE'); expect(p1).toContain('Led the treasury team'); expect(p1).toContain('Strong on treasury'); expect(p1).toContain('Page 1 of'); expect(p1).not.toContain('alpha1 ');
  for (let n = 1; n <= doc.numPages; n++) expect((await textOf(n)).replace(/\s+/g, ' ').length, `page ${n} is not blank`).toBeGreaterThan(400);
  const last = await textOf(doc.numPages); expect(last).toContain('ENDOFTRANSCRIPT'); expect(await textOf(2)).toContain('CALL TRANSCRIPT'); const all = (await Promise.all(Array.from({ length: doc.numPages }, (_, i) => textOf(i + 1)))).join(' '); for (const w of ['alpha1', 'alpha900', 'beta350', 'beta700', 'gamma1', 'gamma900']) expect(all, w).toContain(w);
  // the image: page 1 as a PNG, A4 at 200 dpi
  const [pngDl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), sc.getByRole('button', { name: /Save as image/ }).click()]); expect(pngDl.suggestedFilename()).toMatch(/scorecard\.png$/); await pngDl.saveAs('test-results/shots/scorecard.png');
  const png = readFileSync('test-results/shots/scorecard.png'); expect(png.subarray(1, 4).toString()).toBe('PNG'); expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1654, 2339]);
  // your note and transcript are a draft kept in this browser: they come back after a reload — and nothing about them is in the database
  await page.reload(); await rows.first().locator('button.fit').click(); await page.getByRole('dialog').getByRole('button', { name: 'Make a scorecard to share (PDF or image)' }).click(); const sc2 = page.getByRole('dialog').filter({ hasText: 'Scorecard —' }).last();
  await expect(sc2.getByLabel(/Your note for the stakeholders/)).toHaveValue(/Strong on treasury/); await expect(sc2.getByLabel(/^Call transcript/)).toHaveValue(/ENDOFTRANSCRIPT/);
  await expect(sc2.getByRole('button', { name: /Save as PDF/ })).toBeEnabled({ timeout: 30_000 }); await expect.poll(async () => sc2.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL().length), { message: 'the preview was drawn' }).toBeGreaterThan(20_000); // audit the finished dialog, not a button that is still switched off while its data loads
  await page.waitForTimeout(700); expect(summarize(await contrastViolations(page, { min: 4.5 })), 'the scorecard dialog is readable on the green page').toEqual([]);
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(400); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll on a phone').toBe(true); await expect(sc2.getByRole('button', { name: /Save as PDF/ })).toBeVisible(); await expect(sc2.locator('canvas')).toBeVisible(); await page.screenshot({ path: 'test-results/shots/scorecard-phone.png', fullPage: false }); await page.setViewportSize({ width: 1440, height: 900 });
  expect((await db.from('screening_findings').select('id').eq('candidate_id', cid)).data!.length, 'making a scorecard changes no finding').toBe(countBefore); expect((await db.from('candidate_scores').select('computed_at,score').eq('candidate_id', cid)).data, 'nor the stored score').toEqual(scoreRows);
  expect(((await db.from('audit_log').select('id').like('changes', '%ENDOFTRANSCRIPT%')).data ?? []).length, 'the transcript is not in the audit log').toBe(0); expect(((await db.from('comments').select('id').like('body', '%ENDOFTRANSCRIPT%')).data ?? []).length).toBe(0); expect(((await db.from('candidates').select('id').like('notes', '%ENDOFTRANSCRIPT%')).data ?? []).length).toBe(0);
  const allowed = new Set([new URL(process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4175').host, new URL(process.env.VITE_SUPABASE_URL ?? 'http://x').host, 'vercel.live']); expect([...hosts].filter((h) => !allowed.has(h)), 'hosts contacted').toEqual([]);
  // an out-of-date score is not turned into a scorecard: change a detail the score uses, and the buttons ask for a re-score first
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await db.from('candidates').update({ current_location: 'Chennai', designation: 'Group Finance Head' }).eq('id', cid); await page.reload();
  await expect(rows.first().locator('.fit')).toContainText('*'); await rows.first().locator('button.fit').click(); await expect(page.getByRole('dialog').getByText('Out of date.')).toBeVisible(); await page.getByRole('dialog').getByRole('button', { name: 'Make a scorecard to share (PDF or image)' }).click(); const sc3 = page.getByRole('dialog').filter({ hasText: 'Scorecard —' }).last();
  await expect(sc3.getByText(/This score is out of date/)).toBeVisible(); await expect(sc3.getByRole('button', { name: /Save as PDF/ })).toBeDisabled(); await expect(sc3.getByRole('button', { name: /Save as image/ })).toBeDisabled();
});

test('dashboard: the period bar is part of the page — it scrolls away with the charts instead of floating over them', async ({ page }) => {
  await seedDashboard(await dbClient()); await page.setViewportSize({ width: 1280, height: 700 }); await page.goto('/'); const bar = page.locator('.dash-bar'); await expect(bar).toBeVisible(); await expect(page.locator('.donut-svg').first()).toBeVisible();
  expect(['static', 'relative'], 'not sticky and not fixed').toContain(await bar.evaluate((e) => getComputedStyle(e).position)); const y0 = (await bar.boundingBox())!.y;
  await page.mouse.move(640, 400); await page.mouse.wheel(0, 700); await page.waitForTimeout(500); const y1 = (await bar.boundingBox())!.y; expect(y1, 'it moved up with the page').toBeLessThan(y0 - 300);
  await openMenu(page, 'The Slate'); await page.getByRole('heading', { name: 'The Slate', level: 1 }).waitFor(); await page.getByRole('button', { name: /^Dashboard/ }).click(); const panel = page.getByRole('dialog', { name: 'Slate dashboard' }); await expect(panel.locator('.dash-skin')).toBeVisible();
  const skin = await panel.locator('.dash-skin').evaluate((e) => getComputedStyle(e).backgroundColor); expect(skin).toMatch(/rgb\(5, 14, 8\)|rgba\(5, 14, 8/); // the dark forest-green canvas
});

test('talent: how Call and WhatsApp behave follows your settings, and hidden contacts stay unusable until revealed', async ({ page }) => {
  const db = await dbClient(); const { data: cand } = await db.from('candidates').select('id').eq('email', 'rahul.sharma@example.com').single();
  const save = async () => { await page.getByRole('button', { name: 'Save preferences' }).click(); await expect(page.getByText('Preferences saved')).toBeVisible(); };
  // opening message + what a click on the number does
  await openMenu(page, 'Settings'); await page.getByLabel('WhatsApp opening message').fill('Hi {first_name}, '); await page.getByLabel('Clicking a phone number opens').selectOption('whatsapp'); await save();
  await page.goto(`/talent/${cand!.id}`);
  await expect(page.getByRole('link', { name: 'WhatsApp Rahul Sharma on +91 98200 12345' })).toHaveAttribute('href', 'https://wa.me/919820012345?text=Hi%20Rahul%2C');
  await expect(page.getByRole('link', { name: '+91 98200 12345', exact: true })).toHaveAttribute('href', /^https:\/\/wa\.me\/919820012345/); // the number itself opens WhatsApp now
  // hidden contacts: nothing to dial until revealed
  await openMenu(page, 'Settings'); await page.getByLabel('WhatsApp opening message').fill(''); await page.getByLabel('Clicking a phone number opens').selectOption('call'); await page.getByLabel(/Hide candidate phone, email and pay/).check(); await save();
  await page.goto(`/talent/${cand!.id}`); await expect(page.getByRole('heading', { name: 'Rahul Sharma' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Call Rahul Sharma/ })).toHaveCount(0); await expect(page.getByText('reveal to call or message').first()).toBeVisible(); await expect(page.getByText('+91 98200 12345')).toHaveCount(0);
  await page.getByRole('button', { name: /Reveal contact/ }).click(); await expect(page.getByRole('link', { name: 'Call Rahul Sharma on +91 98200 12345' })).toHaveAttribute('href', 'tel:+919820012345');
  await expect(page.getByRole('link', { name: '+91 98200 12345', exact: true })).toHaveAttribute('href', 'tel:+919820012345'); // back to dialling by default
  // put the settings back
  await openMenu(page, 'Settings'); await page.getByLabel(/Hide candidate phone, email and pay/).uncheck(); await save();
});

test('dashboard: live numbers and real charts on both tabs, funnel, joining tracker, click-to-focus', async ({ page }) => {
  await page.goto('/');
  const db = await dbClient();
  await expect(page.getByText('What stands out')).toBeVisible();
  // Total mandates = every mandate in the database. Active = every mandate whose STATUS is active = the donut's On track + Idle + Overdue rows (never more than the total).
  const { count: allMandates } = await db.from('mandates').select('*', { count: 'exact', head: true });
  const { count: activeStatus } = await db.from('mandates').select('*', { count: 'exact', head: true }).eq('status', 'active');
  await expect(page.locator('.stat-tile', { hasText: 'Total mandates' }).locator('.st-value')).toHaveText(String(allMandates));
  const activeValue = await page.locator('.stat-tile', { hasText: 'Active mandates' }).locator('.st-value').innerText(); expect(Number(activeValue)).toBeLessThanOrEqual(allMandates!);
  expect(Number(activeValue)).toBe(activeStatus);
  const slice = async (n: string) => Number(await page.locator('.donut').first().locator('.dn-row', { hasText: n }).first().locator('b').innerText());
  expect((await slice('On track')) + (await slice('Idle')) + (await slice('Overdue'))).toBe(Number(activeValue));
  // real charts, drawn from the records created above
  await expect(page.locator('.donut-svg').first()).toBeVisible(); await expect(page.locator('.trend-svg').first()).toBeVisible(); await expect(page.locator('.treemap .tm-tile').first()).toBeVisible();
  await expect(page.getByText('Critical attention')).toBeVisible(); await expect(page.getByText('Conversion funnel')).toBeVisible(); await expect(page.locator('.fn-row').first()).toBeVisible();
  await expect(page.getByText('Upcoming joining tracker')).toBeVisible();
  await expect(page.getByRole('cell', { name: `${TA} Rahul Sharma` })).toBeVisible();
  await expect(page.getByText(/This week|Joins today|Upcoming/).first()).toBeVisible();
  // the donut's centre total equals the number of mandates, and its legend names every state
  const { count: total } = await db.from('mandates').select('*', { count: 'exact', head: true });
  await expect(page.locator('.donut').first().locator('.dn-big')).toHaveText(String(total));
  for (const n of ['On track', 'Idle', 'On hold', 'Overdue', 'Closed']) await expect(page.locator('.donut').first().getByRole('button', { name: new RegExp(`^${n}`) })).toBeVisible();
  // every chart has a table view with the same numbers
  await page.locator('.viz-card', { hasText: 'Mandate health' }).getByRole('button', { name: 'Table' }).click();
  await expect(page.locator('.viz-card', { hasText: 'Mandate health' }).getByRole('table')).toBeVisible();
  await page.locator('.viz-card', { hasText: 'Mandate health' }).getByRole('button', { name: 'Chart' }).click();
  // click-to-focus: pick the location tile; a chip appears, every chart follows, and removing it restores everything
  await page.locator('.tm-tile').first().click();
  await expect(page.locator('.fchip')).toContainText('Location:');
  await expect(page.locator('.tm-tile.on')).toHaveCount(1);
  await page.getByRole('button', { name: /Remove Location focus/ }).click(); await expect(page.locator('.fchip')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/shots/dashboard-mandates.png', fullPage: true });
  const url = page.url(); await page.locator('.tabs').getByRole('tab', { name: 'Candidates' }).click();
  expect(page.url().split('?')[0]).toBe(url.split('?')[0]); // same page, no navigation
  // the tile counts people in at least one mandate's pipeline (a talent-pool-only candidate, e.g. one added from a CV, is not yet in any)
  const { data: links } = await db.from('candidate_mandates').select('candidate_id'); const people = new Set((links ?? []).map((l) => l.candidate_id)).size;
  await expect(page.locator('.stat-tile', { hasText: 'Candidates' }).first().locator('.st-value')).toHaveText(String(people));
  await expect(page.getByText('Source mix')).toBeVisible(); await expect(page.getByText('Source quality')).toBeVisible(); await expect(page.locator('.trend-svg').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/dashboard-candidates.png', fullPage: true });
  // focusing on a status narrows the numbers instead of leaving the page
  const { count: dropped } = await db.from('candidate_mandates').select('*', { count: 'exact', head: true }).eq('status', 'dropped');
  await page.locator('.donut').first().getByRole('button', { name: /^Dropped out/ }).click();
  await expect(page.locator('.fchip')).toContainText('Candidate status: Dropped out');
  await expect(page.locator('.stat-tile', { hasText: 'Candidates' }).first().locator('.sub, .st-sub')).toContainText(`${dropped} pipeline entr`);
  await page.getByRole('button', { name: /Remove Candidate status focus/ }).click();
});

test('dashboard: hovering shows exact values, the period changes the numbers, and keyboard works', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.trend-svg')).toBeVisible();
  // The chart can sit below the fold (findings cards push it down when there is data): scroll to it first, and let
  // the scroll settle — scrolling hides a tooltip by design.
  await page.locator('.trend-svg').scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
  const box = (await page.locator('.trend-svg').boundingBox())!;
  await page.mouse.move(box.x + box.width - 40, box.y + box.height / 2);
  await expect(page.locator('.viz-tip')).toBeVisible(); await expect(page.locator('.viz-tip .tip-row').first()).toBeVisible();
  await page.mouse.move(box.x + box.width / 2, box.y - 60); await expect(page.locator('.viz-tip')).toHaveCount(0);
  // legend toggles a series off and on
  const leg = page.locator('.trend-wrap').getByRole('button', { name: /Mandates opened/ }); await expect(leg).toHaveAttribute('aria-pressed', 'true'); await leg.click(); await expect(leg).toHaveAttribute('aria-pressed', 'false'); await leg.click();
  // keyboard: focus the chart and scrub with the arrow keys
  await page.locator('.trend-svg').focus(); await page.waitForTimeout(250); await page.keyboard.press('ArrowLeft'); await expect(page.locator('.viz-tip')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('.viz-tip')).toHaveCount(0);
  // period selector re-draws and is reflected in the URL
  await page.getByRole('tab', { name: '12 months' }).click(); await expect(page).toHaveURL(/range=1y/); await expect(page.locator('.trend-svg')).toBeVisible();
  await page.getByRole('tab', { name: 'Week' }).click(); await expect(page).toHaveURL(/range=7d/);
  // "Day": pick a date; the numbers are for that day against the day before, the charts run per day over the fortnight that ends on it
  await page.getByRole('tab', { name: 'Day' }).click(); await expect(page).toHaveURL(/range=day/); const dateBox = page.getByLabel('Show one day'); await expect(dateBox).toBeVisible();
  const threeAgo = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10); await dateBox.fill(threeAgo); await expect(page).toHaveURL(new RegExp(`date=${threeAgo}`)); await expect(page.locator('.trend-svg')).toBeVisible();
  await expect(page.getByText(/in the previous day/).first()).toBeVisible(); await expect(page.getByText(/^On 20\d\d-\d\d-\d\d$/)).toBeVisible();
  // the six periods are the same on every chart page: the Slate's productivity charts offer them too
  await page.goto('/slate'); await page.getByRole('button', { name: /Dashboard/ }).first().click(); const per = page.getByRole('group', { name: 'Period' }); for (const n of ['Day', 'Week', 'Month', 'Quarter', '6 months', '12 months']) await expect(per.getByRole('button', { name: n })).toBeVisible();
  await per.getByRole('button', { name: '12 months' }).click(); await expect(page.locator('.trend-svg').first()).toBeVisible(); await per.getByRole('button', { name: 'Day' }).click(); await expect(page.locator('.trend-svg').first()).toBeVisible();
});

test('dashboard: with real records every chart is drawn — and there is no sample-data switch any more', async ({ page }) => {
  await seedDashboard(await dbClient());
  await page.goto('/');
  // nothing about sample data anywhere: no switch, no banner, no pill
  await expect(page.locator('.stat-tile').first()).toBeVisible(); await expect(page.getByRole('checkbox', { name: /sample/i })).toHaveCount(0); await expect(page.getByText(/sample data|made-up/i)).toHaveCount(0); await expect(page.getByText('SAMPLE', { exact: true })).toHaveCount(0);
  await expect(page.locator('.pill.live')).toBeVisible();
  // mandates tab
  await expect(page.locator('.stat-tile')).toHaveCount(8); await expect(page.locator('.donut-svg').first()).toBeVisible(); await expect(page.locator('.treemap .tm-tile')).not.toHaveCount(0); await expect(page.locator('.fn-row')).not.toHaveCount(0);
  await expect(page.locator('.heat-cell').first()).toBeVisible(); await expect(page.locator('.insight')).not.toHaveCount(0); await expect(page.locator('.delta').first()).toBeVisible();
  await expect(page.locator('.donut').first().locator('.dn-big')).not.toHaveText('0');
  // clicking a slice focuses every chart; clearing restores them
  await page.locator('.donut').first().getByRole('button', { name: /^Overdue/ }).click(); await expect(page.locator('.fchip')).toContainText('Status: Overdue');
  await page.getByRole('button', { name: /Remove Status focus/ }).click();
  // candidates tab
  await page.locator('.tabs').getByRole('tab', { name: 'Candidates' }).click(); await expect(page.getByText('Source quality')).toBeVisible(); await expect(page.locator('.fn-row')).not.toHaveCount(0);
  await expect(page.locator('.stat-tile')).not.toHaveCount(0); // (a ▲/▼ pill needs an earlier period to compare with: the seeded candidates were all added today)
  await page.screenshot({ path: 'test-results/shots/dashboard-data.png', fullPage: true });
});


test('dashboard: hovering anything that carries data shows that data — no click needed (both tabs, every kind of mark)', async ({ page }) => {
  await seedDashboard(await dbClient()); await page.goto('/'); await expect(page.locator('.treemap .tm-tile').first()).toBeVisible();
  // headline tiles, the findings, sparklines, the colour scale and the count chips
  for (const [sel, label] of [['.stat-tile', 'stat tiles'], ['.stat-tile .spark-svg', 'sparklines'], ['.insight', 'findings'], ['.tm-ramp', 'treemap colour scale'], ['.chip.gold', 'count chips']] as const) await hoverShowsData(page, sel, label);
  // charts: donuts (slices, legend, centre), bars and their segments, columns and their bars, treemap, funnel, heatmap, trend line + legend, table rows
  await hoverArcs(page); await hoverShowsData(page, '.dn-row', 'donut legend rows'); await hoverShowsData(page, '.dn-hole', 'donut centre');
  await hoverShowsData(page, '.hb-row', 'bar rows'); await hoverShowsData(page, '.hb-bar > i[data-seg]', 'stacked-bar segments');
  await hoverShowsData(page, '.col-g', 'column groups'); await hoverShowsData(page, '.col-g [data-s]', 'single columns');
  await hoverShowsData(page, '.tm-tile', 'treemap tiles'); await hoverShowsData(page, '.fn-row', 'funnel steps'); await hoverShowsData(page, '.heat-cell', 'heatmap days');
  await hoverShowsData(page, '.trend-wrap .lg', 'trend legend'); await hoverShowsData(page, 'section:has-text("Critical attention") tbody tr', 'critical-attention rows'); await hoverShowsData(page, 'section:has-text("joining tracker") tbody tr', 'joining rows');
  await page.locator('.trend-svg').scrollIntoViewIfNeeded(); await page.waitForTimeout(250) /* let the scroll event pass: scrolling hides a tooltip, by design */; const t = (await page.locator('.trend-svg').boundingBox())!; await page.mouse.move(t.x + t.width * 0.6, t.y + t.height / 2); await expect(page.locator('.viz-tip')).toBeVisible(); await page.mouse.move(0, 0);
  // the same on the candidates tab
  await page.locator('.tabs').getByRole('tab', { name: 'Candidates' }).click(); await expect(page.getByText('Source quality')).toBeVisible();
  for (const [sel, label] of [['.stat-tile', 'stat tiles (candidates)'], ['.stat-tile .spark-svg', 'sparklines (candidates)'], ['.insight', 'findings (candidates)'], ['.hb-row', 'bar rows (candidates)'], ['.col-g', 'columns (candidates)'], ['.col-g [data-s]', 'single columns (candidates)'], ['.fn-row', 'funnel (candidates)'], ['.heat-cell', 'heatmap (candidates)'], ['.dn-row', 'donut legends (candidates)'], ['.dn-hole', 'donut centres (candidates)'], ['.trend-wrap .lg', 'trend legend (candidates)']] as const) await hoverShowsData(page, sel, label);
  await hoverArcs(page);
  // hovering must never act: nothing was clicked, so no focus chip appeared and the page did not move
  await expect(page.locator('.fchip')).toHaveCount(0);
});

test('dashboard: tooltips carry the real numbers (tile, finding, stacked segment, spark point)', async ({ page }) => {
  await seedDashboard(await dbClient()); await page.goto('/'); await expect(page.locator('.stat-tile').first()).toBeVisible();
  const tip = page.locator('.viz-tip');
  /** scroll first and let the scroll event pass (scrolling hides a tooltip, by design), then hover */
  const hover = async (sel: import('@playwright/test').Locator) => { await page.mouse.move(0, 0); await sel.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await sel.hover(); };
  await hover(page.locator('.stat-tile', { hasText: 'Total mandates' })); await expect(tip).toContainText('Every mandate you have'); await expect(tip).toContainText('Active'); await expect(tip).toContainText('Closed');
  await hover(page.locator('.stat-tile', { hasText: 'Active mandates' })); await expect(tip).toContainText('Active = On track + Idle + Overdue'); await expect(tip).toContainText('Idle');
  await hover(page.locator('.stat-tile', { hasText: 'Candidates added' }).first()); await expect(tip).toContainText('this period'); await expect(tip).toContainText('previous period'); await expect(tip).toContainText('change');
  await hover(page.locator('.insight').first()); await expect(tip).toContainText('The numbers behind this finding');
  // a stacked-bar segment: the hovered part is highlighted and the row total is listed
  await hover(page.locator('.hb-bar > i[data-seg]').first()); await expect(tip.locator('.tip-row.hot')).toHaveCount(1); await expect(tip).toContainText('Total');
  // a sparkline point names its period
  const sp = page.locator('.stat-tile .spark-svg').first(); await page.mouse.move(0, 0); await sp.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); const b = (await sp.boundingBox())!; await page.mouse.move(b.x + 6, b.y + b.height / 2); await expect(tip).toContainText(/\d/); await expect(tip.locator('.tip-title')).not.toBeEmpty();
  await page.mouse.move(0, 0);
});

test('dashboard: hovering a bar, slice or tile lists the role titles behind it — just the names', async ({ page }) => {
  const title = `${T} Chief Financial Officer`;
  await page.goto('/'); await expect(page.locator('.donut-svg').first()).toBeVisible();
  // Company-wise bar: the company's roles
  const bar = page.locator('.hb-row').filter({ hasText: `${T} Corp` }).first(); await bar.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await bar.hover();
  const tip = page.locator('.viz-tip'); await expect(tip).toBeVisible(); await expect(tip.locator('.tip-list li').filter({ hasText: title })).toHaveCount(1);
  await expect(tip.locator('.tip-list-h')).toContainText(/^Roles/); await expect(tip.locator('.tip-list li em'), 'the company bar lists titles only (the company is the bar itself)').toHaveCount(0);
  await page.mouse.move(0, 0);
  // Mandate health: the slice's roles, with their company as a muted note
  const row = page.locator('.dn-row').filter({ hasText: /^(On track|Overdue|Idle)/ }).filter({ hasText: /[1-9]/ }).first(); await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await row.hover();
  await expect(tip.locator('.tip-list li').first()).toBeVisible(); await page.mouse.move(0, 0);
  // Location league and Where the work is name the open mandates in that place
  const loc = page.locator('.hb-row').filter({ hasText: 'Mumbai' }).first(); await loc.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await loc.hover(); await expect(tip.locator('.tip-list li').filter({ hasText: title })).toHaveCount(1); await page.mouse.move(0, 0);
  const tile = page.locator('.tm-tile').filter({ hasText: 'Mumbai' }).first(); await tile.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await tile.hover(); await expect(tip.locator('.tip-list li').filter({ hasText: title })).toHaveCount(1); await page.mouse.move(0, 0);
  // a stacked bar: hovering one status segment lists only that segment's roles
  const stacked = page.locator('.hb-row').filter({ hasText: `${T} Corp` }).first(); await stacked.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
  const seg = stacked.locator('[data-seg]').first(); await seg.hover(); await expect(tip.locator('.tip-row.hot')).toHaveCount(1); await expect(tip.locator('.tip-list-h')).toContainText('·');
  // the candidates tab names people
  await page.mouse.move(0, 0); await page.locator('.tabs').getByRole('tab', { name: 'Candidates' }).click(); await expect(page.getByText('Source mix')).toBeVisible();
  const cdn = page.locator('.dn-row').filter({ hasText: /[1-9]/ }).first(); await cdn.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await cdn.hover(); await expect(tip.locator('.tip-list li').first()).toBeVisible();
});

test('dashboard panel: only on the Dashboard page is it shown; on the other pages (not Settings) it is a button/edge tab that opens from the right, half or full width', async ({ page }) => {
  const vw = page.viewportSize()!.width; const edge = page.getByRole('button', { name: 'Open the dashboard' });
  // the Dashboard page shows the dashboard itself — and has no panel; Settings has neither
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible(); await expect(page.getByRole('tab', { name: 'Candidates' })).toBeVisible(); await expect(edge).toHaveCount(0); await expect(page.getByRole('button', { name: /^Dashboard/ })).toHaveCount(0);
  await openMenu(page, 'Settings'); await expect(page.getByText('Preferences').first()).toBeVisible(); await expect(edge).toHaveCount(0); await expect(page.getByRole('button', { name: /^Dashboard/ })).toHaveCount(0);
  // Mandates: no charts in the page itself; a Dashboard button on the right opens the panel
  await openMenu(page, 'Mandates'); await expect(page.getByRole('button', { name: /^Dashboard/ })).toBeVisible(); await expect(page.locator('.donut-svg')).toHaveCount(0); await expect(page.getByText('At a glance')).toHaveCount(0);
  const url = page.url(); await page.getByRole('button', { name: /^Dashboard/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Mandates dashboard' }); await expect(dlg).toBeVisible(); await expect(dlg.getByText(/calculated live from your records/)).toBeVisible({ timeout: 30_000 });
  // opens from the right edge to about the middle of the screen
  let box = (await dlg.boundingBox())!; expect(box.x + box.width, 'anchored to the right edge').toBeGreaterThan(vw - 2); expect(box.width, 'about half the screen').toBeGreaterThan(vw * 0.45); expect(box.width).toBeLessThan(vw * 0.56);
  // stretch to the whole screen, and back
  await dlg.getByRole('button', { name: /Stretch the dashboard to full width/ }).click(); box = (await dlg.boundingBox())!; expect(box.x).toBeLessThan(2); expect(box.width, 'one end of the screen to the other').toBeGreaterThan(vw - 4);
  await expect(dlg.getByText(/calculated live from your records/)).toBeVisible(); await page.screenshot({ path: 'test-results/shots/dock-full.png', fullPage: false });
  await page.keyboard.press('Escape'); await expect(dlg).toHaveCount(0);
  await edge.click(); await expect(dlg).toBeVisible(); expect((await dlg.boundingBox())!.width, 'the width you chose is remembered').toBeGreaterThan(vw - 4); // the edge tab opens it too
  await dlg.getByRole('button', { name: /Shrink the dashboard to half width/ }).click(); expect((await dlg.boundingBox())!.width).toBeLessThan(vw * 0.56);
  // the panel has its own tabs and never touches the page's address
  await dlg.locator('.tabs').getByRole('tab', { name: 'Candidates' }).click(); await expect(dlg.getByText('Source mix')).toBeVisible({ timeout: 20_000 }); expect(page.url()).toBe(url);
  await dlg.getByRole('button', { name: 'Close' }).click(); await expect(dlg).toHaveCount(0);
  // each page gets its own dashboard
  await openMenu(page, 'Talent Pool'); await expect(page.getByRole('heading', { name: 'Talent Pool', level: 1 })).toBeVisible(); /* the old page stays clickable until the new one has loaded; a click then is rightly dismissed by the page change */ await page.getByRole('button', { name: /^Dashboard/ }).click(); await expect(page.getByRole('dialog', { name: 'Talent dashboard' }).getByText('Source mix')).toBeVisible({ timeout: 30_000 }); await page.keyboard.press('Escape');
  await openMenu(page, 'The Slate'); await expect(page.getByRole('heading', { name: 'The Slate', level: 1 })).toBeVisible(); await page.getByRole('button', { name: /^Dashboard/ }).click(); await expect(page.getByRole('dialog', { name: 'Slate dashboard' }).getByText('Productivity trends')).toBeVisible({ timeout: 30_000 }); await page.keyboard.press('Escape');
  await openMenu(page, 'SOP'); await expect(page.getByRole('heading', { name: 'SOP', level: 1 })).toBeVisible(); await edge.click(); await expect(page.getByRole('dialog', { name: 'Dashboard' })).toBeVisible({ timeout: 30_000 });
  // following a link out of the panel leaves it behind
  await page.getByRole('dialog', { name: 'Dashboard' }).locator('.tabs').getByRole('tab', { name: 'Candidates' }).click();
  await page.evaluate(() => { window.history.pushState({}, '', '/mandates'); window.dispatchEvent(new PopStateEvent('popstate')); }); // what an in-panel link does
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.getByRole('heading', { name: 'Mandates' })).toBeVisible();
});

test('The Slate: quick add, tick/strike/persist, sub-tasks with progress, reopen', async ({ page }) => {
  await openMenu(page, 'The Slate');
  await page.getByLabel('Add a task').fill(`${T} Complete the Infinx market mapping by 4 PM.`); await page.getByRole('button', { name: 'Add', exact: true }).click();
  const row = page.locator('.task').filter({ hasText: `${T} Complete the Infinx market mapping` }).first();
  await expect(row).toBeVisible(); await expect(row).toContainText('4:00 PM'); await expect(row).toContainText('3:30 PM'); // due 4 PM, reminder 30 min before
  // sub-tasks
  for (const s of ['Identify companies', 'Research key executives']) {
    await row.getByRole('button', { name: 'Add sub-task' }).click();
    await page.getByLabel('Task name').fill(`${T} ${s}`); await page.getByRole('button', { name: 'Add task' }).click();
  }
  const sub = page.locator('.sub-tasks .task').filter({ hasText: 'Identify companies' });
  if (!(await sub.isVisible())) await row.getByRole('button', { name: 'Toggle sub-tasks' }).click();
  await sub.getByRole('checkbox').check();
  await expect(row.locator('.progress')).toHaveAttribute('aria-valuenow', '50');
  await expect(sub).toHaveClass(/done/);
  const dbx = await dbClient();
  await expect.poll(async () => (await dbx.from('slate_done').select('task_id').is('undone_at', null)).data?.length, { timeout: 15000 }).toBe(1); // saved before we reload
  await page.reload();
  const row2 = page.locator('.task').filter({ hasText: `${T} Complete the Infinx market mapping` }).first();
  await row2.getByRole('button', { name: 'Toggle sub-tasks' }).click();
  await expect(page.locator('.sub-tasks .task').filter({ hasText: 'Identify companies' })).toHaveClass(/done/); // persisted
  await row2.getByRole('checkbox').first().check(); await expect(row2).toHaveClass(/done/);
  await expect.poll(async () => (await dbx.from('slate_done').select('task_id').is('undone_at', null)).data?.length, { timeout: 15000 }).toBe(2);
  await row2.getByRole('checkbox').first().uncheck(); await expect(row2).not.toHaveClass(/done/); // reopen
  await expect.poll(async () => (await dbx.from('slate_done').select('task_id').is('undone_at', null)).data?.length, { timeout: 15000 }).toBe(1);
  const { data: rows } = await dbx.from('slate_done').select('day,completed_at,undone_at'); expect(rows).toHaveLength(2); // the reopened row keeps its record (undone_at set), nothing was deleted
  await page.screenshot({ path: 'test-results/shots/slate-list.png', fullPage: true });
});

test('The Slate: detailed task with custom recurrence, reminder, follow-up, difficulty, duration', async ({ page }) => {
  await openMenu(page, 'The Slate'); await page.getByRole('button', { name: 'Detailed task' }).click();
  await page.getByLabel('Task name').fill(`${T} Pipeline review`);
  await page.getByRole('button', { name: 'Custom', exact: true }).first().click();
  await page.getByRole('button', { name: 'Mon', exact: true }).click(); await page.getByRole('button', { name: 'Thu', exact: true }).click();
  await page.getByLabel('Start time').fill('10:00'); await page.getByLabel('Reminder timing').selectOption('10');
  await page.getByRole('button', { name: /30 min later/ }).click(); await page.getByRole('button', { name: /Extra Focus/ }).click(); await page.getByRole('button', { name: '1 h', exact: true }).click();
  await page.getByRole('button', { name: 'Add task' }).click();
  const db = await dbClient();
  // the save is asynchronous: wait for it to land instead of assuming it already has
  await expect.poll(async () => (await db.from('slate_tasks').select('id').eq('title', `${T} Pipeline review`)).data?.length, { timeout: 15000 }).toBe(1);
  const { data } = await db.from('slate_tasks').select('*').eq('title', `${T} Pipeline review`).single();
  expect(data).toMatchObject({ repeat: 'custom', rec_days: [1, 4], due_time: '10:00:00', reminder_time: '09:50:00', followup_minutes: 30, difficulty: 'extra_focus', est_minutes: 60 });
});

test('The Slate: productivity trends render from real completions', async ({ page }) => {
  await openMenu(page, 'The Slate'); await page.getByRole('button', { name: /^Dashboard/ }).click(); await expect(page.getByRole('dialog', { name: 'Slate dashboard' })).toBeVisible();
  await expect(page.getByText('Productivity trends')).toBeVisible(); await expect(page.locator('.trend-svg')).toBeVisible(); await expect(page.getByText('Completion rate')).toBeVisible();
  await expect(page.getByText('Effort mix')).toBeVisible(); await expect(page.getByText('Consistency')).toBeVisible();
  await page.getByRole('button', { name: 'Week' }).click(); await expect(page.locator('.trend-svg')).toBeVisible();
});

test('calendar: drag moves a task, resizing stores the real duration and keeps the estimate', async ({ page }) => {
  await openMenu(page, 'The Slate'); await page.getByRole('tab', { name: 'Calendar view' }).click();
  const ev = page.locator('.ev').filter({ hasText: `${T} Complete the Infinx market mapping` }).first();
  await ev.scrollIntoViewIfNeeded(); await expect(ev).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/calendar-before.png', fullPage: false });
  // move 1 hour later by dragging the body
  let b = (await ev.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 12); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + 12 + 30, { steps: 4 }); await page.mouse.move(b.x + b.width / 2, b.y + 12 + 56, { steps: 6 }); await page.mouse.up();
  const db = await dbClient();
  await expect.poll(async () => (await db.from('slate_tasks').select('due_time').like('title', `${T} Complete the Infinx%`).single()).data?.due_time, { timeout: 15000 }).toBe('17:00:00');
  // stretch from 30 minutes to 2 hours by dragging the bottom edge
  const ev2 = page.locator('.ev').filter({ hasText: `${T} Complete the Infinx market mapping` }).first(); await ev2.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
  b = (await ev2.boundingBox())!; const hx = b.x + b.width / 2, hy = b.y + b.height - 3;
  await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move(hx, hy + 40, { steps: 5 }); await page.mouse.move(hx, hy + 84, { steps: 6 }); await page.mouse.up();
  await expect.poll(async () => (await db.from('slate_tasks').select('sched_minutes').like('title', `${T} Complete the Infinx%`).single()).data?.sched_minutes, { timeout: 15000 }).toBe(120);
  const { data } = await db.from('slate_tasks').select('est_minutes,sched_minutes,due_time,reminder_time').like('title', `${T} Complete the Infinx%`).single();
  expect(data).toMatchObject({ est_minutes: 30, sched_minutes: 120, due_time: '17:00:00', reminder_time: '16:30:00' }); // estimate preserved; reminder moved with the task
  await expect(page.locator('.ev').filter({ hasText: `${T} Complete the Infinx` }).first()).toContainText('est 30 min');
  await page.screenshot({ path: 'test-results/shots/calendar-after.png', fullPage: false });
  // day / month views render and the recurring task shows up
  await page.getByRole('tab', { name: 'Month' }).click(); await expect(page.locator('.month .cell').first()).toBeVisible(); await expect(page.locator('.pill-ev').filter({ hasText: `${T} Pipeline review` }).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/calendar-month.png', fullPage: true });
  await page.getByRole('tab', { name: 'Day' }).click(); await expect(page.locator('.cal-col')).toHaveCount(1);
});

test('calendar: moving one occurrence of a recurring task leaves the series alone', async ({ page }) => {
  await openMenu(page, 'The Slate'); await page.getByRole('tab', { name: 'Calendar view' }).click(); await page.getByRole('tab', { name: 'Week' }).click();
  const db = await dbClient();
  const { data: t } = await db.from('slate_tasks').select('id,due_time').eq('title', `${T} Pipeline review`).single();
  const ev = page.locator('.ev').filter({ hasText: `${T} Pipeline review` }).first();
  if (await ev.count() === 0) { await page.getByRole('button', { name: 'Next' }).click(); }
  await ev.scrollIntoViewIfNeeded(); const b = (await ev.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 12); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + 40, { steps: 4 }); await page.mouse.move(b.x + b.width / 2, b.y + 12 + 112, { steps: 6 }); await page.mouse.up();
  await expect.poll(async () => (await db.from('slate_overrides').select('*').eq('task_id', t!.id)).data?.length, { timeout: 15000 }).toBe(1);
  expect((await db.from('slate_tasks').select('due_time').eq('id', t!.id).single()).data!.due_time).toBe('10:00:00'); // series unchanged
});

/** Paste text into a field exactly as the browser does when the user presses Ctrl+V. */
const pasteInto = (page: import('@playwright/test').Page, selector: string, text: string) => page.evaluate(([sel, t]) => {
  const el = document.querySelector(sel)!; const dt = new DataTransfer(); dt.setData('text/plain', t);
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, [selector, text] as const);

test('The Slate: pasting a list opens "Add many tasks" — Enter turns every line into its own task', async ({ page }) => {
  const db = await dbClient(); await openMenu(page, 'The Slate'); await expect(page.getByLabel('Add a task')).toBeVisible();
  // a single line is still just a quick-add: no dialog
  await pasteInto(page, 'input[aria-label="Add a task"]', `${T} Single line paste`); await expect(page.getByRole('dialog', { name: 'Add many tasks' })).toHaveCount(0);
  await page.getByLabel('Add a task').fill('');
  const list = `Tasks for today:\n1. ${T} Many A tomorrow at 8 PM\n2) ${T} Many B tomorrow\n- [ ] ${T} Many C\n\n• ${T} Many D at 9:15 pm tomorrow\n-`;
  await pasteInto(page, 'input[aria-label="Add a task"]', list);
  const dlg = page.getByRole('dialog', { name: 'Add many tasks' }); await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('status')).toContainText('4 tasks will be added'); await expect(dlg.getByRole('status')).toContainText('2 lines skipped'); // the heading and the bare "-"
  await expect(dlg.getByLabel('Preview').locator('.many-row')).toHaveCount(4); await expect(dlg.getByLabel('Preview')).toContainText(`${T} Many A`); await expect(dlg.getByLabel('Preview')).not.toContainText('1.'); // numbering removed
  await expect(dlg.getByRole('button', { name: 'Add 4 tasks' })).toBeEnabled();
  await page.screenshot({ path: 'test-results/shots/slate-add-many.png', fullPage: false });
  await dlg.getByLabel('Tasks, one per line').press('Enter'); // Enter = add them all
  await expect(page.getByText('Added 4 tasks')).toBeVisible(); await expect(dlg).toHaveCount(0);
  const { data: rows } = await db.from('slate_tasks').select('title,start_date,due_time,repeat').like('title', `${T} Many %`).order('title'); expect(rows).toHaveLength(4);
  expect(rows!.map((r) => r.title)).toEqual([`${T} Many A`, `${T} Many B`, `${T} Many C`, `${T} Many D`]);
  const day = (n: number) => { const d = new Date(`${rows![2].start_date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  expect(rows![0]).toMatchObject({ start_date: day(1), due_time: '20:00:00' }); expect(rows![1]).toMatchObject({ start_date: day(1), due_time: null }); expect(rows![3]).toMatchObject({ start_date: day(1), due_time: '21:15:00' });
  await expect(page.locator('.task').filter({ hasText: `${T} Many C` })).toBeVisible(); // today's one shows straight away
  // the button opens it empty; Add stays disabled until there is something; Shift+Enter makes a new line; the dialog can be filled by typing
  await page.getByRole('button', { name: 'Paste a list' }).click(); await expect(dlg.getByRole('button', { name: 'Add tasks' })).toBeDisabled();
  await dlg.getByLabel('Tasks, one per line').fill(`${T} Typed one`); await dlg.getByLabel('Tasks, one per line').press('Shift+Enter'); await dlg.getByLabel('Tasks, one per line').pressSequentially(`${T} Typed two`);
  await expect(dlg.getByRole('status')).toContainText('2 tasks will be added'); await dlg.getByRole('button', { name: 'Add 2 tasks' }).click(); await expect(page.getByText('Added 2 tasks')).toBeVisible();
  expect((await db.from('slate_tasks').select('id').like('title', `${T} Typed %`)).data).toHaveLength(2);
});

test('The Slate: easy / moderate / focus / extra focus written in a line sets the effort — colour and points — for a pasted list and for quick add', async ({ page }) => {
  const db = await dbClient(); await openMenu(page, 'The Slate'); await expect(page.getByLabel('Add a task')).toBeVisible();
  const list = [`Easy: ${T} Eff A tomorrow at 8 PM`, `Moderate - ${T} Eff B`, `${T} Eff C at 4pm focus`, `(extra focus) ${T} Eff D`, `Focus group with ${T} Eff F`].join('\n');
  await pasteInto(page, 'input[aria-label="Add a task"]', list);
  const dlg = page.getByRole('dialog', { name: 'Add many tasks' }); await expect(dlg).toBeVisible(); const prev = dlg.getByLabel('Preview');
  await expect(prev.locator('.many-row')).toHaveCount(5);
  const chip = (n: string) => prev.locator('.many-row').filter({ hasText: `Eff ${n}` }).locator('.effort-chip');
  await expect(chip('A')).toHaveText(/Easy · 5/); await expect(chip('B')).toHaveText(/Moderate · 10/); await expect(chip('C')).toHaveText(/Focus · 20/); await expect(chip('D')).toHaveText(/Extra Focus · 30/);
  await expect(chip('F'), 'a "Focus group" is a meeting, not an effort level').toHaveCount(0);
  await expect(prev.locator('.many-row').filter({ hasText: 'Eff A' })).not.toContainText('Easy:'); // the word is taken out of the title
  await page.waitForTimeout(700); /* after the dialog's fade-in has finished */
  expect(summarize(await contrastViolations(page, { min: 4.5 })), 'the preview, with its coloured effort chips, is readable').toEqual([]);
  await page.screenshot({ path: 'test-results/shots/slate-effort-words.png', fullPage: false });
  await dlg.getByLabel('Tasks, one per line').press('Enter'); await expect(page.getByText('Added 5 tasks')).toBeVisible(); await expect(dlg).toHaveCount(0);
  const { data: rows } = await db.from('slate_tasks').select('title,difficulty,xp,due_time').like('title', `%${T} Eff %`).order('title');
  expect(rows!.map((r) => [r.title, r.difficulty, r.xp])).toEqual([[`${T} Eff A`, 'easy', 5], [`${T} Eff B`, 'moderate', 10], [`${T} Eff C`, 'focus', 20], [`${T} Eff D`, 'extra_focus', 30], [`Focus group with ${T} Eff F`, 'moderate', 10]]);
  expect(rows![0].due_time).toBe('20:00:00'); expect(rows![2].due_time).toBe('16:00:00');
  // coloured by effort in the list (today's task: focus = amber), and the same words work in the quick-add box
  const c = page.locator('.task').filter({ hasText: `${T} Eff C` }); await expect(c).toBeVisible(); await expect(c.locator('i.diff')).toHaveCSS('background-color', 'rgb(232, 169, 58)'); await expect(c).toContainText('focus');
  await page.getByLabel('Add a task').fill(`Extra focus: ${T} Eff Q`); await page.getByLabel('Add a task').press('Enter'); await expect(page.getByText(/Extra Focus \(30 points\)/)).toBeVisible();
  const { data: q } = await db.from('slate_tasks').select('title,difficulty,xp').eq('title', `${T} Eff Q`).single(); expect(q).toMatchObject({ difficulty: 'extra_focus', xp: 30 });
  // ticking it done earns its points: the dashboard's points follow the level, not a flat number
  await page.locator('.task').filter({ hasText: `${T} Eff Q` }).getByRole('checkbox').click(); await expect.poll(async () => (await db.from('slate_done').select('task_id')).data?.length ?? 0).toBeGreaterThan(0);
});

test('The Slate: opens on your tasks — the dashboard slides in from the right only when asked', async ({ page }) => {
  await openMenu(page, 'The Slate');
  await expect(page.getByRole('tab', { name: 'List view' })).toHaveAttribute('aria-selected', 'true'); await expect(page.locator('.task').first()).toBeVisible();
  await expect(page.getByText('Productivity trends'), 'the dashboard is not in the way').toHaveCount(0); await expect(page.locator('.stat-tile')).toHaveCount(0);
  expect((await page.locator('.task').first().boundingBox())!.y, 'tasks are on the first screen, no scrolling').toBeLessThan(500);
  const dlg = page.getByRole('dialog', { name: 'Slate dashboard' });
  await page.getByRole('button', { name: /^Dashboard/ }).click(); await expect(dlg).toBeVisible(); await expect(dlg.getByText('Productivity trends')).toBeVisible();
  const box = (await dlg.boundingBox())!; expect(box.x + box.width, 'anchored to the right edge').toBeGreaterThan(page.viewportSize()!.width - 2); expect(box.x, 'leaves the page visible on the left').toBeGreaterThan(100);
  await page.keyboard.press('Escape'); await expect(dlg).toHaveCount(0);
  await page.getByRole('button', { name: 'Open the dashboard' }).click(); await expect(dlg).toBeVisible(); await dlg.getByRole('button', { name: 'Close' }).click(); await expect(dlg).toHaveCount(0); // the edge tab opens it too
  await page.getByRole('tab', { name: 'Calendar view' }).click(); await page.reload(); await expect(page.locator('.cal')).toBeVisible(); // remembers the last view
  await page.getByRole('tab', { name: 'List view' }).click();
});

test('calendar: tasks are ticked done straight from the calendar — timed, all-day and month chips — and it is saved', async ({ page }) => {
  const db = await dbClient(); const done = async (title: string) => { const { data: t } = await db.from('slate_tasks').select('id').eq('title', title).single(); return (await db.from('slate_done').select('undone_at').eq('task_id', t!.id)).data ?? []; };
  await openMenu(page, 'The Slate');
  await quickAddTask(page, `${T} Tick timed at 6 AM`, `${T} Tick timed`); await quickAddTask(page, `${T} Tick allday`, `${T} Tick allday`);
  await page.getByRole('tab', { name: 'Calendar view' }).click(); await page.getByRole('tab', { name: 'Week' }).click();
  // timed event
  const ev = page.locator('.ev').filter({ hasText: `${T} Tick timed` }).first(); await ev.scrollIntoViewIfNeeded(); await ev.getByRole('checkbox').check(); await expect(ev).toHaveClass(/done/);
  await expect.poll(async () => (await done(`${T} Tick timed`)).filter((r) => !r.undone_at).length, { timeout: 15000 }).toBe(1);
  await ev.getByRole('checkbox').uncheck(); await expect(ev).not.toHaveClass(/done/); await expect.poll(async () => (await done(`${T} Tick timed`)).filter((r) => !r.undone_at).length, { timeout: 15000 }).toBe(0); // reopen keeps the record, never deletes it
  expect((await done(`${T} Tick timed`)).length).toBe(1);
  await ev.focus(); await page.keyboard.press('Space'); await expect(ev).toHaveClass(/done/); // keyboard: Space ticks the focused event
  await expect.poll(async () => (await done(`${T} Tick timed`)).filter((r) => !r.undone_at).length, { timeout: 15000 }).toBe(1);
  // all-day chip
  const chip = page.locator('.allday .pill-ev').filter({ hasText: `${T} Tick allday` }).first(); await chip.scrollIntoViewIfNeeded(); await chip.getByRole('checkbox').check(); await expect(chip).toHaveClass(/done/);
  await expect.poll(async () => (await done(`${T} Tick allday`)).filter((r) => !r.undone_at).length, { timeout: 15000 }).toBe(1);
  // month chip (a day shows its first three chips; the early-morning task is among them)
  await page.getByRole('tab', { name: 'Month' }).click(); const mchip = page.locator('.month .pill-ev').filter({ hasText: `${T} Tick timed` }).first(); await mchip.scrollIntoViewIfNeeded(); await expect(mchip).toHaveClass(/done/); // ticked above, shown ticked here
  await mchip.getByRole('checkbox').uncheck(); await expect.poll(async () => (await done(`${T} Tick timed`)).filter((r) => !r.undone_at).length, { timeout: 15000 }).toBe(0);
  await mchip.getByRole('checkbox').check(); await expect.poll(async () => (await done(`${T} Tick timed`)).filter((r) => !r.undone_at).length, { timeout: 15000 }).toBe(1);
  await page.screenshot({ path: 'test-results/shots/calendar-ticks.png', fullPage: false });
});

test('calendar: dragging a task to another day changes its date — and the time stays', async ({ page }) => {
  const db = await dbClient(); await openMenu(page, 'The Slate');
  await quickAddTask(page, `${T} Drag across at 2 PM`, `${T} Drag across`);
  await page.getByRole('tab', { name: 'Calendar view' }).click(); await page.getByRole('tab', { name: 'Week' }).click();
  const days = await page.locator('.cal-col').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.day!)); const from = await page.locator('.cal-col.today').getAttribute('data-day'); const i = days.indexOf(from!);
  const j = i + 2 <= 6 ? i + 2 : i - 2; const ev = page.locator('.ev').filter({ hasText: `${T} Drag across` }).first(); await ev.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
  const b = (await ev.boundingBox())!; const colW = await page.locator('.cal-col').first().evaluate((e) => e.getBoundingClientRect().width); const x = b.x + b.width / 2, y = b.y + 12;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + ((j - i) * colW) / 3, y, { steps: 5 }); await page.mouse.move(x + ((j - i) * colW) * 0.7, y, { steps: 6 }); await page.mouse.move(x + (j - i) * colW, y, { steps: 6 }); await page.mouse.up();
  await expect.poll(async () => (await db.from('slate_tasks').select('start_date').like('title', `${T} Drag across%`).single()).data?.start_date, { timeout: 15000, message: 'the date changed to the day it was dropped on' }).toBe(days[j]);
  const { data } = await db.from('slate_tasks').select('due_time').like('title', `${T} Drag across%`).single(); expect(data!.due_time).toBe('14:00:00');
  await expect(page.locator('.cal-col').nth(j).locator('.ev').filter({ hasText: `${T} Drag across` })).toHaveCount(1); // and it is shown there
});

test('editor: "Move to" changes the date of a one-off, moves a single day of a recurring task, and can tick it done', async ({ page }) => {
  const db = await dbClient(); await openMenu(page, 'The Slate');
  // ---- one-off task
  await quickAddTask(page, `${T} Move me at 11 AM`, `${T} Move me`);
  await page.locator('.task').filter({ hasText: `${T} Move me` }).first().getByRole('button', { name: /^Edit/ }).click();
  const panel = page.getByRole('region', { name: 'This occurrence' }); await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Tomorrow' }).click(); const target = await panel.getByLabel('Move this occurrence to').inputValue(); await panel.getByRole('button', { name: 'Move', exact: true }).click();
  await expect.poll(async () => (await db.from('slate_tasks').select('start_date,due_time').like('title', `${T} Move me%`).single()).data?.start_date, { timeout: 15000 }).toBe(target);
  expect((await db.from('slate_tasks').select('due_time').like('title', `${T} Move me%`).single()).data!.due_time).toBe('11:00:00');
  // ---- tick from the editor
  await quickAddTask(page, `${T} Done in editor`, `${T} Done in editor`); await page.locator('.task').filter({ hasText: `${T} Done in editor` }).first().getByRole('button', { name: /^Edit/ }).click();
  await page.getByRole('region', { name: 'This occurrence' }).getByRole('checkbox').check();
  await expect.poll(async () => { const { data: t } = await db.from('slate_tasks').select('id').like('title', `${T} Done in editor%`).single(); return (await db.from('slate_done').select('undone_at').eq('task_id', t!.id)).data?.filter((r) => !r.undone_at).length; }, { timeout: 15000 }).toBe(1);
  await page.keyboard.press('Escape');
  // ---- one day of a recurring task: only that day moves, the series stays
  await quickAddTask(page, `${T} Standup every day at 8 AM`, `${T} Standup`);
  await page.locator('.task').filter({ hasText: `${T} Standup` }).first().getByRole('button', { name: /^Edit/ }).click();
  const p2 = page.getByRole('region', { name: 'This occurrence' }); await expect(p2.getByText('This day only')).toBeVisible(); await p2.getByRole('button', { name: 'Tomorrow' }).click(); const t2 = await p2.getByLabel('Move this occurrence to').inputValue(); await p2.getByRole('button', { name: 'Move', exact: true }).click();
  const { data: series } = await db.from('slate_tasks').select('id,start_date,due_time,repeat').like('title', `${T} Standup%`).single();
  await expect.poll(async () => (await db.from('slate_overrides').select('new_day,day').eq('task_id', series!.id)).data?.[0]?.new_day, { timeout: 15000 }).toBe(t2);
  expect((await db.from('slate_tasks').select('due_time,repeat').eq('id', series!.id).single()).data).toMatchObject({ due_time: '08:00:00', repeat: 'daily' }); // the series itself is untouched
  // ---- an all-day recurring task needs a time to move one day: it says so instead of failing silently
  await quickAddTask(page, `${T} Allday series every day`, `${T} Allday series`);
  await page.locator('.task').filter({ hasText: `${T} Allday series` }).first().getByRole('button', { name: /^Edit/ }).click();
  const p3 = page.getByRole('region', { name: 'This occurrence' }); await p3.getByRole('button', { name: 'Tomorrow' }).click(); await p3.getByRole('button', { name: 'Move', exact: true }).click(); await expect(p3.getByRole('alert')).toContainText('start time');
  await page.screenshot({ path: 'test-results/shots/slate-editor-move.png', fullPage: false });
});

test('The Slate dashboard: hovering Effort mix (and the day-by-day charts) names the tasks, not just a ratio', async ({ page }) => {
  // forget earlier tests' completions (test account only; the tasks stay): they would share — and crowd — the same slice
  { const c = await dbClient(); await c.from('slate_done').delete().not('id', 'is', null); }
  await openMenu(page, 'The Slate');
  for (const n of ['Effort A', 'Effort B']) await quickAddTask(page, `${T} ${n}`, `${T} ${n}`);
  for (const n of ['Effort A', 'Effort B']) await page.locator('.task').filter({ hasText: `${T} ${n}` }).first().getByRole('checkbox').first().check();
  const db = await dbClient(); await expect.poll(async () => (await db.from('slate_done').select('task_id').is('undone_at', null)).data?.length, { timeout: 15000 }).toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: /^Dashboard/ }).click(); const dlg = page.getByRole('dialog', { name: 'Slate dashboard' }); await expect(dlg.getByText('Effort mix')).toBeVisible();
  const card = dlg.locator('section', { hasText: 'Effort mix' }).first(); await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  // hover the pie itself, on the slice that holds the moderate tasks
  // the panel refetches once the server has confirmed the ticks — wait until it shows both tasks before hovering
  await expect(card.locator('.dn-big')).toHaveText('2', { timeout: 20000 });
  const n = await card.locator('.dn-arc').count(); expect(n).toBeGreaterThan(0); let named = false;
  for (let i = 0; i < n && !named; i++) { const pt = await pointInArc(page, i); if (!pt) continue; await page.mouse.move(0, 0); await page.mouse.move(pt.x, pt.y); const tip = page.locator('.viz-tip'); await expect(tip).toBeVisible();
    if ((await tip.innerText()).includes(`${T} Effort A`)) { named = true; await expect(tip.locator('.tip-list li').filter({ hasText: `${T} Effort B` })).toHaveCount(1); await expect(tip.locator('.tip-list-h')).toContainText('Completed tasks ('); } }
  expect(named, 'hovering the pie lists the tasks that slice is made of').toBe(true); await page.mouse.move(0, 0);
  // the legend entry for the slice shows the same list
  await card.locator('.dn-row').filter({ hasText: 'Moderate' }).hover(); await expect(page.locator('.viz-tip .tip-list li').filter({ hasText: `${T} Effort A` })).toHaveCount(1); await page.mouse.move(0, 0);
  // the day-by-day trend names the tasks done on that day
  const trend = dlg.locator('.trend-svg').first(); await trend.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); const tb = (await trend.boundingBox())!; await page.mouse.move(tb.x + tb.width - 20, tb.y + tb.height / 2);
  await expect(page.locator('.viz-tip .tip-list li').filter({ hasText: `${T} Effort A` }).first()).toBeVisible(); await page.mouse.move(0, 0);
  await page.screenshot({ path: 'test-results/shots/slate-effort-hover.png', fullPage: false });
});


// ---------------------------------------------------------------- delete, everywhere
type Db = Awaited<ReturnType<typeof dbClient>>;
async function mkCandidate(db: Db, name: string, mandate?: string) { const { data, error } = await db.rpc('slate_save_candidate', { p: { name, current_company: `${T} Co`, mandate_id: mandate ?? null } }); expect(error, `create ${name}`).toBeNull(); return data as string; }
async function mkMandate(db: Db, title: string) { const { data, error } = await db.rpc('slate_save_mandate', { p: { title, company: `${T} DelCo` } }); expect(error, `create mandate ${title}`).toBeNull(); return data as string; }
async function mkFile(db: Db, bucket: 'cvs' | 'jds', ownerId: string, userId: string, name: string, mandateId?: string) {
  const path = `${userId}/${ownerId}/${Date.now()}-${name}`; const up = await db.storage.from(bucket).upload(path, MINI_PDF, { contentType: 'application/pdf' }); expect(up.error, `upload ${name}`).toBeNull();
  const row = bucket === 'cvs' ? await db.from('candidate_files').insert({ candidate_id: ownerId, mandate_id: null, kind: 'cv', file_name: name, path, size: MINI_PDF.length, mime: 'application/pdf' }).select('id').single()
    : await db.from('mandate_documents').insert({ mandate_id: mandateId ?? ownerId, kind: 'jd', file_name: name, path, size: MINI_PDF.length, mime: 'application/pdf' }).select('id').single();
  expect(row.error, `record ${name}`).toBeNull(); return { path, id: row.data!.id as string };
}
const inStorage = async (db: Db, bucket: string, path: string) => !(await db.storage.from(bucket).createSignedUrl(path, 30)).error;
const typeDelete = async (dlg: import('@playwright/test').Locator) => { const go = dlg.getByRole('button', { name: /Delete permanently/ }); await expect(go).toBeDisabled(); await dlg.getByLabel(/Type DELETE/).fill('delete'); await expect(go).toBeEnabled(); await go.click(); };

test('delete: a candidate goes completely — typed confirmation, CV leaves storage, other people and the mandate stay', async ({ page }) => {
  const db = await dbClient(); const uid = (await db.auth.getUser()).data.user!.id;
  const m = await mkMandate(db, `${T} Del Mandate A`); const gone = await mkCandidate(db, `${TA} Delia Gone`, m); const stays = await mkCandidate(db, `${TA} Keith Stays`, m);
  const cv = await mkFile(db, 'cvs', gone, uid, 'delia-cv.pdf'); await db.from('comments').insert({ mandate_id: m, candidate_id: gone, body: 'to be deleted with her' });
  expect(await inStorage(db, 'cvs', cv.path)).toBe(true);
  await openMenu(page, 'Talent Pool'); await page.getByLabel('Search candidates').fill(`${TA} Delia`); await page.getByRole('button', { name: /Open .*Delia Gone/ }).click();
  await expect(page.getByRole('heading', { name: new RegExp('Delia Gone') })).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const dlg = page.getByRole('dialog'); await expect(dlg).toContainText('This cannot be undone'); await expect(dlg).toContainText('1 CV file'); await expect(dlg).toContainText('1 mandate'); await expect(dlg).toContainText('1 comment');
  await expect(dlg).toContainText('every other candidate on them'); await expect(dlg.getByRole('button', { name: /Download a copy first/ })).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/delete-candidate.png', fullPage: false });
  await dlg.getByRole('button', { name: 'Cancel' }).click(); expect((await db.from('candidates').select('id').eq('id', gone)).data).toHaveLength(1); // cancelling deletes nothing
  await page.getByRole('button', { name: 'Delete', exact: true }).click(); await typeDelete(page.getByRole('dialog'));
  await expect(page.getByText(/Deleted .*Delia Gone/)).toBeVisible(); await expect(page).toHaveURL(/\/talent$/);
  expect((await db.from('candidates').select('id').eq('id', gone)).data).toHaveLength(0);
  for (const t of ['candidate_files', 'comments', 'candidate_mandates', 'candidate_status_history']) expect((await db.from(t).select('id').eq('candidate_id', gone)).data, `${t} removed with the candidate`).toHaveLength(0);
  expect(await inStorage(db, 'cvs', cv.path), 'the CV file is gone from storage').toBe(false);
  expect((await db.from('candidates').select('id').eq('id', stays)).data).toHaveLength(1); expect((await db.from('candidate_mandates').select('id').eq('candidate_id', stays)).data).toHaveLength(1); expect((await db.from('mandates').select('id').eq('id', m)).data).toHaveLength(1);
  await page.getByLabel('Search candidates').fill(`${TA} Delia`); await expect(page.getByText('No candidates match')).toBeVisible();
});

test('delete: remove a candidate from one mandate, delete a CV, delete a comment — each asks first and touches only itself', async ({ page }) => {
  const db = await dbClient(); const uid = (await db.auth.getUser()).data.user!.id;
  const m1 = await mkMandate(db, `${T} Del Mandate B1`); const m2 = await mkMandate(db, `${T} Del Mandate B2`); const c = await mkCandidate(db, `${TA} Ivy Partial`, m1);
  await db.rpc('slate_save_candidate', { p: { id: c, name: `${TA} Ivy Partial`, mandate_id: m2 } });
  const cv1 = await mkFile(db, 'cvs', c, uid, 'ivy-one.pdf'); const cv2 = await mkFile(db, 'cvs', c, uid, 'ivy-two.pdf'); await db.from('comments').insert([{ mandate_id: m1, candidate_id: c, body: `${T} keep this note` }, { mandate_id: m1, candidate_id: c, body: `${T} drop this note` }]);
  await openMenu(page, 'Talent Pool'); await page.getByLabel('Search candidates').fill(`${TA} Ivy`); await page.getByRole('button', { name: /Open .*Ivy Partial/ }).click();
  // a comment
  const note = page.locator('.tl-item').filter({ hasText: `${T} drop this note` }); await expect(note).toBeVisible();
  await note.getByRole('button', { name: 'Delete this comment' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Comment deleted')).toBeVisible(); await expect(note).toHaveCount(0); await expect(page.getByText(`${T} keep this note`)).toBeVisible();
  // a CV: cancel first (nothing happens), then confirm
  await page.getByRole('tab', { name: /Documents/ }).click();
  await page.getByRole('button', { name: 'Delete ivy-one.pdf' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click(); await expect(page.getByText('ivy-one.pdf')).toBeVisible(); expect(await inStorage(db, 'cvs', cv1.path)).toBe(true);
  await page.getByRole('button', { name: 'Delete ivy-one.pdf' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Delete CV' }).click();
  await expect(page.getByText('CV deleted')).toBeVisible(); await expect(page.getByText('ivy-one.pdf')).toHaveCount(0); await expect(page.getByText('ivy-two.pdf')).toBeVisible();
  expect(await inStorage(db, 'cvs', cv1.path)).toBe(false); expect(await inStorage(db, 'cvs', cv2.path)).toBe(true);
  // one mandate link: the person and the other link stay
  await page.getByRole('button', { name: /Remove from this mandate/ }).first().click(); await expect(page.getByRole('dialog')).toContainText('stays in your Talent Pool'); await page.getByRole('dialog').getByRole('button', { name: 'Remove from mandate' }).click();
  await expect(page.getByText('Removed from the mandate')).toBeVisible();
  const links = (await db.from('candidate_mandates').select('mandate_id').eq('candidate_id', c)).data!; expect(links).toHaveLength(1);
  expect((await db.from('candidates').select('id').eq('id', c)).data).toHaveLength(1); expect((await db.from('mandates').select('id').in('id', [m1, m2])).data).toHaveLength(2);
});

test('delete: a mandate — candidates stay unless you tick the box; the JD file leaves storage; an empty company goes too', async ({ page }) => {
  const db = await dbClient(); const uid = (await db.auth.getUser()).data.user!.id;
  const mA = await mkMandate(db, `${T} Del Mandate C`); const only = await mkCandidate(db, `${TA} Olga Only`, mA); const shared = await mkCandidate(db, `${TA} Sam Shared`, mA);
  const other = await mkMandate(db, `${T} Del Mandate D`); await db.rpc('slate_save_candidate', { p: { id: shared, name: `${TA} Sam Shared`, mandate_id: other } });
  const jd = await mkFile(db, 'jds', mA, uid, 'jd-del.pdf');
  // first: delete WITHOUT the option → both people stay in the pool
  await openMenu(page, 'Mandates'); await page.getByPlaceholder(/Search title/).fill(`${T} Del Mandate C`); await page.getByRole('button', { name: new RegExp(`${T} Del Mandate C`) }).click();
  await expect(page.getByText(`${T} Del Mandate C`).first()).toBeVisible(); await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
  let dlg = page.getByRole('dialog'); await expect(dlg).toContainText('2 candidates stay in your Talent Pool'); await expect(dlg).toContainText('1 job-description file'); await expect(dlg.getByLabel(/Also delete the 1 candidate who is only on this mandate/)).not.toBeChecked();
  await page.screenshot({ path: 'test-results/shots/delete-mandate.png', fullPage: false });
  await typeDelete(dlg); await expect(page.getByText(/Deleted .*Del Mandate C/)).toBeVisible(); await expect(page).toHaveURL(/\/mandates$/);
  expect((await db.from('mandates').select('id').eq('id', mA)).data).toHaveLength(0); expect((await db.from('mandate_documents').select('id').eq('mandate_id', mA)).data).toHaveLength(0);
  expect(await inStorage(db, 'jds', jd.path), 'the JD file is gone from storage').toBe(false);
  expect((await db.from('candidates').select('id').in('id', [only, shared])).data, 'people stay by default').toHaveLength(2); expect((await db.from('candidate_mandates').select('id').eq('candidate_id', only)).data).toHaveLength(0);
  // second: a new mandate with the same two kinds of people, deleted WITH the option → only the exclusive one goes
  const mE = await mkMandate(db, `${T} Del Mandate E`); await db.rpc('slate_save_candidate', { p: { id: only, name: `${TA} Olga Only`, mandate_id: mE } }); await db.rpc('slate_save_candidate', { p: { id: shared, name: `${TA} Sam Shared`, mandate_id: mE } });
  await page.reload(); await page.getByPlaceholder(/Search title/).fill(`${T} Del Mandate E`); await page.getByRole('button', { name: new RegExp(`${T} Del Mandate E`) }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).first().click(); dlg = page.getByRole('dialog'); await dlg.getByLabel(/Also delete the 1 candidate who is only on this mandate/).check();
  await typeDelete(dlg); await expect(page.getByText(/Deleted .*Del Mandate E” and 1 candidate/)).toBeVisible();
  expect((await db.from('candidates').select('id').eq('id', only)).data, 'the person only on this mandate went').toHaveLength(0);
  expect((await db.from('candidates').select('id').eq('id', shared)).data, 'the person also on another mandate stayed').toHaveLength(1); expect((await db.from('mandates').select('id').eq('id', other)).data).toHaveLength(1);
});

test('delete: a task (and its sub-tasks), an agency and an unused company — each with its own confirmation', async ({ page }) => {
  const db = await dbClient(); const uid = (await db.auth.getUser()).data.user!.id;
  const { data: parent } = await db.from('slate_tasks').insert({ title: `${T} Doomed parent`, start_date: today, repeat: 'once', est_minutes: 30 }).select('id').single();
  await db.from('slate_tasks').insert({ title: `${T} Doomed child`, start_date: today, repeat: 'once', est_minutes: 15, parent_id: parent!.id });
  await openMenu(page, 'The Slate'); await page.getByRole('button', { name: `Edit ${T} Doomed parent` }).click();
  const drawer = page.getByRole('dialog'); await expect(drawer.getByRole('button', { name: 'Archive' })).toBeVisible(); // archiving is still there
  await drawer.getByRole('button', { name: 'Delete', exact: true }).click(); const dlg = page.getByRole('dialog').last(); await expect(dlg).toContainText('1 sub-task');
  await typeDelete(dlg); await expect(page.getByText(/Deleted .*Doomed parent” and 1 sub-task/)).toBeVisible();
  expect((await db.from('slate_tasks').select('id').like('title', `${T} Doomed%`)).data).toHaveLength(0);
  // agency + company in Settings
  const ag = await db.rpc('slate_upsert_agency', { p_name: `${T} Gone Agency`, p_kind: 'agency' }); expect(ag.error).toBeNull();
  await db.rpc('slate_upsert_company', { p_name: `${T} Unused Co` });
  await mkMandate(db, `${T} Del Keeper`); // keeps the company ${T} DelCo in use
  await page.reload(); await openMenu(page, 'Settings'); await page.getByRole('tab', { name: 'Agencies & companies' }).click();
  await page.getByRole('button', { name: `Delete ${T} Gone Agency` }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click(); await expect(page.getByText(`Deleted “${T} Gone Agency”`)).toBeVisible();
  expect((await db.from('agencies').select('id').eq('name', `${T} Gone Agency`)).data).toHaveLength(0);
  await expect(page.getByRole('button', { name: `Delete ${T} DelCo` }), 'a company used by a mandate cannot be deleted').toBeDisabled();
  await page.getByRole('button', { name: `Delete ${T} Unused Co` }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click(); await expect(page.getByText('Company deleted')).toBeVisible();
  expect((await db.from('companies').select('id').eq('name', `${T} Unused Co`)).data).toHaveLength(0);
  void uid;
});

test('delete: select several candidates and several mandates, delete them together behind one typed confirmation', async ({ page }) => {
  const db = await dbClient();
  const ids = await Promise.all([1, 2, 3].map((i) => mkCandidate(db, `${TA} Bulk Cand${'abc'[i - 1]}`))); const keep = await mkCandidate(db, `${TA} Bulk Keeper`);
  await openMenu(page, 'Talent Pool'); await page.getByLabel('Search candidates').fill(`${TA} Bulk`); await expect(page.getByRole('button', { name: /Open .*Bulk Keeper/ })).toBeVisible();
  await page.getByRole('button', { name: 'Select', exact: true }).click(); const bar = page.getByRole('region', { name: 'Selection' }); await expect(bar).toContainText('Tick the candidates');
  await expect(bar.getByRole('button', { name: /^Delete/ })).toBeDisabled();
  for (const n of ['Canda', 'Candb', 'Candc']) await page.getByRole('checkbox', { name: new RegExp(`Select .*Bulk ${n}`) }).click();
  await expect(bar).toContainText('3 candidates selected'); await page.screenshot({ path: 'test-results/shots/delete-bulk.png', fullPage: false });
  // clicking a card while selecting selects it; it does not open the profile
  await expect(page).toHaveURL(/\/talent(\?|$)/);
  await bar.getByRole('button', { name: /^Delete 3/ }).click(); const dlg = page.getByRole('dialog'); await expect(dlg).toContainText('Delete 3 candidates permanently'); await typeDelete(dlg);
  await expect(page.getByText('Deleted 3 candidates')).toBeVisible();
  expect((await db.from('candidates').select('id').in('id', ids)).data).toHaveLength(0); expect((await db.from('candidates').select('id').eq('id', keep)).data, 'the one not ticked stays').toHaveLength(1);
  await expect(page.getByRole('region', { name: 'Selection' })).toHaveCount(0); // select mode ends
  // mandates
  const ms = [await mkMandate(db, `${T} Del Bulk F`), await mkMandate(db, `${T} Del Bulk G`)]; const mk = await mkMandate(db, `${T} Del Bulk Keep`);
  await page.reload(); await openMenu(page, 'Mandates'); await page.getByPlaceholder(/Search title/).fill(`${T} Del Bulk`); await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('checkbox', { name: `Select ${T} Del Bulk F` }).click(); await page.getByRole('checkbox', { name: `Select ${T} Del Bulk G` }).click();
  await page.getByRole('region', { name: 'Selection' }).getByRole('button', { name: /^Delete 2/ }).click(); await expect(page.getByRole('dialog')).toContainText('Delete 2 mandates permanently'); await typeDelete(page.getByRole('dialog'));
  await expect(page.getByText('Deleted 2 mandates')).toBeVisible();
  expect((await db.from('mandates').select('id').in('id', ms)).data).toHaveLength(0); expect((await db.from('mandates').select('id').eq('id', mk)).data).toHaveLength(1);
});

test('SOP: autosaves and survives a reload', async ({ page }) => {
  await openMenu(page, 'SOP'); const ta = page.getByLabel('SOP content');
  await ta.fill(`${T} Step 1: Intake call within 24 hours.\nStep 2: Share JD.`);
  await expect(page.getByText(/^Saved/)).toBeVisible({ timeout: 15000 });
  await page.reload(); await expect(page.getByLabel('SOP content')).toHaveValue(new RegExp(`${T} Step 1`));
  await page.getByLabel('SOP content').fill(`${T} Step 1: edited.`); await expect(page.getByText(/^Saved/)).toBeVisible({ timeout: 15000 });
  await page.reload(); await expect(page.getByLabel('SOP content')).toHaveValue(`${T} Step 1: edited.`);
});

test('settings: preferences persist, a new source is usable, push state shown, export downloads', async ({ page }) => {
  test.setTimeout(300_000);
  await openMenu(page, 'Settings');
  await page.getByLabel('Idle alert after (days)').fill('4'); await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText('Preferences saved')).toBeVisible();
  await page.reload(); await expect(page.getByLabel('Idle alert after (days)')).toHaveValue('4');
  await page.getByLabel('Idle alert after (days)').fill('5'); await page.getByRole('button', { name: 'Save preferences' }).click(); await expect(page.getByText('Preferences saved')).toBeVisible();
  await page.getByRole('tab', { name: 'Lists & stages' }).click(); await page.getByPlaceholder(/Add a source/).fill(`${T} Headhunt`); await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('input[aria-label="Source name"]').last()).toHaveValue(`${T} Headhunt`);
  await page.getByRole('button', { name: 'Recruitment stages' }).click(); await expect(page.locator('input[aria-label="Stage name"]').first()).toHaveValue('Sourced');
  await page.getByRole('button', { name: 'Rejection reasons' }).click(); await expect(page.locator('input[aria-label="Reason name"]').first()).toHaveValue('Interview rejection');
  await page.getByRole('tab', { name: 'Notifications' }).click(); await expect(page.getByText(/devices? registered/)).toBeVisible(); await expect(page.getByText('Push reminders')).toBeVisible();
  await page.getByRole('tab', { name: 'Data & security' }).click();
  const dl = page.waitForEvent('download', { timeout: 240_000 }); /* the export reads every table, so it grows with the audit log — which only ever grows (the test account's has passed 28,000 rows after many runs; yours has a few hundred) */ await page.getByRole('button', { name: /Download everything/ }).click(); const d = await dl; expect(d.suggestedFilename()).toMatch(/the-slate-export-.*\.json/);
  await page.screenshot({ path: 'test-results/shots/settings.png', fullPage: true });
});

test('mandates page: "Active" counts every mandate whose status is Active (On track + Idle + Overdue) — and each tile opens exactly the list it counts', async ({ page }) => {
  const db = await dbClient();
  const n = async (q: PromiseLike<{ count: number | null }>) => (await q).count!;
  const total = await n(db.from('mandates').select('*', { count: 'exact', head: true }));
  const active = await n(db.from('mandates').select('*', { count: 'exact', head: true }).eq('status', 'active'));
  const hold = await n(db.from('mandates').select('*', { count: 'exact', head: true }).eq('status', 'on_hold'));
  const closed = await n(db.from('mandates').select('*', { count: 'exact', head: true }).in('status', ['closed', 'cancelled']));
  expect(active + hold + closed).toBe(total);
  await page.goto('/mandates');
  const tile = (label: string) => page.locator('.kpis .kpi').filter({ has: page.locator('.l', { hasText: new RegExp(`^${label}$`) }) });
  const val = async (label: string) => Number(await tile(label).locator('.n').innerText());
  await expect(tile('Total').locator('.n')).toHaveText(String(total));
  expect(await val('Active')).toBe(active); expect(await val('On hold')).toBe(hold); expect(await val('Closed')).toBe(closed);
  expect((await val('On track')) + (await val('Idle')) + (await val('Overdue'))).toBe(active);
  expect((await val('Active')) + (await val('On hold')) + (await val('Closed'))).toBe(await val('Total'));
  // a tile and the list it opens always agree
  for (const label of ['Total', 'Active', 'On track', 'Idle', 'Overdue', 'On hold', 'Closed']) {
    const want = await val(label); await tile(label).click();
    await expect(page.locator('.mcard')).toHaveCount(want);
  }
});
test('the page name beside the logo is bold and ALL CAPS on every page', async ({ page }) => {
  await page.goto('/');
  for (const [menu, shown] of [['Dashboard', 'DASHBOARD'], ['Mandates', 'MANDATES'], ['Talent Pool', 'TALENT POOL'], ['The Slate', 'THE SLATE'], ['SOP', 'SOP'], ['Settings', 'SETTINGS']] as const) {
    if (menu !== 'Dashboard') await openMenu(page, menu); const t = page.locator('.page-title'); await expect(t).toBeVisible();
    await expect(t, menu).toHaveText(shown, { useInnerText: true }); const cs = await t.evaluate((e) => { const c = getComputedStyle(e); return { w: Number(c.fontWeight), tt: c.textTransform }; });
    expect(cs.tt, `${menu}: upper-case`).toBe('uppercase'); expect(cs.w, `${menu}: bold`).toBeGreaterThanOrEqual(700);
  }
});

test('one scroller: no page, tab bar, table or calendar has a scroll bar of its own — only the page scrolls', async ({ page }) => {
  await seedDashboard(await dbClient());
  /** elements that scroll (or could) in the up-down direction, outside dialogs and pop-ups, which are meant to */
  const inner = () => page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => {
    if (el.closest('.modal, .drawer, .drawer-wrap, .scrim, [role=dialog], [role=listbox], .toasts, .viz-tip')) return false; const cs = getComputedStyle(el); if (cs.position === 'absolute' && /(auto|scroll)/.test(cs.overflowY)) return false;
    return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight; }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 3).join('.')} (${el.clientHeight} of ${el.scrollHeight}px)`));
  const visit = async (label: string, go: () => Promise<void>) => { await go(); await page.waitForTimeout(900); expect(await inner(), `${label}: an up-down scroll bar of its own`).toEqual([]); };
  await visit('dashboard — mandates', async () => { await page.goto('/'); await expect(page.locator('.donut-svg').first()).toBeVisible(); });
  await visit('dashboard — candidates', async () => { await page.goto('/?tab=candidates'); await expect(page.locator('.fn-row').first()).toBeVisible(); });
  await visit('mandates', async () => { await page.goto('/mandates'); await expect(page.locator('.mcard').first()).toBeVisible(); });
  await visit('a mandate', async () => { await page.locator('.mcard').first().click(); await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible(); });
  await visit('talent pool', async () => { await page.goto('/talent'); await expect(page.locator('.ccard').first()).toBeVisible(); });
  await visit('a candidate', async () => { await page.locator('.ccard').first().click(); await expect(page).toHaveURL(/\/talent\//); });
  await visit('the slate — list', async () => { await page.goto('/slate'); await expect(page.getByRole('heading', { name: 'The Slate', level: 1 })).toBeVisible(); });
  await visit('the slate — calendar', async () => { await page.getByRole('tab', { name: 'Calendar view' }).click(); await expect(page.locator('.cal-head')).toBeVisible(); });
  await visit('sop', async () => { await page.goto('/sop'); await page.waitForTimeout(600); });
  for (const t of ['Preferences', 'Notifications', 'Lists & stages', 'Agencies & companies', 'Data & security']) await visit(`settings — ${t}`, async () => { await page.goto('/settings'); await page.getByRole('tab', { name: t }).click(); });
});

test('the Slate calendar grid is one aligned grid: header day columns sit exactly over the body columns, and the body has no scroll bar of its own', async ({ page }) => {
  for (const vp of [{ width: 1440, height: 900 }, { width: 1100, height: 800 }]) {
    await page.setViewportSize(vp); await page.goto('/slate'); await page.getByRole('tab', { name: 'Calendar view' }).click(); await expect(page.locator('.cal-head')).toBeVisible(); await page.waitForTimeout(500);
    const g = await page.evaluate(() => { const box = (e: Element) => { const b = e.getBoundingClientRect(); return [b.left, b.width]; }; const body = document.querySelector('.cal-body')!; return { heads: [...document.querySelectorAll('.cal-head > div')].map(box), cols: [...body.children].map(box), overflowY: getComputedStyle(body).overflowY, clientW: body.clientWidth, offsetW: (body as HTMLElement).offsetWidth }; });
    expect(g.heads.length).toBe(g.cols.length); g.heads.forEach((h, i) => { expect(Math.abs(h[0] - g.cols[i][0]), `column ${i}: left edge (${vp.width}px)`).toBeLessThan(0.6); expect(Math.abs(h[1] - g.cols[i][1]), `column ${i}: width (${vp.width}px)`).toBeLessThan(0.6); });
    expect(['visible', 'clip'], 'the body does not scroll by itself').toContain(g.overflowY); expect(g.offsetW - g.clientW, 'no scroll-bar gutter').toBeLessThan(1);
  }
});

test('no horizontal overflow and the menu works on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  for (const path of ['/', '/mandates', '/talent', '/slate', '/sop', '/settings']) {
    await page.goto(path); await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible(); await page.waitForTimeout(1200); // let the page's own content (e.g. the SOP's saved-at chip) arrive before measuring
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); expect(over, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1);
  }
  await page.goto('/mandates'); await page.screenshot({ path: 'test-results/shots/mobile-mandates.png', fullPage: false });
});

test('day and night: the top-bar button switches the whole app, the choice is remembered after a reload, night is the default, and the theme script loads first', async ({ page }) => {
  await page.goto('/'); await page.evaluate(() => localStorage.removeItem('slate.theme')); await page.reload();
  const html = page.locator('html'); const canvas = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const lum = (c: string) => { const [r, g, b] = (c.match(/\d+(?:\.\d+)?/g) ?? ['0', '0', '0']).map(Number); return (r + g + b) / 3; };
  await expect(html).toHaveAttribute('data-theme', 'dark'); expect(lum(await canvas())).toBeLessThan(40); // night is the default
  await page.getByRole('button', { name: 'Switch to day mode' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light'); await expect(page.getByRole('button', { name: 'Switch to night mode' })).toBeVisible(); expect(lum(await canvas())).toBeGreaterThan(200);
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'light'); expect(await page.evaluate(() => localStorage.getItem('slate.theme'))).toBe('light');
  await page.reload(); await expect(html).toHaveAttribute('data-theme', 'light'); // remembered
  const order = await page.evaluate(() => { const h = [...document.head.querySelectorAll('script')].map((x) => x.getAttribute('src') ?? ''); return { init: h.findIndex((x) => x.endsWith('/theme-init.js')), app: h.findIndex((x) => /assets\/index-.*\.js$/.test(x)) }; });
  expect(order.init, 'the theme script is in the head').toBeGreaterThanOrEqual(0); expect(order.init, 'and comes before the app bundle, so there is no flash').toBeLessThan(order.app === -1 ? 99 : order.app);
  await page.getByRole('button', { name: 'Switch to night mode' }).click(); await expect(html).toHaveAttribute('data-theme', 'dark'); expect(lum(await canvas())).toBeLessThan(40);
  await page.reload(); await expect(html).toHaveAttribute('data-theme', 'dark');
});
const readabilityRun = async (page: import('@playwright/test').Page) => {
  const bad: string[] = [];
  // a toast that is still fading in or out is half transparent and would read as low contrast: wait until the toasts are gone (or fully shown) before measuring
  const check = async (label: string) => { await expect.poll(() => page.locator('.toasts > .toast').count(), { timeout: 15_000 }).toBe(0).catch(() => undefined); await page.waitForTimeout(250); let found = summarize(await contrastViolations(page, { min: 4.5 })); if (found.length) { await page.waitForTimeout(1500); found = summarize(await contrastViolations(page, { min: 4.5 })); } /* a line that has only just appeared (a reminder, a toast) is half transparent for a moment: look again before calling it low contrast */ for (const v of found) bad.push(`${label}: ${v.ratio}:1 (need ${v.need}) ${v.where} "${v.text}" ${v.fg} on ${v.bg}`); };
  await page.goto('/'); await expect(page.locator('.donut-svg').first()).toBeVisible(); await check('dashboard');
  await page.locator('.tabs').getByRole('tab', { name: 'Candidates' }).click(); await expect(page.getByText('Source mix')).toBeVisible(); await check('dashboard candidates');
  await seedDashboard(await dbClient()); await page.goto('/'); await expect(page.locator('.treemap .tm-tile').first()).toBeVisible(); await check('dashboard with data'); await page.goto('/?tab=candidates'); await expect(page.locator('.fn-row').first()).toBeVisible(); await check('candidates with data');
  for (const [label, name] of [['mandates', 'Mandates'], ['talent', 'Talent Pool'], ['slate', 'The Slate'], ['sop', 'SOP'], ['settings', 'Settings']] as const) { await openMenu(page, name); await page.waitForTimeout(700); await check(label); }
  await openMenu(page, 'The Slate'); await page.getByRole('button', { name: /^Dashboard/ }).click(); await expect(page.getByRole('dialog', { name: 'Slate dashboard' })).toBeVisible(); await page.waitForTimeout(600); await check('slate dashboard drawer'); await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Calendar view' }).click(); await page.waitForTimeout(600); await check('slate calendar'); await page.locator('.ev').first().click(); await expect(page.getByRole('region', { name: 'This occurrence' })).toBeVisible(); await check('task editor with the occurrence panel'); await page.keyboard.press('Escape'); await page.getByRole('tab', { name: 'List view' }).click();
  await openMenu(page, 'Mandates'); await page.getByRole('button', { name: 'New mandate' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await page.waitForTimeout(600); await check('new mandate dialog'); /* after the dialog's fade-in has finished */ await page.keyboard.press('Escape');
  // the dashboard in its forest-green skin, as a page and as a side panel
  await page.goto('/'); await expect(page.locator('.dash-skin .donut-svg').first()).toBeVisible(); await page.waitForTimeout(800); await check('dashboard skin');
  await page.goto('/?tab=candidates'); await expect(page.locator('.dash-skin .fn-row').first()).toBeVisible(); await page.waitForTimeout(800); await check('dashboard skin: candidates');
  // select mode, bulk delete, bulk CV queue, fit scores and delete dialogs
  await openMenu(page, 'Talent Pool'); await page.getByRole('button', { name: 'Select', exact: true }).click(); await page.getByRole('checkbox').first().click(); await page.waitForTimeout(300); await check('talent select mode');
  await page.getByRole('region', { name: 'Selection' }).getByRole('button', { name: /^Delete \d/ }).click(); await expect(page.getByRole('dialog')).toContainText('cannot be undone'); await page.waitForTimeout(600); await check('bulk delete dialog'); /* after the dialog's fade-in has finished */ await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click(); await page.getByRole('button', { name: 'Selecting' }).click();
  await cvInput(page).setInputFiles([FIT('cv-cfo-strong.pdf'), FIT('cv-dev.pdf'), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]); await expect(page.getByRole('dialog').locator('.modal-f [role=status]')).not.toContainText('Reading', { timeout: 60_000 }); await page.waitForTimeout(700); await check('bulk CV queue'); /* buttons change colour over a moment when they become usable */
  page.once('dialog', (d) => d.accept()); await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
  await openMenu(page, 'Mandates'); await page.getByPlaceholder(/Search title/).fill('Senior Backend Engineer');
  if (await page.getByRole('button', { name: /Senior Backend Engineer/ }).count()) {
    await page.getByRole('button', { name: /Senior Backend Engineer/ }).first().click(); await expect(page.locator('.fit').first()).toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(500); await check('mandate with fit scores');
    await page.locator('button.fit').first().click(); await expect(page.locator('.fit-reasons li').first()).toBeVisible(); await page.waitForTimeout(400); await check('fit report');
    await page.getByRole('button', { name: /^Record what you found on/ }).first().click(); await expect(page.getByLabel('What the candidate said')).toBeVisible(); await page.waitForTimeout(500); await check('fit report with a finding being recorded'); await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Add', exact: true }).first().click(); await expect(page.getByRole('heading', { name: 'What else to look for in the CVs' })).toBeVisible(); await page.waitForTimeout(600); await check('extra criteria dialog'); await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('cannot be undone'); await page.waitForTimeout(600); await check('mandate delete dialog'); /* after the dialog's fade-in has finished */ await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  }
  await page.getByRole('button', { name: 'Open menu' }).click(); await page.waitForTimeout(300); await check('menu');
  expect(bad, bad.join('\n')).toEqual([]);
};
test('readability: no text is below WCAG AA contrast on the green page — dashboards, lists, forms, menu and dialogs', async ({ page }) => { test.setTimeout(240_000); await readabilityRun(page); });
test('day mode: the same screens in the golden-and-green day theme — no text below WCAG AA contrast', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => { try { localStorage.setItem('slate.theme', 'light'); } catch { /* storage blocked */ } });
  await seedDashboard(await dbClient());
  await page.goto('/slate'); await quickAddTask(page, `Call the day-mode client today 5pm ${T}`, 'Call the day-mode client'); // a timed task, so the calendar has something to open
  await readabilityRun(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});
