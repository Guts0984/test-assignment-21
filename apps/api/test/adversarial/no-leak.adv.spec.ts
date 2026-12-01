import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { jobsDone } from '../attacker/outbox';
import { NO_LIMITS, publish } from '../attacker/posts';
import { workerFarm } from '../attacker/worker';

let app: TestApp;
let farm: ReturnType<typeof workerFarm>;
beforeAll(async () => {
  app = await startApp(NO_LIMITS);
  farm = workerFarm(app);
  await farm.start();
});
afterAll(async () => {
  await farm.stopAll();
  await app.close();
});

const DEADLINE_MS = 2_000;

/** Where the reader could still meet the post (or, after a block, its author). */
const surfaces = async (reader: Actor, author: Actor, postId: string) => {
  const [feed, newer, visible, profile, byId, search, notifications] = await Promise.all([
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
      visible.body.items.some((s: { inFeed: boolean }) => s.inFeed),
    profile: has(profile.body.items),
    byId: byId.status === 200,
    search: search.body.items.some((u: { id: number }) => u.id === author.id),
    notifications: notifications.body.items.some(
      (n: { actors: { id: number }[]; post: { id: string } | null }) =>
        n.post?.id === postId || n.actors.some((a) => a.id === author.id),
    ),
  };
};

type Trigger = {
  readonly name: string;
  readonly private: boolean;
  readonly act: (reader: Actor, author: Actor, postId: string) => Promise<unknown>;
  /** Surfaces that must be clean afterwards; the rest are legitimately unchanged. */
  readonly gone: readonly (keyof Awaited<ReturnType<typeof surfaces>>)[];
};

const triggers: readonly Trigger[] = [
  {
    name: 'unfollow',
    private: false,
    act: (reader, author) => reader.del(`/api/users/${author.id}/follow`),
    // A public post stays readable by anyone who looks; it only leaves the feed.
    gone: ['feed'],
  },
  {
    name: 'the author blocks the reader',
    private: false,
    act: (reader, author) => author.put(`/api/users/${reader.id}/block`),
    gone: ['feed', 'profile', 'byId', 'search', 'notifications'],
  },
  {
    name: 'a closed account removes the follower',
    private: false,
    // Closing alone keeps approved followers; the reader here stops being one.
    act: async (reader, author) => {
      await author.patch('/api/me/profile', { isPrivate: true });
      await reader.del(`/api/users/${author.id}/follow`);
    },
    gone: ['feed', 'profile', 'byId'],
  },
  {
    name: 'delete',
    private: false,
    act: (_, author, postId) => author.del(`/api/posts/${postId}`),
    gone: ['feed', 'profile', 'byId'],
  },
];

describe('no leaks under concurrent reading', () => {
  it.each(triggers)(
    '$name: gone within 2 s while the reader keeps polling',
    async (trigger) => {
      for (let round = 0; round < 10; round += 1) {
        const author = await actor(app, { private: trigger.private });
        const reader = await actor(app);
        await reader.put(`/api/users/${author.id}/follow`);
        const postId = await publish(author, 'soon gone');
        // The author's comment on the reader's post gives the reader a notification about them.
        const mine = await publish(reader, 'mine');
        await author.post(`/api/posts/${mine}/comments`, { text: 'hi' });
        await jobsDone(app);
        const warm = await surfaces(reader, author, postId);
        for (const surface of trigger.gone) expect(warm[surface], surface).toBe(true);

        const polling = { active: true };
        let changedAt = Infinity;
        const lateSightings: string[] = [];
        const poller = (async () => {
          while (polling.active) {
            const askedAt = Date.now();
            const seen = await surfaces(reader, author, postId);
            for (const surface of trigger.gone) {
              if (seen[surface] && askedAt > changedAt + DEADLINE_MS) lateSightings.push(surface);
              // Stronger than required: nothing asked after the answer may show it.
              if (seen[surface] && askedAt > changedAt) lateSightings.push(`early ${surface}`);
            }
          }
        })();
        await trigger.act(reader, author, postId);
        changedAt = Date.now();
        const after = await surfaces(reader, author, postId);
        polling.active = false;
        await poller;
        for (const surface of trigger.gone) expect(after[surface], surface).toBe(false);
        expect(lateSightings).toEqual([]);
      }
    },
    120_000,
  );
});
