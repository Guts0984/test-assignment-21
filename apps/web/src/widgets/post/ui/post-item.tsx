'use client';

import { PostCard } from '@/entities/post';
import { useMe } from '@/entities/session';
import { DeletePostButton } from '@/features/delete-post';
import { LikeButton } from '@/features/like-post';
import type { PostCard as Post } from '@/shared/api';
import { formatNumber } from '@/shared/lib';

type Props = {
  readonly post: Post;
  readonly eager?: boolean;
  /** Absent where the comments are already on screen. */
  readonly onOpen?: (id: string) => void;
};

/** A post with everything one can do to it. */
export const PostItem = ({ post, eager = false, onOpen }: Props) => {
  const mine = useMe().data?.id === post.author.id;
  return (
    <PostCard
      post={post}
      eager={eager}
      menu={mine ? <DeletePostButton postId={post.id} /> : undefined}
      actions={
        <>
          <LikeButton post={post} />
          {onOpen && (
            <button
              type="button"
              data-testid="open-post"
              onClick={() => {
                onOpen(post.id);
              }}
              className="min-h-10 text-sm"
            >
              <span aria-hidden>💬 </span>
              {formatNumber(post.commentCount)}
              <span className="ml-2 text-neutral-600">Открыть</span>
            </button>
          )}
        </>
      }
    />
  );
};
