import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listen } from '../attacker/socket';
import type { TestApp } from '../attacker/app';
import { pollUntil } from '../attacker/race';
import { STACK, stack, type Person, type Stack } from './harness';

let s: Stack;
beforeAll(async () => {
  s = stack();
  await s.healthy();
});
afterAll(() => s.close());

const DEADLINE_MS = 2_000;

const surfaces = async (reader: Person, author: Person, postId: string) => {
  const [feed, newer, state, profile, byId, search, notifications] = await Promise.all([
    reader.get('/api/feed?limit=50'),
    reader.get('/api/feed/new'),
    reader.post('/api/posts-state', { ids: [postId] }),
    reader.get(`/api/users/${author.username}/posts`),
    reader.get(`/api/posts/${postId}`),
    reader.get(`/api/search/users?q=${author.username}`),
    reader.get('/api/notifications'),
  ]);
  const has = (items: { id: string }[] | undefined) => (items ?? []).some((p) => p.id === postId);
  return {
    feed:
      has(feed.body.items) ||
      has(newer.body.items) ||
      (state.body.items ?? []).some((i: { inFeed: boolean }) => i.inFeed),
    profile: has(profile.body.items),
    byId: byId.status === 200,
    search: (search.body.items ?? []).some((u: { id: number }) => u.id === author.id),
    notifications: (notifications.body.items ?? []).some((n: { actors: { id: number }[] }) =>
      n.actors.some((a) => a.id === author.id),
    ),
  };
};

type Surface = keyof Awaited<ReturnType<typeof surfaces>>;

const cases: readonly (readonly [
  string,
  (reader: Person, author: Person, postId: string) => Promise<unknown>,
  readonly Surface[],
])[] = [
  ['unfollow', (r, a) => r.del(`/api/users/${a.id}/follow`), ['feed']],
  [
    'block',
    (r, a) => a.put(`/api/users/${r.id}/block`),
    ['feed', 'profile', 'byId', 'search', 'notifications'],
  ],
  [
    'closing the account and removing the follower',
    async (r, a) => {
      await a.patch('/api/me/profile', { isPrivate: true });
      await r.del(`/api/users/${a.id}/follow`);
    },
    ['feed', 'profile', 'byId'],
  ],
  ['delete', (_, a, id) => a.del(`/api/posts/${id}`), ['feed', 'profile', 'byId']],
];

describe('no leaks through three copies and sockets', () => {
  it.each(cases)('%s', async (_, act, gone) => {
    for (let round = 0; round < 3; round += 1) {
      const [reader, author] = [await s.person(), await s.person()];
      await reader.put(`/api/users/${author.id}/follow`);
      const socket = await listen({ port: STACK.port } as TestApp, reader);
      const postId = (await author.post('/api/posts', { text: 'soon gone' })).body.id as string;
      const mine = (await reader.post('/api/posts', { text: 'mine' })).body.id as string;
      await author.post(`/api/posts/${mine}/comments`, { text: 'hi' });
      await s.jobsDone();
      const warm = await surfaces(reader, author, postId);
      for (const surface of gone) expect(warm[surface], surface).toBe(true);

      const polling = { active: true };
      let changedAt = Infinity;
      const late: string[] = [];
      const poller = (async () => {
        while (polling.active) {
          const askedAt = Date.now();
          const seen = await surfaces(reader, author, postId);
          for (const surface of gone) {
            if (seen[surface] && askedAt > changedAt + DEADLINE_MS) late.push(surface);
          }
        }
      })();
      await act(reader, author, postId);
      changedAt = Date.now();
      // Keep reading past the deadline.
      await pollUntil(async () => Date.now() > changedAt + DEADLINE_MS + 500, 5_000);
      polling.active = false;
      await poller;
      expect(late).toEqual([]);
      const after = await surfaces(reader, author, postId);
      for (const surface of gone) expect(after[surface], surface).toBe(false);
      const lateHints = socket.received.filter(
        (m) => m.event === 'feed.new' && m.at > changedAt + DEADLINE_MS,
      );
      expect(lateHints).toEqual([]);
      socket.socket.close();
    }
  });
});
