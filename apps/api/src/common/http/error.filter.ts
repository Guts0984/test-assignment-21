import { Catch, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { toFailure } from './to-error';

const logger = new Logger('errors');

export const sendFailure = (response: Response, error: unknown): void => {
  const failure = toFailure(error);
  if (failure.unexpected !== undefined) {
    const cause = failure.unexpected;
    logger.error(cause instanceof Error ? (cause.stack ?? cause.message) : JSON.stringify(cause));
  }
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.status(failure.status).json(failure.body);
};

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    sendFailure(host.switchToHttp().getResponse<Response>(), error);
  }
}
