import { STATE_BATCH_MAX } from '@app/shared/limits';
import type { QueryClient } from '@tanstack/react-query';
import { removeEverywhere, removeFromFeed, updatePost } from '@/entities/post';
import { likedSince, likeMutationKey } from '@/features/like-post/@x/realtime';
import { api, unwrap } from '@/shared/api';

const batches = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

/**
 * Asks the server about posts that are on screen and applies the answer: new counters, gone
 * from this feed, or gone altogether. This holds even if every socket message is lost.
 */
export const syncPostState = async (client: QueryClient, ids: readonly string[]): Promise<void> => {
  for (const batch of batches(ids, STATE_BATCH_MAX)) {
    const askedAt = performance.now();
    const { items } = await unwrap(api.POST('/api/posts-state', { body: { ids: batch } }));
    const visible = new Map(items.map((state) => [state.id, state]));
    removeEverywhere(client, new Set(batch.filter((id) => !visible.has(id))));
    removeFromFeed(client, new Set(items.filter((s) => !s.inFeed).map((s) => s.id)));
    for (const { id, inFeed: _, ...counters } of items) {
      // A like on its way, or made after the question, knows better than this answer.
      const tapping = client.isMutating({ mutationKey: likeMutationKey(id) }) > 0;
      if (tapping || likedSince(id, askedAt)) continue;
      updatePost(client, id, (post) =>
        post.likeCount === counters.likeCount &&
        post.commentCount === counters.commentCount &&
        post.likedByMe === counters.likedByMe
          ? post
          : { ...post, ...counters },
      );
    }
  }
};
