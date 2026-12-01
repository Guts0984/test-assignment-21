import { expect, test } from '@playwright/test';
import { card, expectNoSidewaysScroll, openFeed } from './support/page';
import { newPerson } from './support/person';

test('a block removes the posts from the open feed without a reload', async ({
  page,
  context,
  baseURL,
}) => {
  const reader = await newPerson(baseURL!, 'Reader');
  const blocker = await newPerson(baseURL!, 'Blocker');
  const blocked = await newPerson(baseURL!, 'Blocked');
  const friend = await newPerson(baseURL!, 'Friend');
  for (const author of [blocker, blocked, friend]) await reader.follow(author);
  await blocker.publish('Post of the one who will block');
  await blocked.publish('Post of the one to be blocked');
  await friend.publish('Post of a friend');
  await reader.signIn(context);
  await openFeed(page);
  await expect(page.getByTestId('post-card')).toHaveCount(3);
  // Survives only as long as the document is not loaded again.
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  await blocker.block(reader);
  await expect(card(page, 'Post of the one who will block')).toHaveCount(0, { timeout: 2_000 });
  await reader.block(blocked);
  await expect(card(page, 'Post of the one to be blocked')).toHaveCount(0, { timeout: 2_000 });

  await expect(card(page, 'Post of a friend')).toBeVisible();
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  await expectNoSidewaysScroll(page);
  await Promise.all([reader, blocker, blocked, friend].map((p) => p.dispose()));
});
