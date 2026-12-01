import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { heic, jpeg, png, processed } from '../attacker/images';
import { NO_LIMITS, publish } from '../attacker/posts';
import { workerFarm } from '../attacker/worker';

let app: TestApp;
let farm: ReturnType<typeof workerFarm>;
beforeAll(async () => {
  app = await startApp({ ...NO_LIMITS, RL_UPLOADS_MAX: '10000' });
  farm = workerFarm(app);
  await farm.start();
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
});

const variant = async (who: Actor, id: string, size: number) => {
  const reply = await who.get(`/api/media/photos/${id}/${size}`);
  expect(reply.status).toBe(200);
  expect(reply.headers['content-type']).toBe('image/webp');
  return { reply, meta: await sharp(reply.bytes).metadata() };
};

describe('photos', () => {
  it.each([
    ['JPEG', () => jpeg(2000, 1000), [360, 720, 1280], 2000],
    ['PNG', () => png(800, 800), [360, 720, 800], 800],
    ['a real HEIC', async () => heic(), [360, 720, 1280], 1600],
  ] as const)('%s becomes three WebP sizes, never enlarged', async (_, make, widths, original) => {
    const me = await actor(app);
    const photo = await processed(me, await make());
    expect(photo).toMatchObject({ status: 'ready', errorCode: null });
    for (const [i, size] of [360, 720, 1280].entries()) {
      const { meta } = await variant(me, photo.id, size);
      expect(meta.format).toBe('webp');
      expect(meta.width).toBe(widths[i]);
    }
    const postId = await publish(me, 'photo', [photo.id]);
    expect((await me.get(`/api/posts/${postId}`)).body.photos[0].width).toBe(original);
  });

  it('turns a rotated camera photo upright and drops EXIF with its GPS position', async () => {
    const me = await actor(app);
    const source = await sharp(await jpeg(1000, 500))
      .withExif({
        IFD0: { Copyright: 'secret-owner' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '50/1 27/1 0/1' },
      })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect(source.includes('secret-owner')).toBe(true);
    const photo = await processed(me, source);
    const { reply, meta } = await variant(me, photo.id, 360);
    expect([meta.width, meta.height]).toEqual([360, 720]);
    expect(meta.exif).toBeUndefined();
    expect(reply.bytes.includes('secret-owner')).toBe(false);
  });

  it('ETag, Cache-Control, 304, and the check still runs for a revalidation', async () => {
    const [author, reader] = await actors(app, 2);
    const photo = await processed(author!, await jpeg());
    const postId = await publish(author!, 'p', [photo.id]);
    const path = `/api/media/photos/${photo.id}/720`;
    const first = await reader!.get(path);
    expect(first.headers['cache-control']).toBe('private, max-age=1, must-revalidate');
    expect(first.headers['x-content-type-options']).toBe('nosniff');
    const etag = first.headers.etag as string;
    const again = await reader!.get(path, { headers: { 'if-none-match': etag } });
    expect(again.status).toBe(304);
    expect(again.bytes).toHaveLength(0);
    await author!.del(`/api/posts/${postId}`);
    expect((await reader!.get(path, { headers: { 'if-none-match': etag } })).status).toBe(404);
  });

  it('shows an avatar on the profile and cards, briefly cached', async () => {
    const [me, other] = await actors(app, 2);
    const photo = await processed(me!, await png(), 'avatar');
    expect((await me!.patch('/api/me/profile', { avatarPhotoId: photo.id })).status).toBe(200);
    expect((await other!.get(`/api/users/${me!.username}`)).body.avatarPhotoId).toBe(photo.id);
    const reply = await other!.get(`/api/media/photos/${photo.id}/360`);
    expect(reply.headers['cache-control']).toContain('max-age=60');
    await me!.patch('/api/me/profile', { avatarPhotoId: null });
    expect((await other!.get(`/api/media/photos/${photo.id}/360`)).status).toBe(404);
  });

  it('accepts as avatar only an own processed avatar upload', async () => {
    const [me, other] = await actors(app, 2);
    const foreign = await processed(other!, await png(), 'avatar');
    const postPhoto = await processed(me!, await png(), 'post');
    for (const avatarPhotoId of [foreign.id, postPhoto.id]) {
      const reply = await me!.patch('/api/me/profile', { avatarPhotoId, name: 'changed' });
      expect(reply.status).toBe(400);
    }
    expect((await me!.get('/api/auth/me')).body).toMatchObject({
      avatarPhotoId: null,
      name: me!.name,
    });
  });
});
