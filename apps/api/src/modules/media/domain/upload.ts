import { err, ok, SNIFF_BYTES, sniffImage, type ImageKind, type Result } from '@app/shared';
import { Readable } from 'node:stream';

export type Upload = {
  readonly kind: ImageKind;
  /** The whole body again, including the bytes already inspected. */
  readonly body: Readable;
};

/** Reads just enough of the stream to know the type, without holding the file in memory. */
export const inspectUpload = async (
  source: AsyncIterable<Buffer>,
): Promise<Result<Upload, 'unsupported'>> => {
  const iterator = source[Symbol.asyncIterator]();
  const head: Buffer[] = [];
  let length = 0;
  while (length < SNIFF_BYTES) {
    const next = await iterator.next();
    if (next.done) break;
    head.push(next.value);
    length += next.value.length;
  }
  const start = Buffer.concat(head);
  const kind = sniffImage(start);
  if (!kind) return err('unsupported' as const);
  const body = Readable.from(
    (async function* () {
      yield start;
      for (let next = await iterator.next(); !next.done; next = await iterator.next()) {
        yield next.value;
      }
    })(),
  );
  return ok({ kind, body });
};
