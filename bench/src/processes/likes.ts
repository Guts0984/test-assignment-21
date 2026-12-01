import { DATA } from '../config';
import type { Context } from '../context';
import { openLoop } from '../load/drivers';
import { parse, send } from '../load/http';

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
    if (reply.status !== 200) return false;
    // A right answer, not only a fast one.
    const { liked, likeCount } = parse<{ liked: boolean; likeCount: number }>(reply);
    return liked === like && likeCount >= 0 && likeCount <= LIKERS;
  };

/**
 * Raises the load in steps. Freshly started processes given the full rate at once spend the
 * whole measurement working off the queue of their first cold seconds.
 */
export const warmUp = async (rate: number, fire: (index: number) => Promise<boolean>) => {
  for (const share of [0.25, 0.5, 0.75, 1]) {
    await openLoop({ rate: rate * share, durationMs: 5_000, fire });
  }
};
