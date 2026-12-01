import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { PostCard, PostPage } from '@/shared/api';

export const feedKey = ['feed'] as const;
export const profilePostsKey = (username: string) => ['profile-posts', username] as const;
export const postKey = (id: string) => ['post', id] as const;

export type Pages = InfiniteData<PostPage, string | undefined>;

/** Returns the same object when nothing changed, so React re-renders only what did. */
export const mapPages = (data: Pages, change: (post: PostCard) => PostCard | undefined): Pages => {
  const pages = data.pages.map((page) => {
    const items = page.items.flatMap((post) => change(post) ?? []);
    const same =
      items.length === page.items.length && items.every((item, i) => item === page.items[i]);
    return same ? page : { ...page, items };
  });
  return pages.every((page, i) => page === data.pages[i]) ? data : { ...data, pages };
};

/** Puts posts at the top, dropping any that are already loaded. */
export const prependPosts = (data: Pages, posts: readonly PostCard[]): Pages => {
  const known = new Set(data.pages.flatMap((page) => page.items.map((post) => post.id)));
  const fresh = posts.filter((post) => !known.has(post.id));
  const [first, ...rest] = data.pages;
  if (!first || fresh.length === 0) return data;
  return { ...data, pages: [{ ...first, items: [...fresh, ...first.items] }, ...rest] };
};

/** One post may be shown by several queries; all of them change together. */
export const updatePost = (
  client: QueryClient,
  id: string,
  change: (post: PostCard) => PostCard,
): void => {
  const apply = (post: PostCard) => (post.id === id ? change(post) : post);
  for (const queryKey of [feedKey, ['profile-posts']]) {
    client.setQueriesData<Pages>({ queryKey }, (data) => data && mapPages(data, apply));
  }
  // `null` marks a post that stopped being visible.
  client.setQueryData<PostCard | null>(postKey(id), (post) => post && change(post));
};

export const removeFromFeed = (client: QueryClient, ids: ReadonlySet<string>): void => {
  client.setQueryData<Pages>(
    feedKey,
    (data) => data && mapPages(data, (post) => (ids.has(post.id) ? undefined : post)),
  );
};

/** The post is gone for this viewer: from every list and from its own page. */
export const removeEverywhere = (client: QueryClient, ids: ReadonlySet<string>): void => {
  const drop = (post: PostCard) => (ids.has(post.id) ? undefined : post);
  for (const queryKey of [feedKey, ['profile-posts']]) {
    client.setQueriesData<Pages>({ queryKey }, (data) => data && mapPages(data, drop));
  }
  for (const id of ids) client.setQueryData(postKey(id), null);
};
