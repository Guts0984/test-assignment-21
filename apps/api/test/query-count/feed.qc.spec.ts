import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { NO_LIMITS, publish, readyPhoto } from '../attacker/posts';

let app: TestApp;
const statements: string[] = [];
let reader: Actor;
let authors: Actor[];

beforeAll(async () => {
  app = await startApp(NO_LIMITS, (sql) => statements.push(sql));
  [reader, ...authors] = (await actors(app, 6)) as [Actor, ...Actor[]];
  for (const author of authors) await reader.put(`/api/users/${author.id}/follow`);
  for (let i = 0; i < 52; i += 1) {
    const author = authors[i % authors.length]!;
    const photos = i % 2 ? [await readyPhoto(app, author)] : [];
    const id = await publish(author, `p${i}`, photos);
    if (i % 3 === 0) await reader.put(`/api/posts/${id}/like`);
  }
});
afterAll(() => app.close());

const countFor = async (path: string) => {
  statements.length = 0;
  const reply = await reader.get(path);
  expect(reply.status).toBe(200);
  return { sent: statements.length, items: reply.body.items.length as number, reply };
};

describe('SQL statements per page', () => {
  it('feed: the same for 5, 20 and 50 posts, at most 3, also deeper in', async () => {
    const counts = [];
    for (const limit of [5, 20, 50]) {
      const first = await countFor(`/api/feed?limit=${limit}`);
      expect(first.items).toBe(limit);
      counts.push(first.sent);
    }
    const page = await countFor('/api/feed?limit=20');
    const second = await countFor(
      `/api/feed?limit=20&cursor=${page.reply.body.nextCursor as string}`,
    );
    expect(new Set([...counts, second.sent]).size).toBe(1);
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[0]).toBeLessThanOrEqual(3);
  });
});
