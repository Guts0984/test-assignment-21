import type { Notification } from '@/shared/api';
import { countOf } from '@/shared/lib';

/** [one person, several people] */
const VERBS: Readonly<Record<Notification['type'], readonly [string, string]>> = {
  like: ['liked your post', 'liked your post'],
  comment: ['commented on your post', 'commented on your post'],
  follow: ['started following you', 'started following you'],
  follow_request: ['wants to follow you', 'want to follow you'],
};

/** "Anna and 1,240 other people liked your post". */
export const notificationText = ({
  type,
  actors,
  actorCount,
}: Pick<Notification, 'type' | 'actors' | 'actorCount'>): string => {
  const name = actors[0]?.name.split(' ')[0] ?? 'Someone';
  const [single, several] = VERBS[type];
  if (actorCount <= 1) return `${name} ${single}`;
  const others = countOf(actorCount - 1, ['other person', 'other people']);
  return `${name} and ${others} ${several}`;
};
