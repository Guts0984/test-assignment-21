import createClient from 'openapi-fetch';
import { refreshSession } from './refresh';
import type { paths } from './schema';

const NO_RETRY = ['/api/auth/login', '/api/auth/register', '/api/auth/refresh'];

/** Repeats a request once after renewing an expired session; sends to /login if that fails. */
export const authorizedFetch = async (request: Request): Promise<Response> => {
  const repeat = request.clone();
  const response = await fetch(request);
  const { pathname } = new URL(request.url);
  if (response.status !== 401 || NO_RETRY.includes(pathname)) return response;
  if (await refreshSession()) return fetch(repeat);
  if (!['/login', '/register'].includes(window.location.pathname)) {
    window.location.assign('/login');
  }
  return response;
};

export const api = createClient<paths>({
  // An absolute base, because `new Request` needs one; empty while rendering on the server.
  baseUrl: typeof window === 'undefined' ? '' : window.location.origin,
  fetch: authorizedFetch,
});
