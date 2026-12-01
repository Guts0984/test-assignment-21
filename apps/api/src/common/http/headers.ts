import type { RequestHandler } from 'express';
import helmet from 'helmet';

/** Pages, such as the Swagger UI, get the full set of browser protections. */
const pages = (secure: boolean) =>
  helmet({
    strictTransportSecurity: secure,
    contentSecurityPolicy: {
      directives: { upgradeInsecureRequests: secure ? [] : null },
    },
  });

/**
 * API answers are data, never rendered: they need only to be taken as the type they say and to
 * stay inside the app. The page headers added a kilobyte to every like.
 */
export const securityHeaders = (secure: boolean): RequestHandler => {
  const forPages = pages(secure);
  return (request, response, next) => {
    if (!request.path.startsWith('/api/')) {
      forPages(request, response, next);
      return;
    }
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (secure) response.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  };
};
