import { counterMismatches } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { NO_LIMITS, publish, scrollAll } from '../attacker/posts';
import { burst } from '../attacker/race';

let app: TestApp;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
});
afterAll(() => app.close());

describe('comments', () => {
  it('create + keyset list', async () => {
    const [author, fan] = await actors(app, 2);
    const id = await publish(author!);
    const path = `/api/posts/${id}/comments`;
    const created: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      created.push((await fan!.post(path, { text: `c${i}` })).body.id);
    }
    const seen = await scrollAll(author!, path, 3, () => fan!.post(path, { text: 'later' }));
    expect(seen).toEqual(created.toReversed());
  });

  it('accepts no nesting field and no foreign author', async () => {
    const [author] = await actors(app, 1);
    const id = await publish(author!);
    for (const extra of [{ parentId: '1' }, { authorId: 1 }, { postId: id }]) {
      const reply = await author!.post(`/api/posts/${id}/comments`, { text: 'x', ...extra });
      expect(reply.status).toBe(400);
    }
    for (const text of ['', '  ', 'x'.repeat(1001)]) {
      expect((await author!.post(`/api/posts/${id}/comments`, { text })).status).toBe(400);
    }
  });

  it('counts every comment of a parallel burst', async () => {
    const [author, fan] = await actors(app, 2);
    const id = await publish(author!);
    await burst(40, (i) => fan!.post(`/api/posts/${id}/comments`, { text: `n${i}` }));
    expect((await author!.get(`/api/posts/${id}`)).body.commentCount).toBe(40);
    expect((await counterMismatches(app.db.pool)).filter((m) => m.id === id)).toEqual([]);
  });

  it('hides the comments of a blocked person from the other side only', async () => {
    const [author, a, b] = await actors(app, 3);
    const id = await publish(author!);
    await b!.post(`/api/posts/${id}/comments`, { text: 'from b' });
    await a!.put(`/api/users/${b!.id}/block`);
    const texts = async (viewer: typeof author) =>
      (await viewer!.get(`/api/posts/${id}/comments`)).body.items.map(
        (c: { text: string }) => c.text,
      );
    expect(await texts(a)).toEqual([]);
    expect(await texts(author)).toEqual(['from b']);
  });
});
