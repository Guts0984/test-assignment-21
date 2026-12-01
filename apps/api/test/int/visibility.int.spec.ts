import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { feedIds, NO_LIMITS, publish } from '../attacker/posts';
import { redisProxy } from '../attacker/redis-proxy';

let app: TestApp;
let proxy: Awaited<ReturnType<typeof redisProxy>>;
beforeAll(async () => {
  proxy = await redisProxy();
  app = await startApp({ ...NO_LIMITS, REDIS_URL: proxy.url });
  await app.redis.ready();
});
afterAll(async () => {
  await app.close();
  await proxy.stop();
});

/** Everything one person can learn about another's post, path by path. */
const observe = async (viewer: Actor, author: Actor, postId: string) => {
  const [post, feed, profile, comments, search] = await Promise.all([
    viewer.get(`/api/posts/${postId}`),
    feedIds(viewer),
    viewer.get(`/api/users/${author.username}/posts`),
    viewer.get(`/api/posts/${postId}/comments`),
    viewer.get(`/api/search/users?q=${author.username}`),
  ]);
  const like = await viewer.put(`/api/posts/${postId}/like`);
  const comment = await viewer.post(`/api/posts/${postId}/comments`, { text: 'hi' });
  return {
    post: post.status === 200,
    feed: feed.includes(postId),
    profile: profile.status === 200 && profile.body.items.length > 0,
    comments: comments.status === 200,
    like: like.status === 200,
    comment: comment.status === 201,
    findable: search.body.items.some((u: { id: number }) => u.id === author.id),
  };
};

const everything = {
  post: true,
  feed: true,
  profile: true,
  comments: true,
  like: true,
  comment: true,
  findable: true,
};
const nothing = Object.fromEntries(Object.keys(everything).map((key) => [key, false]));

type Scene = {
  readonly name: string;
  readonly private: boolean;
  readonly arrange: (viewer: Actor, author: Actor) => Promise<unknown>;
  readonly sees: Record<string, boolean>;
};

const follow = (viewer: Actor, author: Actor) => viewer.put(`/api/users/${author.id}/follow`);
const approve = async (viewer: Actor, author: Actor) => {
  await follow(viewer, author);
  await author.post(`/api/me/follow-requests/${viewer.id}/accept`);
};

const scenes: readonly Scene[] = [
  {
    name: 'public post, follower',
    private: false,
    arrange: follow,
    sees: everything,
  },
  {
    name: 'public post, stranger (not in feed)',
    private: false,
    arrange: async () => undefined,
    sees: { ...everything, feed: false },
  },
  { name: 'private post: follower yes', private: true, arrange: approve, sees: everything },
  {
    name: 'private post: stranger no',
    private: true,
    arrange: async () => undefined,
    sees: { ...nothing, findable: true },
  },
  {
    name: 'private post: pending request no',
    private: true,
    arrange: follow,
    sees: { ...nothing, findable: true },
  },
  {
    name: 'viewer blocked the author',
    private: false,
    arrange: async (viewer, author) => {
      await follow(viewer, author);
      await viewer.put(`/api/users/${author.id}/block`);
    },
    sees: nothing,
  },
  {
    name: 'author blocked the viewer',
    private: false,
    arrange: async (viewer, author) => {
      await follow(viewer, author);
      await author.put(`/api/users/${viewer.id}/block`);
    },
    sees: nothing,
  },
];

describe('visibility on every read path: cold = warm = Redis down', () => {
  it.each(scenes)('$name', async (scene) => {
    const viewer = await actor(app);
    const author = await actor(app, { private: scene.private });
    const postId = await publish(author, 'secret');
    await scene.arrange(viewer, author);
    const cold = await observe(viewer, author, postId);
    const warm = await observe(viewer, author, postId);
    await proxy.stop();
    const down = await observe(viewer, author, postId);
    await proxy.start();
    await app.redis.ready();
    expect(cold).toEqual(scene.sees);
    expect(warm).toEqual(scene.sees);
    expect(down).toEqual(scene.sees);
  });
});
