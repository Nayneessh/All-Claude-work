import { test, expect } from '@playwright/test';
import { dbClient, MINI_PDF, openMenu } from './helpers';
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
  await page.getByLabel('Hiring manager level').selectOption('CXO / C-suite');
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
  expect(data).toMatchObject({ positions: 2, urgency: 'Critical', location: 'Mumbai', work_mode: 'Hybrid', reporting_to: 'CEO', span: '12', budget: '2 crore', confidential: true, started_on: today });
  expect(data!.consultants).toEqual([`${T} Search Partners`]); expect(data!.jd_file_name).toBe('jd-v1.pdf'); expect(data!.last_activity_at).toBeTruthy();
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
  await page.locator('input[type=file][hidden]').first().setInputFiles({ name: 'jd-v2.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK\u0003\u0004 test') });
  await page.getByRole('button', { name: 'Replace' }).last().click().catch(() => {});
  await expect(page.getByText('jd-v2.docx').first()).toBeVisible();
  await expect(page.getByText(/1 earlier version/)).toBeVisible();
  const db = await dbClient();
  const { data: mm } = await db.from('mandates').select('id').like('title', `${T}%`).single();
  const { data } = await db.from('mandate_documents').select('file_name,is_current').eq('mandate_id', mm!.id).order('created_at'); const cur = data!.filter((d) => d.is_current);
  expect(cur.map((d) => d.file_name)).toEqual(['jd-v2.docx']); expect(data).toHaveLength(2);
  // an unsupported file is refused
  await page.locator('input[type=file][hidden]').first().setInputFiles({ name: 'virus.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') });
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
  await page.getByLabel('New status').selectOption({ label: 'Round 1' }); await page.getByLabel('Comment').fill('Strong first round');
  await page.getByRole('button', { name: 'Record change' }).click();
  await expect(page.getByText('Strong first round').first()).toBeVisible();
  // reject: reason mandatory
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Record change' })).toBeDisabled();
  await page.getByLabel(/Rejection reason/).selectOption('Client rejection'); await page.getByLabel('Comment').fill('HM not convinced');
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
  // Total mandates = every mandate in the database; Active mandates = the donut's "Active" slice (never more than the total)
  const { count: allMandates } = await db.from('mandates').select('*', { count: 'exact', head: true });
  await expect(page.locator('.stat-tile', { hasText: 'Total mandates' }).locator('.st-value')).toHaveText(String(allMandates));
  const activeValue = await page.locator('.stat-tile', { hasText: 'Active mandates' }).locator('.st-value').innerText(); expect(Number(activeValue)).toBeLessThanOrEqual(allMandates!);
  await expect(page.locator('.donut').first().locator('.dn-row', { hasText: 'Active' }).first().locator('b')).toHaveText(activeValue);
  // real charts, drawn from the records created above
  await expect(page.locator('.donut-svg').first()).toBeVisible(); await expect(page.locator('.trend-svg').first()).toBeVisible(); await expect(page.locator('.treemap .tm-tile').first()).toBeVisible();
  await expect(page.getByText('Critical attention')).toBeVisible(); await expect(page.getByText('Conversion funnel')).toBeVisible(); await expect(page.locator('.fn-row').first()).toBeVisible();
  await expect(page.getByText('Upcoming joining tracker')).toBeVisible();
  await expect(page.getByRole('cell', { name: `${TA} Rahul Sharma` })).toBeVisible();
  await expect(page.getByText(/This week|Joins today|Upcoming/).first()).toBeVisible();
  // the donut's centre total equals the number of mandates, and its legend names every state
  const { count: total } = await db.from('mandates').select('*', { count: 'exact', head: true });
  await expect(page.locator('.donut').first().locator('.dn-big')).toHaveText(String(total));
  for (const n of ['Active', 'Inactive', 'On hold', 'Overdue', 'Closed']) await expect(page.locator('.donut').first().getByRole('button', { name: new RegExp(`^${n}`) })).toBeVisible();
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
  await page.getByRole('tab', { name: '1 year' }).click(); await expect(page).toHaveURL(/range=1y/); await expect(page.locator('.trend-svg')).toBeVisible();
  await page.getByRole('tab', { name: '7 days' }).click(); await expect(page).toHaveURL(/range=7d/);
});

test('dashboard: sample preview fills every chart, is clearly labelled, and never touches your data', async ({ page }) => {
  const db = await dbClient();
  const before = { m: (await db.from('mandates').select('*', { count: 'exact', head: true })).count, c: (await db.from('candidates').select('*', { count: 'exact', head: true })).count };
  await page.goto('/'); await page.getByRole('checkbox', { name: /Preview with sample data/ }).check();
  await expect(page).toHaveURL(/sample=1/); await expect(page.getByText('SAMPLE', { exact: true })).toBeVisible(); await expect(page.getByText(/not your data and nothing is saved/)).toBeVisible();
  await expect(page.getByText('Showing made-up sample records')).toBeVisible();
  // mandates tab
  await expect(page.locator('.stat-tile')).toHaveCount(8); await expect(page.locator('.donut-svg').first()).toBeVisible(); await expect(page.locator('.treemap .tm-tile')).not.toHaveCount(0); await expect(page.locator('.fn-row')).not.toHaveCount(0);
  await expect(page.locator('.heat-cell').first()).toBeVisible(); await expect(page.locator('.insight')).not.toHaveCount(0); await expect(page.locator('.delta').first()).toBeVisible();
  await expect(page.locator('.donut').first().locator('.dn-big')).not.toHaveText('0');
  // clicking a slice focuses every chart; clearing restores them
  await page.locator('.donut').first().getByRole('button', { name: /^Overdue/ }).click(); await expect(page.locator('.fchip')).toContainText('Status: Overdue');
  await page.getByRole('button', { name: /Remove Status focus/ }).click();
  // candidates tab
  await page.locator('.tabs').getByRole('tab', { name: 'Candidates' }).click(); await expect(page.getByText('Source quality')).toBeVisible(); await expect(page.locator('.fn-row')).not.toHaveCount(0);
  await expect(page.locator('.stat-tile .delta').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/dashboard-sample.png', fullPage: true });
  // sample rows must not navigate to real records
  const url = page.url(); await page.locator('.hb-row').first().click({ force: true }); expect(page.url()).toBe(url);
  // leave the preview
  await page.getByRole('button', { name: 'Back to my data' }).click(); await expect(page).not.toHaveURL(/sample=1/); await expect(page.getByText('SAMPLE', { exact: true })).toHaveCount(0);
  const after = { m: (await db.from('mandates').select('*', { count: 'exact', head: true })).count, c: (await db.from('candidates').select('*', { count: 'exact', head: true })).count };
  expect(after).toEqual(before);
});


test('dashboard: hovering anything that carries data shows that data — no click needed (both tabs, every kind of mark)', async ({ page }) => {
  await page.goto('/?sample=1'); await expect(page.locator('.treemap .tm-tile').first()).toBeVisible();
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
  await expect(page.locator('.fchip')).toHaveCount(0); expect(page.url()).toMatch(/sample=1/);
});

test('dashboard: tooltips carry the real numbers (tile, finding, stacked segment, spark point)', async ({ page }) => {
  await page.goto('/?sample=1'); await expect(page.locator('.stat-tile').first()).toBeVisible();
  const tip = page.locator('.viz-tip');
  /** scroll first and let the scroll event pass (scrolling hides a tooltip, by design), then hover */
  const hover = async (sel: import('@playwright/test').Locator) => { await page.mouse.move(0, 0); await sel.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await sel.hover(); };
  await hover(page.locator('.stat-tile', { hasText: 'Total mandates' })); await expect(tip).toContainText('Every mandate you have'); await expect(tip).toContainText('Active'); await expect(tip).toContainText('Closed');
  await hover(page.locator('.stat-tile', { hasText: 'Active mandates' })); await expect(tip).toContainText('Never more than the total'); await expect(tip).toContainText('Inactive');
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
  const row = page.locator('.dn-row').filter({ hasText: /^Active|Overdue|Inactive/ }).filter({ hasText: /[1-9]/ }).first(); await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await row.hover();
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

test('mandates page: charts strip filters the list', async ({ page }) => {
  await openMenu(page, 'Mandates');
  await expect(page.getByText('At a glance')).toBeVisible(); await expect(page.locator('.donut-svg').first()).toBeVisible();
  await page.locator('.donut').first().getByRole('button', { name: /^Active/ }).click(); await expect(page).toHaveURL(/view=active/);
  await page.locator('.donut').first().getByRole('button', { name: /^Active/ }).click(); await expect(page).not.toHaveURL(/view=active/);
  await page.getByRole('button', { name: 'Hide charts' }).click(); await expect(page.locator('.donut-svg')).toHaveCount(0); await page.getByRole('button', { name: 'Show charts' }).click(); await expect(page.locator('.donut-svg').first()).toBeVisible();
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
  await page.getByRole('button', { name: '7 days' }).click(); await expect(page.locator('.trend-svg')).toBeVisible();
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
  await openMenu(page, 'The Slate');
  for (const n of ['Effort A', 'Effort B']) await quickAddTask(page, `${T} ${n}`, `${T} ${n}`);
  for (const n of ['Effort A', 'Effort B']) await page.locator('.task').filter({ hasText: `${T} ${n}` }).first().getByRole('checkbox').first().check();
  const db = await dbClient(); await expect.poll(async () => (await db.from('slate_done').select('task_id').is('undone_at', null)).data?.length, { timeout: 15000 }).toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: /^Dashboard/ }).click(); const dlg = page.getByRole('dialog', { name: 'Slate dashboard' }); await expect(dlg.getByText('Effort mix')).toBeVisible();
  const card = dlg.locator('section', { hasText: 'Effort mix' }).first(); await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  // hover the pie itself, on the slice that holds the moderate tasks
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

test('SOP: autosaves and survives a reload', async ({ page }) => {
  await openMenu(page, 'SOP'); const ta = page.getByLabel('SOP content');
  await ta.fill(`${T} Step 1: Intake call within 24 hours.\nStep 2: Share JD.`);
  await expect(page.getByText(/^Saved/)).toBeVisible({ timeout: 15000 });
  await page.reload(); await expect(page.getByLabel('SOP content')).toHaveValue(new RegExp(`${T} Step 1`));
  await page.getByLabel('SOP content').fill(`${T} Step 1: edited.`); await expect(page.getByText(/^Saved/)).toBeVisible({ timeout: 15000 });
  await page.reload(); await expect(page.getByLabel('SOP content')).toHaveValue(`${T} Step 1: edited.`);
});

test('settings: preferences persist, a new source is usable, push state shown, export downloads', async ({ page }) => {
  await openMenu(page, 'Settings');
  await page.getByLabel('Inactivity alert after (days)').fill('4'); await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText('Preferences saved')).toBeVisible();
  await page.reload(); await expect(page.getByLabel('Inactivity alert after (days)')).toHaveValue('4');
  await page.getByLabel('Inactivity alert after (days)').fill('5'); await page.getByRole('button', { name: 'Save preferences' }).click(); await expect(page.getByText('Preferences saved')).toBeVisible();
  await page.getByRole('tab', { name: 'Lists & stages' }).click(); await page.getByPlaceholder(/Add a source/).fill(`${T} Headhunt`); await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('input[aria-label="Source name"]').last()).toHaveValue(`${T} Headhunt`);
  await page.getByRole('button', { name: 'Recruitment stages' }).click(); await expect(page.locator('input[aria-label="Stage name"]').first()).toHaveValue('Sourced');
  await page.getByRole('button', { name: 'Rejection reasons' }).click(); await expect(page.locator('input[aria-label="Reason name"]').first()).toHaveValue('Interview rejection');
  await page.getByRole('tab', { name: 'Notifications' }).click(); await expect(page.getByText(/devices? registered/)).toBeVisible(); await expect(page.getByText('Push reminders')).toBeVisible();
  await page.getByRole('tab', { name: 'Data & security' }).click();
  const dl = page.waitForEvent('download', { timeout: 60_000 }); /* the export reads every table, so it grows with the audit log */ await page.getByRole('button', { name: /Download everything/ }).click(); const d = await dl; expect(d.suggestedFilename()).toMatch(/the-slate-export-.*\.json/);
  await page.screenshot({ path: 'test-results/shots/settings.png', fullPage: true });
});

test('no horizontal overflow and the menu works on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  for (const path of ['/', '/mandates', '/talent', '/slate', '/sop', '/settings']) {
    await page.goto(path); await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); expect(over, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1);
  }
  await page.goto('/mandates'); await page.screenshot({ path: 'test-results/shots/mobile-mandates.png', fullPage: false });
});

test('readability: no text is below WCAG AA contrast on the blue-green page — dashboards, lists, forms, menu and dialogs', async ({ page }) => {
  const bad: string[] = [];
  const check = async (label: string) => { for (const v of summarize(await contrastViolations(page, { min: 4.5 }))) bad.push(`${label}: ${v.ratio}:1 (need ${v.need}) ${v.where} "${v.text}" ${v.fg} on ${v.bg}`); };
  await page.goto('/'); await expect(page.locator('.donut-svg').first()).toBeVisible(); await check('dashboard');
  await page.locator('.tabs').getByRole('tab', { name: 'Candidates' }).click(); await expect(page.getByText('Source mix')).toBeVisible(); await check('dashboard candidates');
  await page.goto('/?sample=1'); await expect(page.locator('.treemap .tm-tile').first()).toBeVisible(); await check('dashboard sample'); await page.goto('/?sample=1&tab=candidates'); await expect(page.locator('.fn-row').first()).toBeVisible(); await check('candidates sample');
  for (const [label, name] of [['mandates', 'Mandates'], ['talent', 'Talent Pool'], ['slate', 'The Slate'], ['sop', 'SOP'], ['settings', 'Settings']] as const) { await openMenu(page, name); await page.waitForTimeout(700); await check(label); }
  await openMenu(page, 'The Slate'); await page.getByRole('button', { name: /^Dashboard/ }).click(); await expect(page.getByRole('dialog', { name: 'Slate dashboard' })).toBeVisible(); await page.waitForTimeout(600); await check('slate dashboard drawer'); await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Calendar view' }).click(); await page.waitForTimeout(600); await check('slate calendar'); await page.locator('.ev').first().click(); await expect(page.getByRole('region', { name: 'This occurrence' })).toBeVisible(); await check('task editor with the occurrence panel'); await page.keyboard.press('Escape'); await page.getByRole('tab', { name: 'List view' }).click();
  await openMenu(page, 'Mandates'); await page.getByRole('button', { name: 'New mandate' }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await check('new mandate dialog'); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open menu' }).click(); await page.waitForTimeout(300); await check('menu');
  expect(bad, bad.join('\n')).toEqual([]);
});
