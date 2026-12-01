import { SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';

/** 50,000 logins would measure password hashing; the bench signs its own sessions. */
export const tokenFactory = (secret: string) => {
  const key = new TextEncoder().encode(secret);
  const cache = new Map<number, Promise<string>>();
  return (userId: number): Promise<string> => {
    let token = cache.get(userId);
    if (!token) {
      token = new SignJWT({ sid: randomUUID() })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(String(userId))
        .setExpirationTime('3h')
        .sign(key);
      cache.set(userId, token);
    }
    return token;
  };
};
