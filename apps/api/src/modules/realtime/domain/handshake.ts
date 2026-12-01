/** One cookie out of a raw header; sockets bypass the HTTP cookie middleware. */
export const readCookie = (header: string | undefined, name: string): string | undefined =>
  header
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** Browsers always name the origin of a socket; only the app's own may connect. */
export const originAllowed = (origin: string | undefined, allowed: string): boolean =>
  origin === undefined || origin === new URL(allowed).origin;
