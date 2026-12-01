import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { feedIds, NO_LIMITS, publish, scrollAll } from '../attacker/posts';
import { burst } from '../attacker/race';

let app: TestApp;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
});
afterAll(() => app.close());

const follow = (reader: Actor, ...authors: Actor[]) =>
  Promise.all(authors.map((author) => reader.put(`/api/users/${author.id}/follow`)));

const newestFirst = (ids: string[]) => [...ids].sort((a, b) => (BigInt(a) < BigInt(b) ? 1 : -1));

describe('feed', () => {
  it('keyset order: followed and own posts, newest first, nobody else', async () => {
    const [reader, a, b, stranger] = await actors(app, 4);
    await follow(reader!, a!, b!);
    const expected: string[] = [];
    for (const author of [a!, reader!, b!, a!]) expected.push(await publish(author));
    await publish(stranger!);
    expect(await feedIds(reader!)).toEqual(expected.toReversed());
  });

  it('loaded pages do not shift while others publish', async () => {
    const reader = await actor(app);
    const authors = await actors(app, 3);
    await follow(reader, ...authors);
    const before: string[] = [];
    for (let i = 0; i < 20; i += 1) before.push(await publish(authors[i % 3]!));
    const seen = await scrollAll(reader, '/api/feed', 3, () =>
      burst(3, (i) => publish(authors[i]!)),
    );
    expect(seen).toEqual(newestFirst(before));
  });

  it('reports posts newer than the top one, including late arrivals', async () => {
    const [reader, author] = await actors(app, 2);
    await follow(reader!, author!);
    const early = await publish(author!);
    const top = await publish(author!);
    const fresh = await publish(author!);
    const reply = (await reader!.get(`/api/feed/new?since=${top}`)).body;
    const found = reply.items.map((p: { id: string }) => p.id);
    // The overlap returns recent posts again on purpose; the client drops known ids.
    expect(found).toEqual([fresh, top, early]);
    expect(reply.hasMore).toBe(false);
    expect((await reader!.get('/api/feed/new')).body.items).toHaveLength(3);
  });

  it('reports the fresh state of shown posts and leaves out what is hidden', async () => {
    const [reader, a, b] = await actors(app, 3);
    await follow(reader!, a!, b!);
    const fromA = await publish(a!);
    const fromB = await publish(b!);
    const gone = await publish(a!);
    await a!.del(`/api/posts/${gone}`);
    await reader!.del(`/api/users/${b!.id}/follow`);
    await b!.put(`/api/posts/${fromA}/like`);
    const reply = await reader!.post('/api/posts-state', { ids: [fromA, fromB, gone, '1'] });
    const byId = new Map(reply.body.items.map((s: { id: string }) => [s.id, s]));
    expect([...byId.keys()].sort()).toEqual([fromA, fromB].sort());
    expect(byId.get(fromA)).toMatchObject({ likeCount: 1, likedByMe: false, inFeed: true });
    // Public, so still readable, but the reader unfollowed its author.
    expect(byId.get(fromB)).toMatchObject({ inFeed: false });
  });

  it('shows an empty last page rather than an error', async () => {
    const reader = await actor(app);
    expect((await reader.get('/api/feed')).body).toEqual({ items: [], nextCursor: null });
  });
});
