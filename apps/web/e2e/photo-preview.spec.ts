import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { card, expectNoSidewaysScroll, openFeed } from './support/page';
import { newPerson } from './support/person';

const PHOTO = join(__dirname, 'fixtures', 'photo.jpg');

/** The feed's image for the post, once the browser has loaded it. */
const loaded = async (page: Page, text: string) => {
  const image = card(page, text).getByTestId('post-photo');
  await expect(image).toHaveJSProperty('complete', true);
  await expect
    .poll(() => image.evaluate((e: HTMLImageElement) => e.naturalWidth))
    .toBeGreaterThan(0);
  return image.evaluate((e: HTMLImageElement) => ({
    path: new URL(e.currentSrc).pathname,
    shownWidth: e.getBoundingClientRect().width,
  }));
};

test('an uploaded photo appears in the feed in the size of the screen', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const me = await newPerson(baseURL!, 'Photographer');
  await me.signIn(context);
  await page.goto('/compose');
  await page.getByTestId('photo-input').setInputFiles(PHOTO);
  await expect(page.getByTestId('attachment')).toHaveAttribute('data-status', 'ready', {
    timeout: 30_000,
  });
  await page.getByLabel('Text').fill('My snapshot');
  await expectNoSidewaysScroll(page);
  await page.getByTestId('publish').click();

  await expect(page).toHaveURL('/');
  const phone = await loaded(page, 'My snapshot');
  // 343 CSS pixels at density 1 need the 360 px file, not a bigger one.
  expect(phone.shownWidth).toBeLessThanOrEqual(360);
  expect(phone.path).toMatch(/^\/api\/media\/photos\/[0-9a-f-]{36}\/360$/);
  const file = await context.request.get(phone.path);
  expect(file.headers()['content-type']).toBe('image/webp');
  expect(file.headers()['cache-control']).toContain('must-revalidate');

  const dense = await browser.newContext({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 3,
    baseURL: baseURL!,
  });
  await me.signIn(dense);
  const sharp = await dense.newPage();
  await openFeed(sharp);
  expect((await loaded(sharp, 'My snapshot')).path).toMatch(/\/1280$/);
  await dense.close();
  await expectNoSidewaysScroll(page);
  await me.dispose();
});
