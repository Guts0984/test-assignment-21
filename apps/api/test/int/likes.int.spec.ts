import { counterMismatches, rows } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { likeCount, NO_LIMITS, publish } from '../attacker/posts';
import { burst } from '../attacker/race';

let app: TestApp;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
});
afterAll(() => app.close());

const rowsFor = async (postId: string) =>
  (await rows(app.db.pool, 'SELECT 1 FROM likes WHERE post_id = $1', [postId])).length;

const mismatches = async (postId: string) =>
  (await counterMismatches(app.db.pool)).filter((m) => m.id === postId);

describe('likes', () => {
  it('repeat like is a no-op, repeat unlike too', async () => {
    const [author, fan] = await actors(app, 2);
    const id = await publish(author!);
    for (let i = 0; i < 3; i += 1) {
      expect((await fan!.put(`/api/posts/${id}/like`)).body).toEqual({
        liked: true,
        likeCount: 1,
      });
    }
    expect((await fan!.get(`/api/posts/${id}`)).body.likedByMe).toBe(true);
    for (let i = 0; i < 3; i += 1) {
      expect((await fan!.del(`/api/posts/${id}/like`)).body).toEqual({
        liked: false,
        likeCount: 0,
      });
    }
    expect(await mismatches(id)).toEqual([]);
  });

  it('counts one like however many identical requests race', async () => {
    const [author, fan] = await actors(app, 2);
    for (let round = 0; round < 10; round += 1) {
      const id = await publish(author!);
      await burst(20, () => fan!.put(`/api/posts/${id}/like`));
      expect(await rowsFor(id)).toBe(1);
      expect(await likeCount(fan!, id)).toBe(1);
    }
  });

  it('equals recount and never goes negative under mixed like and unlike bursts', async () => {
    const author = await actor(app);
    const fans = await actors(app, 10);
    const id = await publish(author);
    const replies = await burst(300, (i) => {
      const fan = fans[i % 10]!;
      return (i * 7) % 3 === 0
        ? fan.del(`/api/posts/${id}/like`)
        : fan.put(`/api/posts/${id}/like`);
    });
    expect(replies.filter((r) => r.status !== 200)).toEqual([]);
    expect(replies.every((r) => r.body.likeCount >= 0 && r.body.likeCount <= 10)).toBe(true);
    expect(await likeCount(author, id)).toBe(await rowsFor(id));
    expect(await mismatches(id)).toEqual([]);
  });

  it('is gone for a deleted post', async () => {
    const [author, fan] = await actors(app, 2);
    const id = await publish(author!);
    await author!.del(`/api/posts/${id}`);
    expect((await fan!.put(`/api/posts/${id}/like`)).status).toBe(404);
  });
});
