import type { PostCard } from '@/shared/api';

export const likeMutationKey = (postId: string) => ['like', postId] as const;

/** The card as it will look; setting the state it already has changes nothing. */
export const withLike = (post: PostCard, liked: boolean): PostCard =>
  post.likedByMe === liked
    ? post
    : { ...post, likedByMe: liked, likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)) };
