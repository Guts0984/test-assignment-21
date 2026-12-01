import {
  Inject,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { Env } from '../../config/env.schema';
import type { RedisHandle } from '../../infra/redis';
import { ENV, REDIS } from '../../infra/tokens';
import type { AuthedRequest } from '../auth/context';
import { fail } from '../http/fail';
import { createLimiter } from './limiter';
import { LIMITS, type LimitName } from './limits';

const RATE_LIMITS = Symbol('RATE_LIMITS');

export const RateLimit = (...names: readonly LimitName[]) => SetMetadata(RATE_LIMITS, names);

/** Runs after the authentication guard, so per-user keys are known. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hit;

  constructor(
    private readonly reflector: Reflector,
    @Inject(ENV) private readonly env: Env,
    @Inject(REDIS) redis: RedisHandle,
  ) {
    this.hit = createLimiter(redis);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const names =
      this.reflector.get<readonly LimitName[] | undefined>(RATE_LIMITS, context.getHandler()) ?? [];
    const http = context.switchToHttp();
    for (const name of names) {
      const limit = LIMITS[name];
      const key = limit.key(http.getRequest<AuthedRequest>());
      if (key === undefined) continue;
      const result = await this.hit(`${name}:${key}`, limit.rule(this.env));
      if (!result.allowed) {
        http.getResponse<Response>().setHeader('Retry-After', result.retryAfterSec);
        throw fail('RATE_LIMITED', 'Too many requests, try again later');
      }
    }
    return true;
  }
}
