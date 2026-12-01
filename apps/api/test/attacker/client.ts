import { randomInt } from 'node:crypto';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';

export type Reply = {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  /** Parsed when the answer is JSON, text otherwise. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- checked by assertions
  readonly body: any;
  readonly bytes: Buffer;
};

export type RequestOptions = {
  readonly json?: unknown;
  readonly raw?: string | Buffer;
  readonly headers?: Readonly<Record<string, string>>;
};

/** Every loopback address works on Linux, so each client can be a different "machine". */
export const randomIp = (): string =>
  `127.${randomInt(1, 250)}.${randomInt(1, 250)}.${randomInt(2, 250)}`;

export const client = (options: { readonly port: number; readonly ip?: string }) => {
  const ip = options.ip ?? randomIp();
  const cookies = new Map<string, string>();

  const send = (method: string, path: string, init: RequestOptions = {}): Promise<Reply> =>
    new Promise((resolve, reject) => {
      const payload = init.raw ?? (init.json === undefined ? undefined : JSON.stringify(init.json));
      const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
      const outgoing = httpRequest(
        {
          host: '127.0.0.1',
          port: options.port,
          localAddress: ip,
          method,
          path,
          timeout: 20_000,
          headers: {
            ...(cookie ? { cookie } : {}),
            ...(init.json === undefined ? {} : { 'content-type': 'application/json' }),
            ...(payload === undefined ? {} : { 'content-length': Buffer.byteLength(payload) }),
            ...init.headers,
          },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => {
            for (const line of response.headers['set-cookie'] ?? []) {
              const [pair = ''] = line.split(';');
              const at = pair.indexOf('=');
              const [name, value] = [pair.slice(0, at), pair.slice(at + 1)];
              if (value) cookies.set(name, value);
              else cookies.delete(name);
            }
            const bytes = Buffer.concat(chunks);
            const text = bytes.toString('utf8');
            const isJson = response.headers['content-type']?.includes('application/json');
            resolve({
              status: response.statusCode ?? 0,
              headers: response.headers,
              body: isJson ? (JSON.parse(text) as unknown) : text,
              bytes,
            });
          });
          response.on('error', reject);
        },
      );
      outgoing.on('timeout', () => outgoing.destroy(new Error(`timeout: ${method} ${path}`)));
      outgoing.on('error', reject);
      outgoing.end(payload);
    });

  return {
    ip,
    cookies,
    send,
    get: (path: string, init?: RequestOptions) => send('GET', path, init),
    post: (path: string, json?: unknown, init?: RequestOptions) =>
      send('POST', path, { ...init, json }),
    put: (path: string, json?: unknown) => send('PUT', path, { json }),
    patch: (path: string, json?: unknown) => send('PATCH', path, { json }),
    del: (path: string) => send('DELETE', path),
  };
};

export type Client = ReturnType<typeof client>;
