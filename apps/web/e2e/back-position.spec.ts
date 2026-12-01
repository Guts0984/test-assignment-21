import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, openFeed } from './support/page';
import { newPerson } from './support/person';

const AUTHORS = 5;
const POSTS_EACH = 10;

/** The scroll offset and the first post whose button can be tapped without scrolling. */
const place = (page: Page) =>
  page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="post-card"]')];
    const middle = cards.find((element) => {
      const button = element.querySelector('[data-testid="open-post"]')?.getBoundingClientRect();
      return button !== undefined && button.top > 80 && button.bottom < window.innerHeight - 80;
    });
    return {
      scroll: window.scrollY,
      id: middle?.dataset['postId'],
      top: Math.round(middle?.getBoundingClientRect().top ?? -1),
    };
  });

test('deep scroll, open a post, go back: the same place, with no request', async ({
  page,
  context,
  baseURL,
}) => {
  const reader = await newPerson(baseURL!, 'Читатель');
  const authors = await Promise.all(
    Array.from({ length: AUTHORS }, (_, i) => newPerson(baseURL!, `Автор ${i}`)),
  );
  for (const author of authors) await reader.follow(author);
  for (let n = 0; n < POSTS_EACH; n += 1) {
    for (const [i, author] of authors.entries()) {
      await author.publish(`Пост ${n * AUTHORS + i + 1}. ${'Длинная строка. '.repeat(i * 4)}`);
    }
  }
  await reader.signIn(context);
  await openFeed(page);

  // Scroll until a post from the third page is on screen.
  await expect(async () => {
    await page.mouse.wheel(0, 700);
    await expect(page.getByText(/^Пост 5\. /)).toBeInViewport({ timeout: 100 });
  }).toPass({ timeout: 30_000, intervals: [100] });
  await expect.poll(async () => (await place(page)).id).toBeDefined();
  const before = await place(page);
  expect(before.scroll).toBeGreaterThan(5_000);
  // Far fewer cards in the document than posts scrolled past.
  expect(await page.getByTestId('post-card').count()).toBeLessThan(20);

  await page.locator(`[data-post-id="${before.id}"] [data-testid="open-post"]`).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('post-card')).toBeVisible();
  await expect(page).toHaveURL(`/p/${before.id}`);
  await expectNoSidewaysScroll(page);

  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.resourceType() === 'document' || pathname.startsWith('/api/feed')) {
      asked.push(pathname);
    }
    if (request.headers()['rsc']) asked.push(`rsc ${pathname}`);
  });
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL('/');
  await expect.poll(() => place(page)).toEqual(before);
  expect(asked).toEqual([]);
  await Promise.all([reader, ...authors].map((p) => p.dispose()));
});
