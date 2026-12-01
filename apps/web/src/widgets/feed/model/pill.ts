import { formatNumber, plural } from '@/shared/lib';

/** «1 новый пост», «2 новых поста», «5 новых постов», «50+ новых постов». */
export const newPostsLabel = (count: number, more: boolean): string => {
  if (more) return `${formatNumber(count)}+ новых постов`;
  const adjective = plural(count, ['новый', 'новых', 'новых']);
  return `${formatNumber(count)} ${adjective} ${plural(count, ['пост', 'поста', 'постов'])}`;
};
