import { expect, test } from '@playwright/test';
import { card, expectNoSidewaysScroll, openFeed } from './support/page';
import { newPerson } from './support/person';

test('a followed author publishes: pill, tap, post on top, no jump', async ({
  page,
  context,
  baseURL,
}) => {
  const reader = await newPerson(baseURL!, 'Reader');
  const author = await newPerson(baseURL!, 'Author');
  await reader.follow(author);
  for (let i = 1; i <= 6; i += 1) await author.publish(`Old post ${i}`);
  await reader.signIn(context);
  await openFeed(page);
  await expect(card(page, 'Old post 6')).toBeVisible();
  await page.evaluate(() => {
    window.scrollTo(0, 300);
  });
  const place = () =>
    page.evaluate(() => {
      const shown = [...document.querySelectorAll('[data-testid="post-card"]')].find(
        (element) => element.getBoundingClientRect().bottom > 100,
      );
      return {
        scroll: window.scrollY,
        id: shown?.getAttribute('data-post-id'),
        top: shown?.getBoundingClientRect().top,
      };
    });
  const before = await place();

  await author.publish('Fresh news');
  const pill = page.getByTestId('new-posts');
  await expect(pill).toHaveText('1 new post');
  await expect(card(page, 'Fresh news')).toHaveCount(0);
  expect(await place()).toEqual(before);

  await author.publish('Even fresher');
  await expect(pill).toHaveText('2 new posts');
  expect(await place()).toEqual(before);

  await pill.click();
  await expect(pill).toBeHidden();
  await expect(page.getByTestId('post-card').first()).toContainText('Even fresher');
  await expect(page.getByTestId('post-card').nth(1)).toContainText('Fresh news');
  await expect(card(page, 'Even fresher')).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expectNoSidewaysScroll(page);
  await Promise.all([reader.dispose(), author.dispose()]);
});
