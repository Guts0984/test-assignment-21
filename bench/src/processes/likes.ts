import { DATA } from '../config';
import type { Context } from '../context';
import { send } from '../load/http';

/** 10,000 people, half liking and half unliking at any moment, each alternating. */
export const LIKERS = 10_000;

export const likerTokens = (context: Context): Promise<string[]> =>
  Promise.all(Array.from({ length: LIKERS }, (_, i) => context.token(DATA.crowdFirst + i)));

export const likeRequest =
  (context: Context, postId: string, tokens: readonly string[]) =>
  async (index: number): Promise<boolean> => {
    const person = index % LIKERS;
    const like = (person + Math.floor(index / LIKERS)) % 2 === 0;
    const reply = await send({
      port: context.port,
      method: like ? 'PUT' : 'DELETE',
      path: `/api/posts/${postId}/like`,
      token: tokens[person] ?? '',
    });
    return reply.status === 200;
  };
