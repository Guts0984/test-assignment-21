import { cookies } from 'next/headers';
import { serverEnv } from '../config';
import type { components } from './schema';

export type ServerPostPage = components['schemas']['PostPageDto_Output'];

/**
 * The first feed page, fetched while rendering so that the first paint already has posts.
 * `undefined` (signed out, expired, API away) leaves the browser to load it.
 */
export const firstFeedPage = async (): Promise<ServerPostPage | undefined> => {
  const cookie = (await cookies()).toString();
  if (!cookie) return undefined;
  try {
    const response = await fetch(`${serverEnv().API_INTERNAL_URL}/api/feed`, {
      headers: { cookie },
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    return response.ok ? ((await response.json()) as ServerPostPage) : undefined;
  } catch {
    // Rendering must not fail because of the API; the browser tries again.
    return undefined;
  }
};
