import { pgErrorCode } from '@app/db';
import {
  ERROR_STATUS,
  errorBody,
  errorBodySchema,
  type ErrorBody,
  type ErrorCode,
} from '@app/shared';
import { HttpException } from '@nestjs/common';

const BY_STATUS: Readonly<Record<number, readonly [ErrorCode, string]>> = {
  400: ['MALFORMED_REQUEST', 'Malformed request'],
  401: ['UNAUTHENTICATED', 'Authentication required'],
  403: ['FORBIDDEN', 'Forbidden'],
  404: ['NOT_FOUND', 'Not found'],
  405: ['NOT_FOUND', 'Not found'],
  413: ['PAYLOAD_TOO_LARGE', 'Request body is too large'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Unsupported content type'],
  429: ['RATE_LIMITED', 'Too many requests'],
};

export type Failure = {
  readonly status: number;
  readonly body: ErrorBody;
  /** Set when the cause is not the client's fault and should be logged. */
  readonly unexpected?: unknown;
};

const coded = (code: ErrorCode, message: string): Failure => ({
  status: ERROR_STATUS[code],
  body: errorBody(code, message),
});

const statusOf = (error: unknown): number | undefined => {
  if (error instanceof HttpException) return error.getStatus();
  return typeof error === 'object' && error !== null && 'status' in error
    ? Number(error.status)
    : undefined;
};

/** Maps anything thrown to the shared error schema. Never a 500, a stack or SQL. */
export const toFailure = (error: unknown): Failure => {
  if (error instanceof HttpException) {
    const own = errorBodySchema.safeParse(error.getResponse());
    if (own.success) return { status: error.getStatus(), body: own.data };
  }
  const known = BY_STATUS[statusOf(error) ?? 0];
  if (known) return coded(...known);
  // SQLSTATE class 22: a value the database cannot represent.
  if (pgErrorCode(error)?.startsWith('22')) return coded('VALIDATION_FAILED', 'Invalid value');
  return {
    ...coded('SERVICE_UNAVAILABLE', 'The service cannot handle the request right now'),
    unexpected: error,
  };
};
