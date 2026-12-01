import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { SignJWT } from 'jose';
import { z } from 'zod';
import type { Session } from '../../../common/auth/context';

const ALGORITHM = 'HS256';
/** Enough for every active session of one process; the oldest are dropped first. */
const REMEMBERED = 20_000;

type Verified = Session & { readonly expiresAtMs: number };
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

const headerSchema = z.strictObject({ alg: z.literal(ALGORITHM) });
const claimsSchema = z.looseObject({
  sub: z.string().regex(/^[1-9]\d{0,9}$/),
  sid: z.string(),
  exp: z.number(),
});

const decodeJson = (part: string): unknown => {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    // Not JSON: the schema then refuses it.
    return undefined;
  }
};

/**
 * Verifies exactly the tokens this server issues: one algorithm, no other header fields. Done
 * with the synchronous HMAC of node:crypto, because the asynchronous Web Crypto path was a
 * quarter of the API's CPU time under load.
 */
const check = (secret: string, token: string): Verified | undefined => {
  const [header, payload, signature, ...rest] = token.split('.');
  if (header === undefined || payload === undefined || signature === undefined) return undefined;
  if (rest.length > 0) return undefined;
  const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, Buffer.from(expected))) {
    return undefined;
  }
  if (!headerSchema.safeParse(decodeJson(header)).success) return undefined;
  const claims = claimsSchema.safeParse(decodeJson(payload));
  if (!claims.success || claims.data.exp * 1000 <= Date.now()) return undefined;
  return {
    userId: Number(claims.data.sub),
    familyId: claims.data.sid,
    expiresAtMs: claims.data.exp * 1000,
  };
};

const verified = new Map<string, Verified>();

/**
 * A client sends the same token with every request until it expires, so its signature is
 * checked once and the result remembered. Expiry is still checked on every use.
 */
export const verifyAccessToken = (secret: string, token: string): Verified | undefined => {
  const key = `${secret}\n${token}`;
  const known = verified.get(key);
  if (known) {
    if (known.expiresAtMs > Date.now()) return known;
    verified.delete(key);
    return undefined;
  }
  const session = check(secret, token);
  if (session) {
    const [oldest] = verified.keys();
    if (verified.size >= REMEMBERED && oldest !== undefined) verified.delete(oldest);
    verified.set(key, session);
  }
  return session;
};

export const newRefreshToken = (): string => randomBytes(32).toString('base64url');

/** Only this hash is stored, so a database leak gives no usable token. */
export const hashRefreshToken = (pepper: string, token: string): Buffer =>
  createHmac('sha256', pepper).update(token).digest();
