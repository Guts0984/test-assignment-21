'use client';

import { useCallback, type ReactNode } from 'react';
import type { PostCard, PostPage } from '@/shared/api';
import { Button } from '@/shared/ui';
import { newPostsLabel } from '../model/pill';
import { useFeed, useNewPosts } from '../model/use-feed';
import { PostList } from './post-list';

export const Feed = ({
  initial,
  render,
}: {
  readonly initial: PostPage | undefined;
  readonly render: (post: PostCard, index: number) => ReactNode;
}) => {
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage, isError, refetch } =
    useFeed(initial);
  const fresh = useNewPosts(data);
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const posts = data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section aria-label="Лента">
      {fresh.count > 0 && (
        // Floats over the feed, so appearing moves nothing.
        <div className="fixed inset-x-0 top-3 z-20 flex justify-center">
          <button
            type="button"
            data-testid="new-posts"
            onClick={() => void fresh.show()}
            className="rounded-full bg-blue-700 px-5 py-2 text-sm font-semibold text-white shadow-lg"
          >
            {newPostsLabel(fresh.count, fresh.more)}
          </button>
        </div>
      )}
      <PostList listKey="feed" posts={posts} render={render} onEndReached={loadMore} />
      {data && posts.length === 0 && !hasNextPage && (
        <p className="py-10 text-center text-neutral-600">
          Здесь пока пусто. Найдите людей и подпишитесь на них.
        </p>
      )}
      {!data && !isError && <p className="py-10 text-center text-neutral-600">Загрузка…</p>}
      {isError && (
        <div className="py-6 text-center">
          <p className="mb-2 text-red-700">Не удалось загрузить ленту</p>
          <Button variant="secondary" onClick={() => void refetch()}>
            Повторить
          </Button>
        </div>
      )}
    </section>
  );
};
