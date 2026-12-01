import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { feedIds, NO_LIMITS, publish, readyPhoto, scrollAll } from '../attacker/posts';
import { burst } from '../attacker/race';

let app: TestApp;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
});
afterAll(() => app.close());

describe('posts', () => {
  it('publishes text with up to 4 photos in the given order', async () => {
    const [me] = await actors(app, 1);
    const photos = await Promise.all([1, 2, 3, 4].map(() => readyPhoto(app, me!)));
    const id = await publish(me!, 'four', photos.toReversed());
    const card = (await me!.get(`/api/posts/${id}`)).body;
    expect(card.photos.map((p: { id: string }) => p.id)).toEqual(photos.toReversed());
    expect(card).toMatchObject({ likeCount: 0, commentCount: 0, likedByMe: false });
  });

  it('5th photo rejected', async () => {
    const [me] = await actors(app, 1);
    const photos = await Promise.all([1, 2, 3, 4, 5].map(() => readyPhoto(app, me!)));
    const reply = await me!.post('/api/posts', { text: 'five', photoIds: photos });
    expect(reply.status).toBe(400);
    expect(reply.body.error.fields[0].path).toBe('photoIds');
  });

  it('foreign photo id rejected, and nothing is published', async () => {
    const [me, other] = await actors(app, 2);
    const own = await readyPhoto(app, me!);
    const foreign = await readyPhoto(app, other!);
    for (const photoIds of [[foreign], [own, foreign], [own, own]]) {
      expect((await me!.post('/api/posts', { text: 'x', photoIds })).status).toBe(400);
    }
    expect(await feedIds(me!)).toEqual([]);
    // The failed attempts did not consume the photo.
    await publish(me!, 'now it works', [own]);
  });

  it('uses a photo in one post only, also when two requests race for it', async () => {
    const [me] = await actors(app, 1);
    for (let round = 0; round < 10; round += 1) {
      const photo = await readyPhoto(app, me!);
      const replies = await burst(4, () => me!.post('/api/posts', { photoIds: [photo] }));
      expect(replies.map((r) => r.status).sort()).toEqual([201, 400, 400, 400]);
    }
    expect(await feedIds(me!, '?limit=50')).toHaveLength(10);
  });

  it('refuses a photo that is still processing', async () => {
    const [me] = await actors(app, 1);
    const photo = await readyPhoto(app, me!);
    await app.db.pool.query(`UPDATE photos SET status = 'processing' WHERE id = $1`, [photo]);
    expect((await me!.post('/api/posts', { photoIds: [photo] })).status).toBe(400);
  });

  it('refuses an empty post', async () => {
    const [me] = await actors(app, 1);
    for (const body of [{}, { text: '   ' }, { text: 'x'.repeat(2201) }]) {
      expect((await me!.post('/api/posts', body)).status).toBe(400);
    }
  });

  it('only the author deletes', async () => {
    const [author, other] = await actors(app, 2);
    await other!.put(`/api/users/${author!.id}/follow`);
    const id = await publish(author!);
    expect((await other!.del(`/api/posts/${id}`)).status).toBe(404);
    expect((await author!.del(`/api/posts/${id}`)).status).toBe(200);
    expect((await author!.del(`/api/posts/${id}`)).status).toBe(404);
    expect((await author!.get(`/api/posts/${id}`)).status).toBe(404);
    expect(await feedIds(other!)).toEqual([]);
  });

  it('pages a profile by cursor without duplicates', async () => {
    const [me, viewer] = await actors(app, 2);
    const published: string[] = [];
    for (let i = 0; i < 11; i += 1) published.push(await publish(me!, `p${i}`));
    const seen = await scrollAll(viewer!, `/api/users/${me!.username}/posts`, 3, () =>
      publish(me!, 'meanwhile'),
    );
    expect(seen).toEqual(published.toReversed());
  });
});
