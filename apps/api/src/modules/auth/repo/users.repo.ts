import { pgErrorCode, rows, withTx, type Db } from '@app/db';
import type { Me, RegisterInput } from '@app/shared';

const UNIQUE_VIOLATION = '23505';

export const usernameTaken = async (db: Db, username: string): Promise<boolean> =>
  (await db.prisma.users.count({ where: { username } })) > 0;

export const findCredentials = (db: Db, email: string) =>
  db.prisma.users.findUnique({ where: { email }, select: { id: true, password_hash: true } });

/** `duplicate`: the e-mail or the username already belongs to someone. */
export const insertUser = async (
  db: Db,
  input: RegisterInput,
  passwordHash: string,
): Promise<'created' | 'duplicate'> => {
  try {
    await withTx(db.pool, async (tx) => {
      const [user] = await rows<{ id: number }>(
        tx,
        `INSERT INTO users (email, password_hash, username, name)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [input.email, passwordHash, input.username, input.name],
      );
      await tx.query('INSERT INTO user_counters (user_id) VALUES ($1)', [user?.id]);
    });
    return 'created';
  } catch (error) {
    if (pgErrorCode(error) !== UNIQUE_VIOLATION) throw error;
    // A new account ends with a commit that waits for the disk. A refused one rolls back
    // without waiting, so it commits an empty transaction: on a slow disk the difference
    // would otherwise tell whether an e-mail is registered.
    await withTx(db.pool, (tx) => tx.query('SELECT pg_current_xact_id()'));
    return 'duplicate';
  }
};

export const findMe = async (db: Db, id: number): Promise<Me | undefined> => {
  const user = await db.prisma.users.findUnique({ where: { id } });
  return user
    ? {
        id: user.id,
        email: user.email,
        username: user.username,
        name: user.name,
        bio: user.bio,
        isPrivate: user.is_private,
        avatarPhotoId: user.avatar_photo_id,
      }
    : undefined;
};
