'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { feedKey, PostCard, postKey, type Pages } from '@/entities/post';
import { LikeButton } from '@/features/like-post';
import { api, unwrap, type PostCard as Post } from '@/shared/api';
import { Button } from '@/shared/ui';
import { closePost } from '../model/open-post';

export const PostOverlay = ({ id }: { readonly id: string }) => {
  const client = useQueryClient();
  const { data: post, isError } = useQuery<Post | null>({
    queryKey: postKey(id),
    queryFn: () => unwrap(api.GET('/api/posts/{id}', { params: { path: { id } } })),
    // Shown at once from the feed while the fresh copy loads.
    placeholderData: () =>
      client
        .getQueryData<Pages>(feedKey)
        ?.pages.flatMap((page) => page.items)
        .find((item) => item.id === id),
  });
  return (
    <div role="dialog" aria-label="Пост" className="fixed inset-0 z-30 overflow-y-auto bg-white">
      <div className="mx-auto max-w-[632px] px-4 pt-3 pb-24">
        <Button variant="secondary" data-testid="back" onClick={closePost}>
          ← Назад
        </Button>
        {post && !isError ? (
          <PostCard post={post} eager actions={<LikeButton post={post} />} />
        ) : (
          <p className="py-10 text-center text-neutral-600">
            {isError || post === null ? 'Пост недоступен' : 'Загрузка…'}
          </p>
        )}
      </div>
    </div>
  );
};
