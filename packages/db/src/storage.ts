import { Client } from 'minio';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export type StorageOptions = {
  readonly endpoint: string;
  readonly bucket: string;
  readonly accessKey: string;
  readonly secretKey: string;
  /** Memory held per upload of unknown length. */
  readonly partSize?: number;
};

const MIN_PART = 5 * 1024 * 1024;
const REGION = 'us-east-1';

const UPLOAD_URL_TTL_SEC = 60;
const UPLOAD_IDLE_MS = 30_000;

/** One streamed PUT. Nothing is buffered or hashed here, unlike the client's own upload. */
const streamTo = async (target: string, body: Readable, size: number, type: string) => {
  const open = target.startsWith('https:') ? httpsRequest : httpRequest;
  const outgoing = open(target, {
    method: 'PUT',
    headers: { 'content-length': size, 'content-type': type },
    timeout: UPLOAD_IDLE_MS,
  });
  outgoing.on('timeout', () => outgoing.destroy(new Error('storage timeout')));
  const answered = new Promise<number>((resolve, reject) => {
    outgoing.on('error', reject);
    outgoing.on('response', (response) => {
      response.resume();
      response.on('end', () => {
        resolve(response.statusCode ?? 0);
      });
      response.on('error', reject);
    });
  });
  const [status] = await Promise.all([answered, pipeline(body, outgoing)]);
  if (status !== 200) throw new Error(`storage answered ${status}`);
};

export const createStorage = (options: StorageOptions) => {
  const url = new URL(options.endpoint);
  const client = new Client({
    endPoint: url.hostname,
    port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
    useSSL: url.protocol === 'https:',
    accessKey: options.accessKey,
    secretKey: options.secretKey,
    // Known up front, so that signing a URL needs no request.
    region: REGION,
    partSize: options.partSize ?? MIN_PART,
  });
  const { bucket } = options;
  return {
    ensureBucket: async (): Promise<void> => {
      try {
        if (!(await client.bucketExists(bucket))) await client.makeBucket(bucket, REGION);
      } catch (error) {
        // Several processes may create it at the same moment.
        const code = (error as { code?: string }).code;
        if (code !== 'BucketAlreadyOwnedByYou' && code !== 'BucketAlreadyExists') throw error;
      }
    },
    /** `size` unknown: the object is sent in parts as the stream produces them. */
    put: async (key: string, body: Buffer | Readable, size: number | undefined, type: string) => {
      if (body instanceof Readable && size !== undefined) {
        const target = await client.presignedPutObject(bucket, key, UPLOAD_URL_TTL_SEC);
        await streamTo(target, body, size, type);
        return;
      }
      await client.putObject(bucket, key, body, size, { 'Content-Type': type });
    },
    get: (key: string): Promise<Readable> => client.getObject(bucket, key),
    size: async (key: string): Promise<number> => (await client.statObject(bucket, key)).size,
    type: async (key: string): Promise<string | undefined> => {
      const { metaData } = await client.statObject(bucket, key);
      return (metaData as Record<string, string | undefined>)['content-type'];
    },
    remove: async (keys: readonly string[]): Promise<void> => {
      if (keys.length > 0) await client.removeObjects(bucket, [...keys]);
    },
    list: async (prefix: string): Promise<string[]> => {
      const names: string[] = [];
      for await (const item of client.listObjectsV2(bucket, prefix, true)) {
        const { name } = item as { name?: string };
        if (name) names.push(name);
      }
      return names;
    },
    /** A URL for the proxy to fetch on the API's behalf. It never reaches a browser. */
    presign: (key: string, ttlSec: number, headers: Record<string, string> = {}) =>
      client.presignedGetObject(bucket, key, ttlSec, headers),
  } as const;
};

export type Storage = ReturnType<typeof createStorage>;
