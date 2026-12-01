'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updatePost } from '@/entities/post';
import { api, unwrap, type PostCard } from '@/shared/api';
import { formatNumber } from '@/shared/lib';
import { likeMutationKey, markLiked, withLike } from '../model/like';

export const LikeButton = ({ post }: { readonly post: PostCard }) => {
  const client = useQueryClient();
  const key = likeMutationKey(post.id);
  const mutation = useMutation({
    mutationKey: key,
    // Taps are sent one after another, so the last one wins on the server too.
    scope: { id: key.join(':') },
    mutationFn: (liked: boolean) => {
      const params = { params: { path: { id: post.id } } };
      return unwrap(
        liked
          ? api.PUT('/api/posts/{id}/like', params)
          : api.DELETE('/api/posts/{id}/like', params),
      );
    },
    onMutate: (liked) => {
      markLiked(post.id);
      updatePost(client, post.id, (p) => withLike(p, liked));
    },
    onSuccess: (state) => {
      // An earlier answer must not undo a later tap that is still on its way.
      if (client.isMutating({ mutationKey: key }) > 1) return;
      updatePost(client, post.id, (p) => ({
        ...p,
        likedByMe: state.liked,
        likeCount: state.likeCount,
      }));
    },
    onSettled: () => {
      markLiked(post.id);
    },
    onError: (_, liked) => {
      updatePost(client, post.id, (p) => withLike(p, !liked));
    },
  });
  return (
    <button
      type="button"
      data-testid="like-button"
      aria-pressed={post.likedByMe}
      aria-label={post.likedByMe ? 'Убрать лайк' : 'Поставить лайк'}
      onClick={() => {
        mutation.mutate(!post.likedByMe);
      }}
      className="flex min-h-10 min-w-10 items-center gap-1.5 text-sm"
    >
      <span aria-hidden className={`text-xl ${post.likedByMe ? 'text-red-600' : ''}`}>
        {post.likedByMe ? '♥' : '♡'}
      </span>
      <span data-testid="like-count">{formatNumber(post.likeCount)}</span>
    </button>
  );
};
