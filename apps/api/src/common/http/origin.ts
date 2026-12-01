/**
 * Browsers always name the origin of a write and of a socket. It must be the configured public
 * origin, or the very host the request was sent to (the app opened by IP or another name).
 * No origin at all means a client that is not a browser.
 */
export const originAllowed = (
  origin: string | undefined,
  host: string | undefined,
  publicOrigin: string,
): boolean => {
  if (origin === undefined || origin === new URL(publicOrigin).origin) return true;
  if (!URL.canParse(origin)) return false;
  return new URL(origin).host === host;
};
