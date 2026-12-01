/**
 * Runs jobs in this process, a bounded number at a time. Used while Redis cannot deliver them.
 */
export const createDirectRunner = (run: (id: string) => Promise<void>, concurrency: number) => {
  const waiting = new Set<string>();
  const running = new Set<Promise<void>>();
  const pump = () => {
    for (const id of waiting) {
      if (running.size >= concurrency) return;
      waiting.delete(id);
      const task = run(id)
        .catch(() => {
          // The row stays open; the reconciler offers it again.
        })
        .finally(() => {
          running.delete(task);
          pump();
        });
      running.add(task);
    }
  };
  return {
    submit: (ids: readonly string[]) => {
      for (const id of ids) waiting.add(id);
      pump();
    },
    /** How many more jobs it can usefully take now. */
    room: () => Math.max(0, concurrency * 4 - waiting.size - running.size),
    drain: async () => {
      waiting.clear();
      await Promise.all(running);
    },
  } as const;
};
