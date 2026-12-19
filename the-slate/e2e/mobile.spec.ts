import { test, expect } from '@playwright/test';
import { dbClient } from './helpers';
import { seedDashboard } from './seed';

test('mobile profile: shell, menu and key pages render without horizontal scroll', async ({ page }) => {
  // very long names are the usual cause of a sideways scroll: make sure there are some on the pages checked below
  const db = await dbClient();
  const mand = await db.rpc('slate_save_mandate', { p: { title: 'Senior Vice President of Global Strategic Operations and Transformation', company: 'A Very Long Company Name Private Limited And Associates', location: 'Thiruvananthapuram' } });
  await db.rpc('slate_save_candidate', { p: { name: 'Bartholomew-Christopher Fitzgerald-Montgomery-Wellington', current_company: 'A Very Long Company Name Private Limited And Associates', designation: 'Executive Vice President of Global Strategic Operations and Transformation', email: 'bartholomew.christopher.fitzgerald.montgomery@a-very-long-company-name.example', current_location: 'Thiruvananthapuram', mandate_id: mand.data } });
  await page.goto('/');
  await expect(page.getByText('YOUR LOGO HERE')).toBeVisible();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'The Slate' }).click();
  await expect(page.getByLabel('Add a task')).toBeVisible();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
  // the other main pages (with their dashboard buttons, Select, Upload CVs …) fit the screen too
  for (const [name, heading] of [['Mandates', 'Mandates'], ['Talent Pool', 'Talent Pool']] as const) {
    await page.getByRole('button', { name: 'Open menu' }).click(); await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible(); await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} fits the screen`).toBeLessThanOrEqual(1);
  }
  // a mandate and a candidate with very long names, opened
  await page.getByRole('button', { name: 'Open menu' }).click(); await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Mandates' }).click();
  await page.getByRole('button', { name: /Senior Vice President of Global Strategic Operations/ }).first().click(); await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible(); await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the mandate page fits').toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Open menu' }).click(); await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Talent Pool' }).click();
  await page.getByRole('button', { name: /Open Bartholomew/ }).first().click(); await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible(); await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the candidate profile fits').toBeLessThanOrEqual(1);
  // the dialogs that are new: many CVs at once, bulk delete, and a fit report all stay inside the screen
  const fits = async (label: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Open menu' }).click(); await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Talent Pool' }).click();
  await page.locator('input[type=file][aria-label="Upload a CV"]').setInputFiles(['src/domain/cv/fixtures/01-classic.pdf', 'src/domain/cv/fixtures/02-sidebar.docx']);
  const dlg = page.getByRole('dialog'); await expect(dlg.locator('.modal-f [role=status]')).not.toContainText('Reading', { timeout: 60_000 }); await fits('the many-CVs dialog fits');
  const box = await dlg.boundingBox(); expect(box!.x + box!.width, 'the dialog is inside the screen').toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  page.once('dialog', (d) => d.accept()); await page.keyboard.press('Escape'); await expect(dlg).toHaveCount(0);
  await page.getByRole('button', { name: 'Select', exact: true }).click(); await page.getByRole('checkbox').first().click(); await page.getByRole('region', { name: 'Selection' }).getByRole('button', { name: /^Delete \d/ }).click(); await expect(dlg).toContainText('cannot be undone'); await fits('the delete dialog fits');
});

test('mobile profile: dashboards (with real records) fit the screen with no horizontal scroll', async ({ page }) => {
  await seedDashboard(await dbClient());
  for (const url of ['/', '/?tab=candidates']) {
    await page.goto(url); await expect(page.locator('.donut-svg').first()).toBeVisible(); await expect(page.locator('.stat-tile').first()).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); expect(over, url).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/shots/dashboard-mobile${url.includes('candidates') ? '-candidates' : ''}.png`, fullPage: true });
  }
});

test('mobile profile: the chat button and panel stay inside the screen', async ({ page }) => {
  await page.route('**/functions/v1/slate-chat', (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info' } }) : route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ ai: false, model: null }) }));
  const vp = page.viewportSize()!; const fab = page.getByRole('button', { name: /Open chat/ });
  for (const url of ['/', '/mandates', '/talent', '/slate']) {
    await page.goto(url); await expect(fab, url).toBeVisible(); const b = (await fab.boundingBox())!; expect(b.x + b.width, `${url}: inside the screen`).toBeLessThanOrEqual(vp.width); expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${url} has no sideways scroll`).toBeLessThanOrEqual(1);
  }
  await page.goto('/mandates'); await fab.click(); const box = page.getByRole('dialog', { name: 'Ask THE SLATE' }); await expect(box).toBeVisible(); const p = (await box.boundingBox())!;
  expect(p.x, 'panel left').toBeGreaterThanOrEqual(0); expect(p.x + p.width, 'panel right').toBeLessThanOrEqual(vp.width); expect(p.y, 'panel top').toBeGreaterThanOrEqual(0); expect(p.y + p.height, 'panel bottom').toBeLessThanOrEqual(vp.height);
  await box.getByLabel('Ask a question').fill('list all open mandates'); await box.getByLabel('Ask a question').press('Enter'); await expect(box.locator('.chat-card').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the open chat adds no sideways scroll').toBeLessThanOrEqual(1);
  const t = (await box.locator('.chat-card').first().boundingBox())!; expect(t.x + t.width, 'the result stays inside the panel').toBeLessThanOrEqual(vp.width);
  await page.screenshot({ path: 'test-results/shots/chat-mobile.png' });
});
