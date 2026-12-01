import { countOf, formatNumber } from '@/shared/lib';

/** "1 new post", "5 new posts", "50+ new posts". */
export const newPostsLabel = (count: number, more: boolean): string =>
  more ? `${formatNumber(count)}+ new posts` : countOf(count, ['new post', 'new posts']);
