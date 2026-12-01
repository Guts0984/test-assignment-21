import Link from 'next/link';
import { Avatar } from '@/entities/user/@x/notification';
import type { Notification } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { notificationText } from '../lib/format';

const target = (item: Notification): string => {
  if (item.post) return `/p/${item.post.id}`;
  if (item.type === 'follow_request') return '/settings';
  return `/u/${item.actors[0]?.username ?? ''}`;
};

export const NotificationItem = ({ item }: { readonly item: Notification }) => (
  <Link
    href={target(item)}
    data-testid="notification"
    data-unread={item.unread}
    className={`flex items-start gap-3 border-b border-neutral-200 py-3 ${item.unread ? 'bg-blue-50' : ''}`}
  >
    {item.actors[0] && <Avatar user={item.actors[0]} />}
    <span className="min-w-0 flex-1">
      <span className="block">{notificationText(item)}</span>
      {item.post?.text && (
        <span className="block truncate text-sm text-neutral-600">{item.post.text}</span>
      )}
      <span className="block text-xs text-neutral-600">{formatDate(item.lastEventAt)}</span>
    </span>
  </Link>
);
