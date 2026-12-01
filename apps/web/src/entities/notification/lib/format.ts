import type { Notification } from '@/shared/api';
import { formatNumber, plural } from '@/shared/lib';

/** [one person, several people] */
const VERBS: Readonly<Record<Notification['type'], readonly [string, string]>> = {
  like: ['оценил(а) ваш пост', 'оценили ваш пост'],
  comment: ['прокомментировал(а) ваш пост', 'прокомментировали ваш пост'],
  follow: ['подписался(-ась) на вас', 'подписались на вас'],
  follow_request: ['хочет подписаться на вас', 'хотят подписаться на вас'],
};

/** «Аня и ещё 1 240 человек оценили ваш пост». */
export const notificationText = ({
  type,
  actors,
  actorCount,
}: Pick<Notification, 'type' | 'actors' | 'actorCount'>): string => {
  const name = actors[0]?.name.split(' ')[0] ?? 'Кто-то';
  const [single, several] = VERBS[type];
  if (actorCount <= 1) return `${name} ${single}`;
  const others = actorCount - 1;
  const people = plural(others, ['человек', 'человека', 'человек']);
  return `${name} и ещё ${formatNumber(others)} ${people} ${several}`;
};
