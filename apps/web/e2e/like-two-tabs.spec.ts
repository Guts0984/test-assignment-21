import { expect, test, type Page } from '@playwright/test';
import { card, expectNoSidewaysScroll, openFeed } from './support/page';
import { newPerson } from './support/person';

const expectHeart = async (page: Page, liked: boolean, count: number) => {
  const post = card(page, 'Пост для лайков');
  await expect(post.getByTestId('like-button')).toHaveAttribute('aria-pressed', String(liked));
  await expect(post.getByTestId('like-count')).toHaveText(String(count));
};

test('like and unlike in two tabs: counter and heart agree', async ({ page, context, baseURL }) => {
  const reader = await newPerson(baseURL!, 'Читатель');
  const author = await newPerson(baseURL!, 'Автор');
  const other = await newPerson(baseURL!, 'Другой');
  await reader.follow(author);
  const postId = await author.publish('Пост для лайков');
  await reader.signIn(context);
  const second = await context.newPage();
  await openFeed(page);
  await openFeed(second);
  const heart = (tab: Page) => card(tab, 'Пост для лайков').getByTestId('like-button');

  await page.bringToFront();
  await heart(page).click();
  await expectHeart(page, true, 1);
  await second.bringToFront();
  await expectHeart(second, true, 1);

  await heart(second).click();
  await expectHeart(second, false, 0);
  await page.bringToFront();
  await expectHeart(page, false, 0);

  // Somebody else's like reaches the open card, without touching this reader's heart.
  await other.like(postId);
  await expectHeart(page, false, 1);

  // Quick taps end in the state of the last one, in both tabs and after a reload.
  for (let i = 0; i < 5; i += 1) await heart(page).click();
  await expectHeart(page, true, 2);
  await second.bringToFront();
  await expectHeart(second, true, 2);
  await second.reload();
  await expectHeart(second, true, 2);
  await expectNoSidewaysScroll(second);
  await Promise.all([reader, author, other].map((p) => p.dispose()));
});
