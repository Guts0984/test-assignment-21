import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { jpeg, processed } from '../attacker/images';
import { jobsDone } from '../attacker/outbox';
import { NO_LIMITS, publish } from '../attacker/posts';
import { burst, pollUntil } from '../attacker/race';
import { listen } from '../attacker/socket';
import { workerFarm } from '../attacker/worker';

let app: TestApp;
let farm: ReturnType<typeof workerFarm>;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
  farm = workerFarm(app);
  await farm.start();
  await farm.start();
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
});

describe('realtime hints', () => {
  it('announces a followed author post, and its removal', async () => {
    const [reader, author] = await actors(app, 2);
    await reader!.put(`/api/users/${author!.id}/follow`);
    await jobsDone(app);
    const socket = await listen(app, reader!);
    const id = await publish(author!, 'private words');
    expect((await socket.next('feed.new')).payload).toEqual({ postId: id, authorId: author!.id });
    await author!.del(`/api/posts/${id}`);
    expect((await socket.next('post.removed')).payload).toEqual({ postId: id });
    // Hints only: no content ever travels over the socket.
    expect(JSON.stringify(socket.received)).not.toContain('private words');
    socket.socket.close();
  });

  it('tells other tabs about a like, with the state', async () => {
    const [me, author] = await actors(app, 2);
    const id = await publish(author!);
    const tab = await listen(app, me!);
    await me!.put(`/api/posts/${id}/like`);
    expect((await tab.next('like.changed')).payload).toEqual({
      postId: id,
      liked: true,
      likeCount: 1,
    });
    tab.socket.close();
  });

  it('notifications: at most one message per second per person, and the last change arrives', async () => {
    const [author, ...fans] = await actors(app, 21);
    const id = await publish(author!);
    const socket = await listen(app, author!);
    const started = Date.now();
    // A steady stream of events for three and a half seconds.
    for (let i = 0; Date.now() - started < 3_500; i += 1) {
      const fan = fans[i % 20]!;
      await (Math.floor(i / 20) % 2
        ? fan.del(`/api/posts/${id}/like`)
        : fan.put(`/api/posts/${id}/like`));
    }
    await burst(20, (i) => fans[i]!.put(`/api/posts/${id}/like`));
    const lastChange = Date.now();
    await jobsDone(app);
    await pollUntil(
      async () => socket.of('notifications.changed').some((m) => m.at >= lastChange),
      5_000,
      'final message',
    );
    const times = socket.of('notifications.changed').map((m) => m.at);
    process.stderr.write(
      `DEBUG ${times.map((t) => t - started).join(' ')} last=${lastChange - started}\n`,
    );
    const gaps = times.slice(1).map((at, i) => at - times[i]!);
    expect(times.length).toBeGreaterThanOrEqual(3);
    // Delivery jitter may shave a few milliseconds off the one-second spacing.
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(950);
    socket.socket.close();
  }, 60_000);

  it('reports an upload becoming ready to its owner only', async () => {
    const [me, other] = await actors(app, 2);
    const mine = await listen(app, me!);
    const theirs = await listen(app, other!);
    const photo = await processed(me!, await jpeg());
    expect((await mine.next('photo.updated')).payload).toEqual({
      photoId: photo.id,
      status: 'ready',
    });
    expect(theirs.of('photo.updated')).toEqual([]);
    mine.socket.close();
    theirs.socket.close();
  });
});
