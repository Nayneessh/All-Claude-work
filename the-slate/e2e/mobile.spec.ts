import { test, expect } from '@playwright/test';

test('mobile profile: shell, menu and key pages render without horizontal scroll', async ({ page }) => {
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
});

test('mobile profile: dashboards (sample preview) fit the screen with no horizontal scroll', async ({ page }) => {
  for (const url of ['/?sample=1', '/?sample=1&tab=candidates']) {
    await page.goto(url); await expect(page.locator('.donut-svg').first()).toBeVisible(); await expect(page.locator('.stat-tile').first()).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); expect(over, url).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/shots/dashboard-mobile${url.includes('candidates') ? '-candidates' : ''}.png`, fullPage: true });
  }
});
