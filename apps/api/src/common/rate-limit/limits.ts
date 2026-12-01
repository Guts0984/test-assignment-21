import { email as emailSchema } from '@app/shared';
import { createHash } from 'node:crypto';
import type { Env } from '../../config/env.schema';
import type { AuthedRequest } from '../auth/context';
import { ipKey } from './keys';
import type { Rule } from './limiter';

type Limit = {
  readonly rule: (env: Env) => Rule;
  /** `undefined`: this limit does not apply to the request. */
  readonly key: (request: AuthedRequest) => string | undefined;
};

const byIp = (request: AuthedRequest) => ipKey(request.ip ?? 'unknown');

const byUser = (request: AuthedRequest) => request.session?.userId.toString();

const byIpAndEmail = (request: AuthedRequest) => {
  const email = emailSchema.safeParse((request.body as { email?: unknown } | undefined)?.email);
  if (!email.success) return undefined;
  const digest = createHash('sha256').update(email.data).digest('base64url');
  return `${byIp(request)}|${digest}`;
};

const rule = (max: number, windowSec: number): Rule => ({ max, windowSec });

/** No key is ever an e-mail alone: that would let anyone lock a stranger out. */
export const LIMITS = {
  loginIp: {
    rule: (env) => rule(env.RL_LOGIN_IP_MAX, env.RL_LOGIN_IP_WINDOW_SEC),
    key: byIp,
  },
  loginIpEmail: {
    rule: (env) => rule(env.RL_LOGIN_IP_EMAIL_MAX, env.RL_LOGIN_IP_EMAIL_WINDOW_SEC),
    key: byIpAndEmail,
  },
  registerIp: {
    rule: (env) => rule(env.RL_REGISTER_IP_MAX, env.RL_REGISTER_IP_WINDOW_SEC),
    key: byIp,
  },
  follows: {
    rule: (env) => rule(env.RL_FOLLOWS_MAX, env.RL_FOLLOWS_WINDOW_SEC),
    key: byUser,
  },
  posts: {
    rule: (env) => rule(env.RL_POSTS_MAX, env.RL_POSTS_WINDOW_SEC),
    key: byUser,
  },
  likes: {
    rule: (env) => rule(env.RL_LIKES_MAX, env.RL_LIKES_WINDOW_SEC),
    key: byUser,
  },
  comments: {
    rule: (env) => rule(env.RL_COMMENTS_MAX, env.RL_COMMENTS_WINDOW_SEC),
    key: byUser,
  },
  search: {
    rule: (env) => rule(env.RL_SEARCH_MAX, env.RL_SEARCH_WINDOW_SEC),
    key: byUser,
  },
  uploads: {
    rule: (env) => rule(env.RL_UPLOADS_MAX, env.RL_UPLOADS_WINDOW_SEC),
    key: byUser,
  },
  exports: {
    rule: (env) => rule(env.RL_EXPORTS_MAX, env.RL_EXPORTS_WINDOW_SEC),
    key: byUser,
  },
} as const satisfies Record<string, Limit>;

export type LimitName = keyof typeof LIMITS;
