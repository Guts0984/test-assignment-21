import type { CookieOptions, Request, Response } from 'express';
import type { Env } from '../../../config/env.schema';

export const ACCESS_COOKIE = 'at';
export const REFRESH_COOKIE = 'rt';
/** The refresh token travels only to the auth endpoints. */
const REFRESH_PATH = '/api/auth';

/** The cookie parser turns values starting with `j:` into objects; ours are only ever text. */
export const textCookie = (request: Request, name: string): string | undefined => {
  const value = (request.cookies as Readonly<Record<string, unknown>>)[name];
  return typeof value === 'string' ? value : undefined;
};

const base = (env: Env): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: env.COOKIE_SECURE,
});

export const setSessionCookies = (
  response: Response,
  env: Env,
  tokens: { readonly access: string; readonly refresh: string },
): void => {
  response.cookie(ACCESS_COOKIE, tokens.access, {
    ...base(env),
    path: '/',
    maxAge: env.ACCESS_TTL_SEC * 1000,
  });
  response.cookie(REFRESH_COOKIE, tokens.refresh, {
    ...base(env),
    path: REFRESH_PATH,
    maxAge: env.REFRESH_TTL_DAYS * 86_400_000,
  });
};

export const clearSessionCookies = (response: Response, env: Env): void => {
  response.clearCookie(ACCESS_COOKIE, { ...base(env), path: '/' });
  response.clearCookie(REFRESH_COOKIE, { ...base(env), path: REFRESH_PATH });
};
