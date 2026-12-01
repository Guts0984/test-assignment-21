export type Loop = { readonly stop: () => Promise<void> };

/** Runs `work`, waits `ms`, repeats. Runs never overlap, and a failure does not end the loop. */
export const every = (
  ms: number,
  work: () => Promise<unknown>,
  onError: (error: unknown) => void,
): Loop => {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  let current: Promise<unknown> = Promise.resolve();
  const tick = () => {
    current = work()
      .catch(onError)
      .finally(() => {
        if (!stopped) timer = setTimeout(tick, ms);
      });
  };
  timer = setTimeout(tick, ms);
  return {
    stop: async () => {
      stopped = true;
      clearTimeout(timer);
      await current;
    },
  };
};
