import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Env } from '../../config/env.schema';
import { ENV } from '../../infra/tokens';
import { ACCESS_COOKIE, textCookie } from '../../modules/auth/domain/cookies';
import { verifyAccessToken } from '../../modules/auth/domain/tokens';
import { fail } from '../http/fail';
import { PUBLIC_ROUTE, type AuthedRequest } from './context';

/** Global: a route is protected unless it says `@Public()`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(ENV) private readonly env: Env,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, targets)) return true;
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token = textCookie(request, ACCESS_COOKIE);
    const session = token ? verifyAccessToken(this.env.JWT_ACCESS_SECRET, token) : undefined;
    if (!session) throw fail('UNAUTHENTICATED', 'Authentication required');
    request.session = session;
    return true;
  }
}
