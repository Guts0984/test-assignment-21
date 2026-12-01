import { rows, withTx, type Db, type Queryable } from '@app/db';

const insert = (
  db: Queryable,
  token: { readonly userId: number; readonly familyId: string; readonly hash: Buffer },
  ttlDays: number,
) =>
  db.query(
    `INSERT INTO refresh_tokens (family_id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, clock_timestamp() + make_interval(days => $4))`,
    [token.familyId, token.userId, token.hash, ttlDays],
  );

export const startFamily = (db: Db, userId: number, familyId: string, hash: Buffer, ttl: number) =>
  insert(db.pool, { userId, familyId, hash }, ttl);

export const revokeFamily = async (db: Db, familyId: string): Promise<void> => {
  await db.prisma.refresh_tokens.updateMany({
    where: { family_id: familyId, revoked_at: null },
    data: { revoked_at: new Date() },
  });
};

export const familyOf = (db: Db, hash: Buffer) =>
  db.prisma.refresh_tokens.findUnique({
    where: { token_hash: Uint8Array.from(hash) },
    select: { family_id: true },
  });

type Row = {
  id: string;
  family_id: string;
  user_id: number;
  used: boolean;
  dead: boolean;
};

/**
 * Swaps a refresh token for its successor. Presenting a token that was already swapped means
 * somebody else holds a copy, so the whole family dies.
 */
export const rotate = (db: Db, oldHash: Buffer, newHash: Buffer, ttlDays: number) =>
  withTx(db.pool, async (tx) => {
    const [token] = await rows<Row>(
      tx,
      `SELECT id, family_id, user_id, used_at IS NOT NULL AS used,
              (revoked_at IS NOT NULL OR expires_at <= clock_timestamp()) AS dead
       FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
      [oldHash],
    );
    if (!token || token.dead) return undefined;
    if (token.used) {
      await tx.query(
        `UPDATE refresh_tokens SET revoked_at = clock_timestamp()
         WHERE family_id = $1 AND revoked_at IS NULL`,
        [token.family_id],
      );
      return undefined;
    }
    await tx.query('UPDATE refresh_tokens SET used_at = clock_timestamp() WHERE id = $1', [
      token.id,
    ]);
    const session = { userId: token.user_id, familyId: token.family_id };
    await insert(tx, { ...session, hash: newHash }, ttlDays);
    return session;
  });
