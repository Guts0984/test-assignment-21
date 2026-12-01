/**
 * The SQL form of the rules in @app/shared `visibility`. Arguments are SQL expressions written
 * in code (a column or a placeholder such as `$1::int`), never user input.
 */
export const notBlockedSql = (viewer: string, other: string): string =>
  `(NOT EXISTS (SELECT 1 FROM blocks vb WHERE vb.blocker_id = ${viewer} AND vb.blocked_id = ${other})
    AND NOT EXISTS (SELECT 1 FROM blocks vb WHERE vb.blocker_id = ${other} AND vb.blocked_id = ${viewer}))`;

export const followsSql = (viewer: string, author: string): string =>
  `EXISTS (SELECT 1 FROM follows vf WHERE vf.follower_id = ${viewer} AND vf.followee_id = ${author})`;

export const canSeeProfileSql = (viewer: string, other: string): string =>
  `(${other} = ${viewer} OR ${notBlockedSql(viewer, other)})`;

export const canSeePostsSql = (viewer: string, author: string, authorIsPrivate: string): string =>
  `(${author} = ${viewer} OR (${notBlockedSql(viewer, author)}
    AND (NOT ${authorIsPrivate} OR ${followsSql(viewer, author)})))`;

/** Whose posts belong in the viewer's feed: their own and those of people they follow. */
export const inFeedSql = (viewer: string, author: string): string =>
  `(${author} = ${viewer}
    OR (${followsSql(viewer, author)} AND ${notBlockedSql(viewer, author)}))`;
