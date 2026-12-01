import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { fail } from '../http/fail';

export const PUBLIC_ROUTE = Symbol('PUBLIC_ROUTE');

/** Opts a route out of the global authentication guard. */
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);

export type Session = { readonly userId: number; readonly familyId: string };
export type AuthedRequest = Request & { session?: Session };

export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { session } = context.switchToHttp().getRequest<AuthedRequest>();
  if (!session) throw fail('UNAUTHENTICATED', 'Authentication required');
  return session.userId;
});
