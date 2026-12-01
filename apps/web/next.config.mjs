import path from 'node:path';

/** Only for running the web app without nginx; behind nginx these routes never reach Next. */
const devProxy = process.env.API_DEV_PROXY;

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
];

/** @type {import('next').NextConfig} */
export default {
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'),
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
  rewrites: async () =>
    devProxy
      ? [
          { source: '/api/:path*', destination: `${devProxy}/api/:path*` },
          { source: '/socket.io/:path*', destination: `${devProxy}/socket.io/:path*` },
        ]
      : [],
};
