import { PAGE_SIZE_DEFAULT } from '@app/shared/limits';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { feedKey, prependPosts, type Pages } from '@/entities/post';
import { newPostsKey } from '@/features/realtime';
import { api, unwrap, type PostPage } from '@/shared/api';

const fetchPage = (cursor: string | undefined) =>
  unwrap(
    api.GET('/api/feed', {
      params: { query: { limit: String(PAGE_SIZE_DEFAULT), ...(cursor ? { cursor } : {}) } },
    }),
  );

export const useFeed = (initial: PostPage | undefined) =>
  useInfiniteQuery<PostPage, Error, Pages, typeof feedKey, string | undefined>({
    queryKey: feedKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    ...(initial ? { initialData: { pages: [initial], pageParams: [undefined] } } : {}),
    // What is loaded stays as it is: coming back shows the same feed with no request.
    // Freshness comes from hints and the state check, which change single posts.
    staleTime: Infinity,
    gcTime: Infinity,
  });

/** Posts that exist above the loaded ones. They wait until the reader asks for them. */
export const useNewPosts = (feed: Pages | undefined) => {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: newPostsKey,
    queryFn: () => {
      const top = client.getQueryData<Pages>(feedKey)?.pages[0]?.items[0]?.id;
      return unwrap(api.GET('/api/feed/new', { params: { query: top ? { since: top } : {} } }));
    },
    enabled: feed !== undefined,
    staleTime: Infinity,
  });
  const loaded = new Set(feed?.pages.flatMap((page) => page.items.map((post) => post.id)));
  const fresh = query.data?.items.filter((post) => !loaded.has(post.id)) ?? [];

  const show = async () => {
    if (query.data?.hasMore) {
      // Too many to splice in: start again from the top.
      await client.resetQueries({ queryKey: feedKey });
    } else {
      client.setQueryData<Pages>(feedKey, (data) => data && prependPosts(data, fresh));
    }
    client.setQueryData(newPostsKey, { items: [], hasMore: false });
    window.scrollTo({ top: 0 });
  };

  return { count: fresh.length, more: query.data?.hasMore ?? false, show };
};
