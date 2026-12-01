'use client';

import { STATE_POLL_MS } from '@app/shared/limits';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { CommentItem } from '@/entities/comment';
import { feedKey, postKey, type Pages } from '@/entities/post';
import { CommentForm } from '@/features/add-comment';
import { api, ApiError, unwrap, type PostCard } from '@/shared/api';
import { countOf } from '@/shared/lib';
import { Button } from '@/shared/ui';
import { PostItem } from '@/widgets/post/@x/post-details';

/** `null`: the post is gone or not ours to see. */
const fetchPost = async (id: string): Promise<PostCard | null> => {
  try {
    return await unwrap(api.GET('/api/posts/{id}', { params: { path: { id } } }));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
};

const Comments = ({ postId, total }: { readonly postId: string; readonly total: number }) => {
  const list = useInfiniteQuery({
    // The count in the key brings new comments in as soon as the card learns about them.
    queryKey: ['comments', postId, total],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/posts/{id}/comments', {
          params: { path: { id: postId }, query: pageParam ? { cursor: pageParam } : {} },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: (previous) => previous,
    // Comments of somebody blocked meanwhile leave the open post too.
    refetchInterval: STATE_POLL_MS,
  });
  return (
    <section aria-label="Comments" className="flex flex-col gap-3">
      <h2 className="font-semibold">{countOf(total, ['comment', 'comments'])}</h2>
      <CommentForm postId={postId} />
      <ul>
        {list.data?.pages
          .flatMap((page) => page.items)
          .map((comment) => (
            <CommentItem key={comment.id} comment={comment} />
          ))}
      </ul>
      {list.hasNextPage && (
        <Button variant="secondary" onClick={() => void list.fetchNextPage()}>
          Show more
        </Button>
      )}
    </section>
  );
};

export const PostDetails = ({ id }: { readonly id: string }) => {
  const client = useQueryClient();
  const { data: post, isError } = useQuery({
    queryKey: postKey(id),
    queryFn: () => fetchPost(id),
    refetchInterval: STATE_POLL_MS,
    // Shown at once from the feed while the fresh copy loads.
    placeholderData: () =>
      client
        .getQueryData<Pages>(feedKey)
        ?.pages.flatMap((page) => page.items)
        .find((item) => item.id === id),
  });
  if (!post) {
    return (
      <p data-testid="post-missing" className="py-10 text-center text-neutral-600">
        {isError || post === null ? 'This post is not available' : 'Loading…'}
      </p>
    );
  }
  return (
    <>
      <PostItem post={post} eager />
      <Comments postId={post.id} total={post.commentCount} />
    </>
  );
};
