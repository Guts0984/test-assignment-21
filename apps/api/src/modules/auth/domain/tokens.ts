import { createHmac, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import type { Session } from '../../../common/auth/context';

const ALGORITHM = 'HS256';
const key = (secret: string) => new TextEncoder().encode(secret);

export const signAccessToken = (
  secret: string,
  ttlSec: number,
  session: Session,
): Promise<string> =>
  new SignJWT({ sid: session.familyId })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(String(session.userId))
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSec)
    .sign(key(secret));

export const verifyAccessToken = async (
  secret: string,
  token: string,
): Promise<Session | undefined> => {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: [ALGORITHM],
      requiredClaims: ['sub', 'sid', 'exp'],
    });
    const userId = Number(payload.sub);
    const { sid } = payload;
    return Number.isSafeInteger(userId) && typeof sid === 'string'
      ? { userId, familyId: sid }
      : undefined;
  } catch {
    // Any defect (signature, algorithm, expiry, shape) means the same thing: not signed in.
    return undefined;
  }
};

export const newRefreshToken = (): string => randomBytes(32).toString('base64url');

/** Only this hash is stored, so a database leak gives no usable token. */
export const hashRefreshToken = (pepper: string, token: string): Buffer =>
  createHmac('sha256', pepper).update(token).digest();
