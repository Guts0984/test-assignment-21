import { expect, test } from '@playwright/test';
import { card, expectNoSidewaysScroll, openFeed } from './support/page';
import { newPerson } from './support/person';

test('a followed author publishes: pill, tap, post on top, no jump', async ({
  page,
  context,
  baseURL,
}) => {
  const reader = await newPerson(baseURL!, 'Читатель');
  const author = await newPerson(baseURL!, 'Автор');
  await reader.follow(author);
  for (let i = 1; i <= 6; i += 1) await author.publish(`Старый пост ${i}`);
  await reader.signIn(context);
  await openFeed(page);
  await expect(card(page, 'Старый пост 6')).toBeVisible();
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

  await author.publish('Свежая новость');
  const pill = page.getByTestId('new-posts');
  await expect(pill).toHaveText('1 новый пост');
  await expect(card(page, 'Свежая новость')).toHaveCount(0);
  expect(await place()).toEqual(before);

  await author.publish('Ещё свежее');
  await expect(pill).toHaveText('2 новых поста');
  expect(await place()).toEqual(before);

  await pill.click();
  await expect(pill).toBeHidden();
  await expect(page.getByTestId('post-card').first()).toContainText('Ещё свежее');
  await expect(page.getByTestId('post-card').nth(1)).toContainText('Свежая новость');
  await expect(card(page, 'Ещё свежее')).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expectNoSidewaysScroll(page);
  await Promise.all([reader.dispose(), author.dispose()]);
});
