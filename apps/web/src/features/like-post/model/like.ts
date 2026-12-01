import type { PostCard } from '@/shared/api';

export const likeMutationKey = (postId: string) => ['like', postId] as const;

/** The card as it will look; setting the state it already has changes nothing. */
export const withLike = (post: PostCard, liked: boolean): PostCard =>
  post.likedByMe === liked
    ? post
    : { ...post, likedByMe: liked, likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)) };

/** When each post's heart was last changed by this tab. */
const touched = new Map<string, number>();

export const markLiked = (postId: string, at: number = performance.now()): void => {
  touched.set(postId, at);
};

/** An answer asked for before the latest tap describes the past and must not be applied. */
export const likedSince = (postId: string, since: number): boolean =>
  (touched.get(postId) ?? Number.NEGATIVE_INFINITY) >= since;
