import { Agent, request } from 'node:http';

const agent = new Agent({ keepAlive: true, maxSockets: 1024, scheduling: 'lifo' });

export type Reply = { readonly status: number; readonly body: Buffer };

export type Call = {
  readonly port: number;
  readonly method: string;
  readonly path: string;
  readonly token: string;
  readonly json?: unknown;
  readonly raw?: Buffer;
  readonly timeoutMs?: number;
};

const failures = new Map<string, number>();

const failed = (why: string): void => {
  failures.set(why, (failures.get(why) ?? 0) + 1);
};

/** What went wrong since the last call, by kind: statuses, timeouts and connection errors. */
export const takeFailures = (): Record<string, number> => {
  const taken = Object.fromEntries(
    [...failures].map(([why, count]) => [`failed: ${why}`, count] as const),
  );
  failures.clear();
  return taken;
};

/** Status 0 stands for a timeout or a broken connection. */
export const send = (call: Call): Promise<Reply> =>
  new Promise((resolve) => {
    const payload = call.raw ?? (call.json === undefined ? undefined : JSON.stringify(call.json));
    const outgoing = request(
      {
        agent,
        host: '127.0.0.1',
        port: call.port,
        method: call.method,
        path: call.path,
        headers: {
          cookie: `at=${call.token}`,
          // Said even when empty: otherwise Node announces a chunked body with no type.
          ...(call.method === 'GET'
            ? {}
            : { 'content-length': payload === undefined ? 0 : Buffer.byteLength(payload) }),
          ...(call.json === undefined ? {} : { 'content-type': 'application/json' }),
          ...(call.raw === undefined ? {} : { 'content-type': 'image/jpeg' }),
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          clearTimeout(timer);
          if ((response.statusCode ?? 0) >= 400) failed(`status ${response.statusCode}`);
          resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks) });
        });
        response.on('error', (error) => {
          failed(error.message);
          resolve({ status: 0, body: Buffer.alloc(0) });
        });
      },
    );
    const timer = setTimeout(() => {
      outgoing.destroy(new Error('timeout'));
    }, call.timeoutMs ?? 5_000);
    outgoing.on('error', (error) => {
      clearTimeout(timer);
      failed(error.message);
      resolve({ status: 0, body: Buffer.alloc(0) });
    });
    outgoing.end(payload);
  });

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- names what to expect
export const parse = <T>(reply: Reply): T => JSON.parse(reply.body.toString('utf8')) as T;
