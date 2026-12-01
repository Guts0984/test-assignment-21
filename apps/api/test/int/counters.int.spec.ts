import { counterMismatches, pgErrorCode } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { likeCount, NO_LIMITS, publish } from '../attacker/posts';
import { burst, pollUntil } from '../attacker/race';

let app: TestApp;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
});
afterAll(() => app.close());

describe('counters', () => {
  it('lag ≤ 2 s on the card', async () => {
    const [author, ...fans] = await actors(app, 9);
    const id = await publish(author!);
    await burst(8, (i) => fans[i]!.put(`/api/posts/${id}/like`));
    await pollUntil(async () => (await likeCount(author!, id)) === 8, 2_000, 'counter');
  });

  it('equal recount() after likes, comments and follows race with deletion', async () => {
    const people = await actors(app, 8);
    const [author] = people;
    const posts = [await publish(author!), await publish(author!)];
    const replies = await burst(240, (i) => {
      const who = people[i % 8]!;
      const other = people[(i + 3) % 8]!;
      const post = posts[i % 2]!;
      switch (i % 6) {
        case 0:
          return who.put(`/api/posts/${post}/like`);
        case 1:
          return who.del(`/api/posts/${post}/like`);
        case 2:
          return who.post(`/api/posts/${post}/comments`, { text: 'x' });
        case 3:
          return who.put(`/api/users/${other.id}/follow`);
        case 4:
          return who.del(`/api/users/${other.id}/follow`);
        default:
          return i === 239 ? author!.del(`/api/posts/${post}`) : who.put(`/api/posts/${post}/like`);
      }
    });
    expect(replies.filter((r) => r.status >= 500)).toEqual([]);
    expect(await counterMismatches(app.db.pool)).toEqual([]);
  });

  it('CHECK rejects negative', async () => {
    const [author] = await actors(app, 1);
    const id = await publish(author!);
    const attempt = app.db.pool.query(
      'UPDATE post_counters SET like_count = -1 WHERE post_id = $1',
      [id],
    );
    const refused = await attempt.then(
      () => 'accepted',
      (error: unknown) => pgErrorCode(error),
    );
    expect(refused).toBe('23514');
  });
});
