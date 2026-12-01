import { errorBodySchema } from '@app/shared';
import { deflateSync, crc32 } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { heic, jpeg, png, processed, upload } from '../attacker/images';
import { NO_LIMITS } from '../attacker/posts';
import { workerFarm } from '../attacker/worker';

const LIMIT = 10 * 1024 * 1024;
let app: TestApp;
let farm: ReturnType<typeof workerFarm>;
let me: Actor;
beforeAll(async () => {
  app = await startApp({ ...NO_LIMITS, RL_UPLOADS_MAX: '10000' });
  farm = workerFarm(app);
  await farm.start();
  me = await actor(app);
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
});

const stored = async () => await app.db.prisma.photos.count({ where: { owner_id: me.id } });

/** A valid PNG header claiming a huge picture, in a few hundred bytes. */
const pixelBomb = (side: number) => {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(1000))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

describe('hostile uploads', () => {
  it.each([
    ['PHP', '<?php system($_GET["cmd"]); ?>'.repeat(4)],
    ['HTML', '<!doctype html><script>fetch("/api/auth/me")</script>'.repeat(3)],
    ['SVG', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'.repeat(3)],
    ['GIF', `GIF89a${'x'.repeat(200)}`],
    ['plain text', 'hello '.repeat(50)],
  ])('%s renamed to .jpg and sent as image/jpeg → 415', async (_, content) => {
    const before = await stored();
    const reply = await upload(me, Buffer.from(content), { type: 'image/jpeg' });
    expect(reply.status).toBe(415);
    expect(errorBodySchema.parse(reply.body).error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    expect(await stored()).toBe(before);
  });

  it('decides by content, whatever the Content-Type claims', async () => {
    const reply = await upload(me, await png(), { type: 'text/html' });
    expect(reply.status).toBe(202);
  });

  it('takes exactly 10 MB and refuses one byte more with 413', async () => {
    const base = await jpeg(100, 100);
    const padded = (size: number) => Buffer.concat([base, Buffer.alloc(size - base.length)]);
    expect((await upload(me, padded(LIMIT))).status).toBe(202);
    const before = await stored();
    const reply = await upload(me, padded(LIMIT + 1));
    expect(reply.status).toBe(413);
    expect(reply.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(await stored()).toBe(before);
  });

  it('refuses a body of unannounced length and an empty one', async () => {
    const chunked = await me
      .send('POST', '/api/photos?purpose=post', {
        raw: await jpeg(),
        headers: {
          'content-type': 'image/jpeg',
          'transfer-encoding': 'chunked',
          'content-length': '',
        },
      })
      .catch(() => ({ status: 400 }));
    expect(chunked.status).toBe(400);
    expect((await upload(me, Buffer.alloc(0))).status).toBe(400);
  });

  it.each([
    ['a decompression bomb', async () => pixelBomb(60_000), 'PHOTO_TOO_MANY_PIXELS'],
    ['a truncated JPEG', async () => (await jpeg(3000, 2000)).subarray(0, 900), 'PHOTO_UNREADABLE'],
    ['a truncated HEIC', async () => heic().subarray(0, 600), 'PHOTO_UNREADABLE'],
    [
      'a JPEG signature followed by PHP',
      async () =>
        Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('<?php ?>'.repeat(50))]),
      'PHOTO_UNREADABLE',
    ],
  ])('%s ends as a failed photo with a code', async (_, make, code) => {
    const photo = await processed(me, await make());
    expect(photo).toMatchObject({ status: 'failed', errorCode: code });
    expect((await me.get(`/api/media/photos/${photo.id}/360`)).status).toBe(404);
    expect((await me.post('/api/posts', { photoIds: [photo.id] })).status).toBe(400);
  });

  it('survives them and keeps processing', async () => {
    expect((await processed(me, await jpeg())).status).toBe('ready');
  });

  it('serves nothing of a payload appended to a real image', async () => {
    const payload = '<script>alert("polyglot")</script>';
    const photo = await processed(me, Buffer.concat([await jpeg(), Buffer.from(payload)]));
    expect(photo.status).toBe('ready');
    for (const size of [360, 720, 1280]) {
      const reply = await me.get(`/api/media/photos/${photo.id}/${size}`);
      expect(reply.bytes.includes('polyglot')).toBe(false);
      expect(reply.headers['content-type']).toBe('image/webp');
    }
  });

  it('never uses a client name or id in storage, and cannot rewrite a photo', async () => {
    const first = await upload(me, await jpeg(), {
      query: '',
    });
    for (const query of [`&id=${first.body.id as string}`, '&name=../../etc/passwd', '&key=x']) {
      expect((await upload(me, await png(), { query })).status).toBe(400);
    }
    const second = await me.send('PUT', `/api/photos/${first.body.id}`, {
      raw: await png(),
      headers: { 'content-type': 'image/png' },
    });
    expect(second.status).toBeGreaterThanOrEqual(400);
    const row = await app.db.prisma.photos.findUnique({ where: { id: first.body.id } });
    expect(row?.original_key).toBe(`originals/${first.body.id}`);
  });

  it('hides unpublished photos and their status from everyone else', async () => {
    const [owner, other] = await actors(app, 2);
    const photo = await processed(owner!, await jpeg());
    expect((await other!.get(`/api/photos/${photo.id}`)).status).toBe(404);
    expect((await other!.get(`/api/media/photos/${photo.id}/360`)).status).toBe(404);
    expect((await other!.get(`/api/media/photos/${photo.id}/999`)).status).toBe(400);
    expect((await other!.get('/api/media/photos/..%2F..%2Fexports/360')).status).toBe(400);
  });
});
