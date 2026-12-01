import { SignJWT, UnsecuredJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { signAccessToken, verifyAccessToken } from './tokens';

const secret = 's'.repeat(32);
const session = { userId: 7, familyId: 'f' };
const key = new TextEncoder().encode(secret);
const later = () => Math.floor(Date.now() / 1000) + 60;

describe('access token', () => {
  it('round-trips', async () => {
    const token = await signAccessToken(secret, 60, session);
    expect(await verifyAccessToken(secret, token)).toMatchObject(session);
  });

  it.each([
    ['expired', () => signAccessToken(secret, -1, session)],
    ['signed with another key', () => signAccessToken('x'.repeat(32), 60, session)],
    ['alg none', () => Promise.resolve(new UnsecuredJWT({ sid: 'f' }).setSubject('7').encode())],
    [
      'another algorithm',
      () =>
        new SignJWT({ sid: 'f' })
          .setProtectedHeader({ alg: 'HS512' })
          .setSubject('7')
          .setExpirationTime(later())
          .sign(new TextEncoder().encode(secret.repeat(2))),
    ],
    [
      'without expiry',
      () =>
        new SignJWT({ sid: 'f' }).setProtectedHeader({ alg: 'HS256' }).setSubject('7').sign(key),
    ],
    [
      'with a non-numeric subject',
      () =>
        new SignJWT({ sid: 'f' })
          .setProtectedHeader({ alg: 'HS256' })
          .setSubject('admin')
          .setExpirationTime(later())
          .sign(key),
    ],
    ['garbage', () => Promise.resolve('a.b.c')],
  ])('is refused when %s', async (_, make) => {
    expect(await verifyAccessToken(secret, await make())).toBeUndefined();
  });

  it('is refused when the payload is edited', async () => {
    const [head, , signature] = (await signAccessToken(secret, 60, session)).split('.');
    const forged = Buffer.from(JSON.stringify({ sub: '1', sid: 'f', exp: later() })).toString(
      'base64url',
    );
    expect(await verifyAccessToken(secret, `${head}.${forged}.${signature}`)).toBeUndefined();
  });
});
