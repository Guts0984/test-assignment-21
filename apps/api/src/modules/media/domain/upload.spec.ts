import { describe, expect, it } from 'vitest';
import { inspectUpload } from './upload';

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);

const inPieces = async function* (data: Buffer, size: number) {
  for (let at = 0; at < data.length; at += size) yield data.subarray(at, at + size);
};

const drain = async (stream: AsyncIterable<Buffer>) => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
};

describe('inspectUpload', () => {
  it.each([1, 3, 64, 1000])('returns every byte when it arrives %i at a time', async (size) => {
    const result = await inspectUpload(inPieces(jpeg, size));
    expect(result.ok && result.value.kind).toBe('jpeg');
    expect(result.ok && (await drain(result.value.body)).equals(jpeg)).toBe(true);
  });

  it('refuses an empty body and text', async () => {
    expect((await inspectUpload(inPieces(Buffer.alloc(0), 1))).ok).toBe(false);
    expect((await inspectUpload(inPieces(Buffer.from('<html></html>'), 4))).ok).toBe(false);
  });
});
