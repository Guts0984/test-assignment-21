/** How the viewer relates to the author of the thing being read. */
export type Relation = {
  readonly isSelf: boolean;
  readonly authorIsPrivate: boolean;
  readonly viewerFollowsAuthor: boolean;
  /** A block in either direction. */
  readonly blocked: boolean;
};

/** Profile header, search result, name next to a comment or notification. */
export const canSeeProfile = (r: Relation): boolean => r.isSelf || !r.blocked;

/** Posts and everything hanging off them: photos, comments, likes, notifications, socket hints. */
export const canSeePosts = (r: Relation): boolean =>
  r.isSelf || (!r.blocked && (!r.authorIsPrivate || r.viewerFollowsAuthor));
