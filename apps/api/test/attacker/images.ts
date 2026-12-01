import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Actor } from './actors';
import { pollUntil } from './race';

export const heic = (): Buffer => readFileSync(join(__dirname, '..', 'fixtures', 'gradient.heic'));

const canvas = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 30, g: 120, b: 200 } } });

export const jpeg = (width = 1600, height = 900) => canvas(width, height).jpeg().toBuffer();
export const png = (width = 800, height = 800) => canvas(width, height).png().toBuffer();

export const upload = (
  who: Actor,
  file: Buffer,
  options: { purpose?: string; type?: string; query?: string } = {},
) =>
  who.send('POST', `/api/photos?purpose=${options.purpose ?? 'post'}${options.query ?? ''}`, {
    raw: file,
    headers: { 'content-type': options.type ?? 'image/jpeg' },
  });

/** Uploads and waits for the worker. */
export const processed = async (who: Actor, file: Buffer, purpose = 'post') => {
  const reply = await upload(who, file, { purpose });
  if (reply.status !== 202) throw new Error(`upload: ${reply.status}`);
  return pollUntil(
    async () => {
      const { body } = await who.get(`/api/photos/${reply.body.id}`);
      return body.status === 'processing'
        ? undefined
        : (body as { id: string; status: string; errorCode: string | null });
    },
    20_000,
    'photo processed',
  );
};
