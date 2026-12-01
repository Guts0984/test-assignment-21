import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { NO_LIMITS, publish, readyPhoto } from '../attacker/posts';

let app: TestApp;
const statements: string[] = [];
let viewer: Actor;
let author: Actor;

beforeAll(async () => {
  app = await startApp(NO_LIMITS, (sql) => statements.push(sql));
  [viewer, author] = (await actors(app, 2)) as [Actor, Actor];
  for (let i = 0; i < 52; i += 1) {
    await publish(author, `p${i}`, [await readyPhoto(app, author)]);
  }
});
afterAll(() => app.close());

describe('SQL statements per page', () => {
  it('profile posts: the same for 5, 20 and 50', async () => {
    const counts = [];
    for (const limit of [5, 20, 50]) {
      statements.length = 0;
      const reply = await viewer.get(`/api/users/${author.username}/posts?limit=${limit}`);
      expect(reply.body.items).toHaveLength(limit);
      counts.push(statements.length);
    }
    expect(new Set(counts).size).toBe(1);
    expect(counts[0]).toBeLessThanOrEqual(3);
  });

  it('profile header: one statement', async () => {
    statements.length = 0;
    await viewer.get(`/api/users/${author.username}`);
    expect(statements).toHaveLength(1);
  });
});
