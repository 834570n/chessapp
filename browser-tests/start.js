// Opens the app. A new browser is asked which openings to learn first: these tests take the whole course.
import { expect } from '@playwright/test';

export async function openApp(page) {
  await page.goto('./');
  const today = page.locator('.today-card');
  const every = page.getByRole('button', { name: 'Choose from every opening' });
  // The first start fills the database, which takes a busy test machine a few seconds.
  await expect(today.or(every)).toBeVisible({ timeout: 20000 });
  if (await every.isVisible()) { await every.click(); await page.getByRole('button', { name: 'Take it all' }).click(); }
  await expect(today).toBeVisible({ timeout: 20000 });
}
