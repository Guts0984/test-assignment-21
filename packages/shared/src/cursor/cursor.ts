import { bigId } from '../schemas/post';

/**
 * Opaque keyset cursor: the id of the last item of a page. Post ids grow with publication
 * time and comment ids with creation order, so "older than the cursor" never shifts when new
 * items arrive.
 */
export const encodeCursor = (id: string): string => btoa(`v1:${id}`).replaceAll('=', '');

export const decodeCursor = (cursor: string): string | undefined => {
  if (!/^[A-Za-z0-9+/]{1,64}$/.test(cursor)) return undefined;
  let decoded: string;
  try {
    decoded = atob(cursor);
  } catch {
    // Not base64 at all.
    return undefined;
  }
  const id = /^v1:(\d+)$/.exec(decoded)?.[1];
  return id !== undefined && bigId.safeParse(id).success ? id : undefined;
};

export type CursorPage<T> = { readonly items: T[]; readonly nextCursor: string | null };

/** Turns `limit + 1` fetched rows into a page. */
export const toCursorPage = <T extends { readonly id: string }>(
  found: readonly T[],
  limit: number,
): CursorPage<T> => {
  const items = found.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: found.length > limit && last ? encodeCursor(last.id) : null };
};
