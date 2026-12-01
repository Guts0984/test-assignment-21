import { rows } from '@app/db';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { jobsDone } from '../attacker/outbox';
import { NO_LIMITS, publish } from '../attacker/posts';
import { burst } from '../attacker/race';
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

type Item = {
  id: string;
  type: string;
  actorCount: number;
  actors: { id: number }[];
  unread: boolean;
};

const inbox = async (who: Actor) => {
  await jobsDone(app);
  const reply = await who.get('/api/notifications?limit=50');
  expect(reply.status).toBe(200);
  return reply.body as { items: Item[]; unreadCount: number; asOf: string };
};

const summary = (items: Item[]) =>
  items.map(({ type, actorCount, unread }) => ({ type, actorCount, unread }));

const storedGroups = async (recipient: Actor) =>
  (
    await rows(app.db.pool, 'SELECT 1 FROM notification_groups WHERE recipient_id = $1', [
      recipient.id,
    ])
  ).length;

const replayAll = () =>
  app.db.pool.query(
    `UPDATE outbox SET done_at = NULL, dispatched_at = NULL, attempts = 0 WHERE kind = 'notify'`,
  );

describe('notifications', () => {
  it('groups same-type events on one post', async () => {
    const [author, ...fans] = await actors(app, 8);
    const first = await publish(author!, 'one');
    const second = await publish(author!, 'two');
    await burst(7, (i) => fans[i]!.put(`/api/posts/${first}/like`));
    await fans[0]!.post(`/api/posts/${first}/comments`, { text: 'a' });
    await fans[0]!.post(`/api/posts/${first}/comments`, { text: 'b' });
    await fans[1]!.put(`/api/posts/${second}/like`);

    const { items, unreadCount } = await inbox(author!);
    expect(summary(items)).toEqual([
      { type: 'like', actorCount: 1, unread: true },
      { type: 'comment', actorCount: 1, unread: true },
      { type: 'like', actorCount: 7, unread: true },
    ]);
    expect(items[2]!.actors).toHaveLength(3);
    expect(unreadCount).toBe(3);
    expect(await storedGroups(author!)).toBe(3);
  });

  it('never tells people about themselves', async () => {
    const me = await actor(app);
    const id = await publish(me);
    await me.put(`/api/posts/${id}/like`);
    await me.post(`/api/posts/${id}/comments`, { text: 'me' });
    expect((await inbox(me)).items).toEqual([]);
  });

  it('counts an event once however often its job runs', async () => {
    const [author, a, b] = await actors(app, 3);
    const id = await publish(author!);
    await a!.put(`/api/posts/${id}/like`);
    await b!.put(`/api/posts/${id}/like`);
    await a!.put(`/api/users/${author!.id}/follow`);
    const before = await inbox(author!);
    for (let i = 0; i < 3; i += 1) {
      await replayAll();
      await jobsDone(app);
    }
    const after = await inbox(author!);
    expect(summary(after.items)).toEqual(summary(before.items));
    expect(await storedGroups(author!)).toBe(2);
  });

  it('removes an unliked person, and the group with the last one', async () => {
    const [author, a, b] = await actors(app, 3);
    const id = await publish(author!);
    await a!.put(`/api/posts/${id}/like`);
    await b!.put(`/api/posts/${id}/like`);
    await a!.del(`/api/posts/${id}/like`);
    // Taking the like back is visible at once, without waiting for any job.
    const now = (await author!.get('/api/notifications')).body.items;
    await jobsDone(app);
    const { items } = await inbox(author!);
    expect(items[0]!.actors.map((u) => u.id)).toEqual([b!.id]);
    expect(now.every((n: Item) => !n.actors.some((u) => u.id === a!.id))).toBe(true);
    await b!.del(`/api/posts/${id}/like`);
    expect(await inbox(author!)).toMatchObject({ items: [], unreadCount: 0 });
  });

  it('a blocked person is not in the group, nor in its count', async () => {
    const [author, good, bad] = await actors(app, 3);
    const id = await publish(author!);
    await good!.put(`/api/posts/${id}/like`);
    await bad!.put(`/api/posts/${id}/like`);
    await bad!.post(`/api/posts/${id}/comments`, { text: 'rude' });
    await inbox(author!);
    await author!.put(`/api/users/${bad!.id}/block`);
    const { items, unreadCount } = (await author!.get('/api/notifications')).body;
    expect(summary(items)).toEqual([{ type: 'like', actorCount: 1, unread: true }]);
    expect(items[0].actors[0].id).toBe(good!.id);
    expect(unreadCount).toBe(1);
  });

  it('groups follows of a day and keeps one entry for all follow requests', async () => {
    const author = await actor(app);
    const fans = await actors(app, 3);
    for (const fan of fans) await fan.put(`/api/users/${author.id}/follow`);
    expect(summary((await inbox(author)).items)).toEqual([
      { type: 'follow', actorCount: 3, unread: true },
    ]);
    const closed = await actor(app, { private: true });
    for (const fan of fans) await fan.put(`/api/users/${closed.id}/follow`);
    expect(summary((await inbox(closed)).items)).toEqual([
      { type: 'follow_request', actorCount: 3, unread: true },
    ]);
    await closed.post(`/api/me/follow-requests/${fans[0]!.id}/accept`);
    await closed.del(`/api/me/follow-requests/${fans[1]!.id}`);
    expect(summary((await inbox(closed)).items)).toEqual([
      { type: 'follow_request', actorCount: 1, unread: true },
    ]);
  });

  it('hides notifications about a deleted post', async () => {
    const [author, fan] = await actors(app, 2);
    const id = await publish(author!);
    await fan!.put(`/api/posts/${id}/like`);
    await inbox(author!);
    await author!.del(`/api/posts/${id}`);
    expect((await author!.get('/api/notifications')).body).toMatchObject({
      items: [],
      unreadCount: 0,
    });
  });

  it('unread equals recount through reading and new events', async () => {
    const [author, a, b] = await actors(app, 3);
    const posts = [await publish(author!), await publish(author!)];
    await a!.put(`/api/posts/${posts[0]}/like`);
    await a!.put(`/api/posts/${posts[1]}/like`);
    const first = await inbox(author!);
    expect(first.unreadCount).toBe(2);

    // Something arrives after the list was fetched: marking the list must not swallow it.
    await b!.put(`/api/posts/${posts[0]}/like`);
    await jobsDone(app);
    const ids = first.items.map((n) => n.id);
    const marked = await author!.post('/api/notifications/read', { ids, asOf: first.asOf });
    expect(marked.body).toEqual({ count: 1 });
    const second = await inbox(author!);
    expect(second.items.filter((n) => n.unread)).toHaveLength(second.unreadCount);

    await author!.post('/api/notifications/read', { ids, asOf: second.asOf });
    expect((await author!.get('/api/notifications/unread-count')).body).toEqual({ count: 0 });
    // A new like makes the group unread again; taking it back makes it read again.
    await b!.put(`/api/posts/${posts[1]}/like`);
    expect((await inbox(author!)).unreadCount).toBe(1);
    await b!.del(`/api/posts/${posts[1]}/like`);
    expect((await author!.get('/api/notifications/unread-count')).body).toEqual({ count: 0 });
  });

  it('cannot be marked read by somebody else', async () => {
    const [author, fan] = await actors(app, 2);
    const id = await publish(author!);
    await fan!.put(`/api/posts/${id}/like`);
    const { items, asOf } = await inbox(author!);
    await fan!.post('/api/notifications/read', { ids: [items[0]!.id], asOf });
    expect((await author!.get('/api/notifications/unread-count')).body).toEqual({ count: 1 });
  });

  it('pages the list without repeats', async () => {
    const [author, fan] = await actors(app, 2);
    for (let i = 0; i < 7; i += 1) {
      await fan!.put(`/api/posts/${await publish(author!, `n${i}`)}/like`);
    }
    await jobsDone(app);
    const seen: string[] = [];
    let cursor = '';
    do {
      const { body } = await author!.get(`/api/notifications?limit=3${cursor}`);
      seen.push(...body.items.map((n: Item) => n.id));
      cursor = body.nextCursor ? `&cursor=${body.nextCursor}` : '';
    } while (cursor);
    expect(new Set(seen).size).toBe(7);
    expect(seen).toHaveLength(7);
    const tag = randomBytes(4).toString('hex');
    expect((await author!.get(`/api/notifications?cursor=${tag}`)).status).toBe(400);
  });
});
