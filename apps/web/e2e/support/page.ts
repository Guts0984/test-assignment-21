import { expect, type Page } from '@playwright/test';

/** Opens the feed and waits for the app to say that live updates are connected. */
export const openFeed = async (page: Page): Promise<void> => {
  await page.goto('/');
  await expect(page.locator('html[data-socket="connected"]')).toBeAttached();
};

export const card = (page: Page, text: string) =>
  page.getByTestId('post-card').filter({ hasText: text });

/** Nothing sticks out of a 375 px screen. */
export const expectNoSidewaysScroll = async (page: Page): Promise<void> => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
};
