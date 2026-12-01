import { ERROR_STATUS, errorBody, type ErrorCode, type FieldError } from '@app/shared';
import { HttpException } from '@nestjs/common';

/** The one way a request fails on purpose: a coded error in the shared format. */
export const fail = (code: ErrorCode, message: string, fields?: readonly FieldError[]) =>
  new HttpException(errorBody(code, message, fields), ERROR_STATUS[code]);

export const notFound = () => fail('NOT_FOUND', 'Not found');
