import { test, expect } from '@playwright/test';

test('mobile profile: shell, menu and key pages render without horizontal scroll', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('YOUR LOGO HERE')).toBeVisible();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'The Slate' }).click();
  await expect(page.getByLabel('Add a task')).toBeVisible();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
});

test('mobile profile: dashboards (sample preview) fit the screen with no horizontal scroll', async ({ page }) => {
  for (const url of ['/?sample=1', '/?sample=1&tab=candidates']) {
    await page.goto(url); await expect(page.locator('.donut-svg').first()).toBeVisible(); await expect(page.locator('.stat-tile').first()).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); expect(over, url).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/shots/dashboard-mobile${url.includes('candidates') ? '-candidates' : ''}.png`, fullPage: true });
  }
});
