import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar } from '@/entities/user/@x/post';
import type { PostCard as Post } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { Photos } from './photos';

type Props = {
  readonly post: Post;
  readonly eager?: boolean;
  /** Buttons under the post: they belong to features. */
  readonly actions: ReactNode;
  readonly menu?: ReactNode;
};

export const PostCard = ({ post, eager = false, actions, menu }: Props) => (
  <article data-testid="post-card" data-post-id={post.id} className="flex flex-col gap-2 py-4">
    <header className="flex items-center gap-3">
      <Link
        href={`/u/${post.author.username}`}
        prefetch={false}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <Avatar user={post.author} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{post.author.name}</span>
          <time className="block text-xs text-neutral-600" dateTime={post.publishedAt}>
            {formatDate(post.publishedAt)}
          </time>
        </span>
      </Link>
      {menu}
    </header>
    {post.text && <p className="break-words whitespace-pre-wrap">{post.text}</p>}
    <Photos photos={post.photos} eager={eager} />
    <footer className="flex items-center gap-4">{actions}</footer>
  </article>
);
