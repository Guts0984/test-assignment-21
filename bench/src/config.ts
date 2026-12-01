/** The shape of the bench data set. See the README for why it looks like this. */
export const DATA = {
  /** The author everybody follows. */
  star: 1,
  users: 50_001,
  /** Ids 2.. : ordinary authors with 5 posts each. */
  authors: { first: 2, count: 16_000, postsEach: 5 },
  /** 20,000 posts and 50,000 likes: the export subject. */
  exporter: { id: 16_002, posts: 20_000, likes: 50_000 },
  /** 200 readers who follow exactly 2,000 accounts. */
  readers: { first: 16_003, count: 200, follows: 2_000 },
  /** 1,000 ordinary users with 200 to 2,000 follows. */
  cohort: { first: 16_203, count: 1_000 },
  /** Everybody from here on follows the star and two authors. */
  crowdFirst: 17_203,
  starPosts: 20,
} as const;

export const LIMITS = {
  seconds: 60,
  bytes: 1_000_000_000,
} as const;
