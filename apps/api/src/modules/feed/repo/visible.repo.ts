import { inFeedSql, rows, type Queryable } from '@app/db';

export const visibleFeedIds = async (
  db: Queryable,
  viewer: number,
  ids: readonly string[],
): Promise<string[]> =>
  (
    await rows<{ id: string }>(
      db,
      `SELECT p.id FROM posts p
       WHERE p.id = ANY($2::bigint[]) AND p.deleted_at IS NULL
         AND ${inFeedSql('$1::int', 'p.author_id')}`,
      [viewer, ids],
    )
  ).map((row) => row.id);
