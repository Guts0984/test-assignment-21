import { SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { jobsDone } from '../attacker/outbox';
import { NO_LIMITS, publish } from '../attacker/posts';
import { pollUntil } from '../attacker/race';
import { redisProxy } from '../attacker/redis-proxy';
import { attempt, listen } from '../attacker/socket';
import { workerFarm } from '../attacker/worker';

let app: TestApp;
let proxy: Awaited<ReturnType<typeof redisProxy>>;
let farm: ReturnType<typeof workerFarm>;
beforeAll(async () => {
  proxy = await redisProxy();
  app = await startApp({ ...NO_LIMITS, REDIS_URL: proxy.url });
  await app.redis.ready();
  farm = workerFarm(app);
  await farm.start();
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
  await proxy.stop();
});

describe('socket attacks', () => {
  it('refuses no session, a forged one, a refresh token and a foreign origin', async () => {
    const me = await actor(app);
    const forged = await new SignJWT({ sid: 'x' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(String(me.id))
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('guess'.repeat(8)));
    const real = `at=${me.cookies.get('at')}`;
    for (const headers of [
      {},
      { cookie: `at=${forged}` },
      { cookie: `at=${me.cookies.get('rt')}` },
      { cookie: real, origin: 'https://evil.example' },
    ]) {
      expect(await attempt(app, headers as Record<string, string>)).toBe('refused');
    }
    expect(await attempt(app, { cookie: real, origin: app.env.PUBLIC_ORIGIN })).toBe('connected');
  });

  it('ignores attempts to join somebody else room', async () => {
    const [victim, spy, fan] = await actors(app, 3);
    const spying = await listen(app, spy!);
    for (const message of ['join', 'subscribe', 'room']) {
      spying.socket.emit(message, `user:${victim!.id}`);
      spying.socket.emit(message, { userId: victim!.id });
    }
    const watching = await listen(app, victim!);
    const id = await publish(victim!);
    await fan!.put(`/api/posts/${id}/like`);
    await watching.next('notifications.changed');
    expect(spying.of('notifications.changed')).toEqual([]);
    spying.socket.close();
    watching.socket.close();
  });

  it('sends nothing about an author after a block, and tells both screens to drop them', async () => {
    const [reader, author] = await actors(app, 2);
    await reader!.put(`/api/users/${author!.id}/follow`);
    await jobsDone(app);
    const socket = await listen(app, reader!);
    await publish(author!);
    await socket.next('feed.new');
    await author!.put(`/api/users/${reader!.id}/block`);
    expect((await socket.next('feed.stale', 2_000)).payload).toEqual({ authorId: author!.id });
    socket.received.length = 0;
    const secret = await publish(author!);
    await author!.del(`/api/posts/${secret}`);
    await jobsDone(app);
    expect(
      socket.received.filter((m) => m.event === 'feed.new' || m.event === 'post.removed'),
    ).toEqual([]);
    socket.socket.close();
  });

  it('disconnects when the session that opened it expires', async () => {
    const short = await startApp({ ...NO_LIMITS, ACCESS_TTL_SEC: '2' });
    const me = await actor(short);
    const socket = await listen(short, me);
    await pollUntil(async () => socket.socket.disconnected, 5_000, 'disconnect');
    expect(await attempt(short, { cookie: socket.cookie })).toBe('refused');
    await short.close();
  });

  it('announces degradation while Redis is away and recovery after', async () => {
    const me = await actor(app);
    const socket = await listen(app, me);
    const states = () => socket.of('realtime.status').map((m) => m.payload.degraded);
    expect(states()).toEqual([false]);
    await proxy.stop();
    await pollUntil(async () => states().at(-1) === true, 3_000, 'degraded');
    await proxy.start();
    await pollUntil(async () => states().at(-1) === false, 5_000, 'recovered');
    socket.socket.close();
  });
});
