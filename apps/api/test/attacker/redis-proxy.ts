import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { testEnvSource } from './env';

/**
 * Sits between one application and Redis, so a test can take Redis away from that application
 * without disturbing the tests running beside it.
 */
export const redisProxy = async () => {
  const target = new URL(testEnvSource()['REDIS_URL'] ?? '');
  const open = new Set<Socket>();
  let server: Server | undefined;
  let port = 0;
  // While hung, bytes are held back instead of forwarded: the server looks alive but silent.
  let hung = false;
  let held: (() => void)[] = [];

  const start = async () => {
    if (server) return;
    server = createServer((downstream) => {
      const upstream = connect(Number(target.port), target.hostname);
      for (const [from, to] of [
        [downstream, upstream],
        [upstream, downstream],
      ] as const) {
        open.add(from);
        from.on('error', () => from.destroy());
        from.on('close', () => {
          open.delete(from);
          to.destroy();
        });
        from.on('data', (chunk: Buffer) => {
          const forward = () => to.write(chunk);
          if (hung) held.push(forward);
          else forward();
        });
      }
    });
    await new Promise<void>((resolve) => server?.listen(port, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  };

  const stop = async () => {
    const closing = server;
    server = undefined;
    held = [];
    for (const socket of open) socket.destroy();
    if (!closing) return;
    await new Promise<void>((resolve) => {
      closing.close(() => {
        resolve();
      });
    });
  };

  /** Keeps connections open and forwards nothing, like a paused container. */
  const hang = () => {
    hung = true;
  };
  const resume = () => {
    hung = false;
    for (const forward of held.splice(0)) forward();
  };

  await start();
  return { url: `redis://127.0.0.1:${port}`, start, stop, hang, resume };
};
