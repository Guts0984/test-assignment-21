import { randomUUID } from 'node:crypto';
import type { Actor } from './actors';
import type { Client } from './client';
import type { TestApp } from './app';

/** High limits for tests that are about something else than limits. */
export const NO_LIMITS = Object.fromEntries(
  ['FOLLOWS', 'POSTS', 'LIKES', 'COMMENTS', 'SEARCH', 'REGISTER_IP', 'LOGIN_IP'].map((name) => [
    `RL_${name}_MAX`,
    '1000000',
  ]),
);

export const publish = async (author: Actor, text = 'hello', photoIds: string[] = []) => {
  const reply = await author.post('/api/posts', { text, photoIds });
  if (reply.status !== 201)
    throw new Error(`publish: ${reply.status} ${JSON.stringify(reply.body)}`);
  return reply.body.id as string;
};

const ids = (items: { id: string }[]) => items.map((item) => item.id);

export const feedIds = async (reader: Client, query = ''): Promise<string[]> =>
  ids((await reader.get(`/api/feed${query}`)).body.items);

/** Follows the cursor to the end, the way infinite scrolling does. */
export const scrollAll = async (
  reader: Client,
  path: string,
  limit: number,
  between?: (page: number) => Promise<unknown>,
): Promise<string[]> => {
  const seen: string[] = [];
  let cursor = '';
  for (let page = 0; ; page += 1) {
    const reply = await reader.get(`${path}?limit=${limit}${cursor}`);
    if (reply.status !== 200) throw new Error(`scroll: ${reply.status}`);
    seen.push(...ids(reply.body.items));
    if (!reply.body.nextCursor) return seen;
    cursor = `&cursor=${reply.body.nextCursor as string}`;
    await between?.(page);
  }
};

/** A processed photo, inserted directly: the upload pipeline has its own tests. */
export const readyPhoto = async (app: TestApp, owner: Actor): Promise<string> => {
  const id = randomUUID();
  await app.db.pool.query(
    `INSERT INTO photos (id, owner_id, purpose, status, original_key, width, height)
     VALUES ($1, $2, 'post', 'ready', $3, 800, 600)`,
    [id, owner.id, `originals/${id}`],
  );
  return id;
};

export const likeCount = async (viewer: Actor, postId: string): Promise<number> =>
  (await viewer.get(`/api/posts/${postId}`)).body.likeCount as number;
