import Link from 'next/link';
import { Avatar } from '@/entities/user/@x/comment';
import type { Comment } from '@/shared/api';
import { formatDate } from '@/shared/lib';

export const CommentItem = ({ comment }: { readonly comment: Comment }) => (
  <li data-testid="comment" className="flex gap-3 py-2">
    <Avatar user={comment.author} size={32} />
    <div className="min-w-0 flex-1">
      <p className="text-sm">
        <Link href={`/u/${comment.author.username}`} className="font-semibold">
          {comment.author.name}
        </Link>{' '}
        <time className="text-xs text-neutral-600" dateTime={comment.createdAt}>
          {formatDate(comment.createdAt)}
        </time>
      </p>
      <p className="break-words whitespace-pre-wrap">{comment.text}</p>
    </div>
  </li>
);
