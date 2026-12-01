import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import { sendFailure } from './error.filter';
import { fail } from './fail';
import { originAllowed } from './origin';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const JSON_LIMIT = '64kb';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const parseJson = express.json({
  limit: JSON_LIMIT,
  reviver: (key: string, value: unknown) => {
    if (FORBIDDEN_KEYS.has(key)) throw new SyntaxError('Forbidden key');
    return value;
  },
});

const hasBody = (headers: Readonly<Record<string, unknown>>): boolean =>
  headers['transfer-encoding'] !== undefined || Number(headers['content-length'] ?? 0) > 0;

/** JSON bodies only, except on the routes listed in `rawPaths`, which read the stream. */
export const jsonBody =
  (rawPaths: readonly string[]): RequestHandler =>
  (request, response, next) => {
    if (rawPaths.includes(request.path) || !hasBody(request.headers)) {
      next();
      return;
    }
    if (!request.is('application/json')) {
      sendFailure(response, fail('UNSUPPORTED_MEDIA_TYPE', 'Send application/json'));
      return;
    }
    parseJson(request, response, (error?: unknown) => {
      if (error) sendFailure(response, error);
      else next();
    });
  };

/** CSRF defence beside SameSite=Lax: a browser always names the origin of a cross-site write. */
export const originCheck =
  (publicOrigin: string): RequestHandler =>
  (request, response, next) => {
    const { origin, host } = request.headers;
    const crossSite = request.headers['sec-fetch-site'] === 'cross-site';
    if (
      !SAFE_METHODS.has(request.method) &&
      (crossSite || !originAllowed(origin, host, publicOrigin))
    ) {
      sendFailure(response, fail('FORBIDDEN', 'Origin not allowed'));
      return;
    }
    next();
  };

export const noStore: RequestHandler = (_request, response, next) => {
  response.setHeader('Cache-Control', 'no-store');
  next();
};

/** Errors raised by Express itself, such as an undecodable URL. */
export const lastResort: ErrorRequestHandler = (error, _request, response, _next) => {
  sendFailure(response, error);
};
