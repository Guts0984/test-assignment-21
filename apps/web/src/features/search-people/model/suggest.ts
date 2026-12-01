export type Suggester = {
  readonly type: (query: string) => void;
  readonly stop: () => void;
};

type Options<T> = {
  readonly search: (query: string) => Promise<T>;
  readonly delayMs: number;
  /** `undefined`: nothing to show (empty query or a failed search). */
  readonly show: (query: string, result: T | undefined) => void;
};

/**
 * Searches once typing pauses, and shows only the answer to what is in the box now: a slow
 * answer to an older query is dropped.
 */
export const createSuggester = <T>({ search, delayMs, show }: Options<T>): Suggester => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;
  const stop = () => {
    clearTimeout(timer);
    latest += 1;
  };
  return {
    type: (raw) => {
      stop();
      const query = raw.trim();
      const turn = latest;
      const answer = (result: T | undefined) => {
        if (turn === latest) show(query, result);
      };
      if (!query) {
        answer(undefined);
        return;
      }
      timer = setTimeout(() => {
        search(query).then(answer, () => {
          answer(undefined);
        });
      }, delayMs);
    },
    stop,
  };
};
