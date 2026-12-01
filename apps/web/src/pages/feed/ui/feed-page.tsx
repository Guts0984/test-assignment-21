'use client';

import type { PostCard as Post, PostPage } from '@/shared/api';
import { Feed } from '@/widgets/feed';
import { PostItem } from '@/widgets/post';
import { openPost } from '../model/open-post';
import { PostOverlay } from './post-overlay';
import { usePath } from '@/shared/navigation';

const renderPost = (post: Post, index: number) => (
  <PostItem post={post} eager={index === 0} onOpen={openPost} />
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
