'use client';

import { PostCard } from '@/entities/post';
import { LikeButton } from '@/features/like-post';
import type { PostCard as Post, PostPage } from '@/shared/api';
import { formatNumber } from '@/shared/lib';
import { Feed } from '@/widgets/feed';
import { openPost } from '../model/open-post';
import { PostOverlay } from './post-overlay';
import { usePath } from '@/shared/navigation';

const renderPost = (post: Post, index: number) => (
  <PostCard
    post={post}
    eager={index === 0}
    actions={
      <>
        <LikeButton post={post} />
        <button
          type="button"
          data-testid="open-post"
          onClick={() => {
            openPost(post.id);
          }}
          className="min-h-10 text-sm"
        >
          <span aria-hidden>💬 </span>
          {formatNumber(post.commentCount)}
          <span className="ml-2 text-neutral-600">Открыть</span>
        </button>
      </>
    }
  />
);

export const FeedPage = ({ initial }: { readonly initial: PostPage | undefined }) => {
  const open = /^\/p\/(\d+)$/.exec(usePath())?.[1];
  return (
    <>
      <h1 className="sr-only">Лента</h1>
      <Feed initial={initial} render={renderPost} />
      {open && <PostOverlay id={open} />}
    </>
  );
};
