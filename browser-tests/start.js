// Opens the app. A new browser is asked which openings to learn first: these tests take the whole course.
import { expect } from '@playwright/test';

export async function openApp(page) {
  await page.goto('./');
  const today = page.locator('.today-card');
  const whole = page.getByRole('button', { name: 'Take it all' });
  // The first start fills the database, which takes a busy test machine a few seconds.
  await expect(today.or(whole)).toBeVisible({ timeout: 20000 });
  if (await whole.isVisible()) await whole.click();
  await expect(today).toBeVisible({ timeout: 20000 });
}
