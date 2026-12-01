export type Gate = {
  readonly run: <T>(weight: number, task: () => Promise<T>) => Promise<T>;
};

type Waiting = { readonly weight: number; readonly start: () => void };

/**
 * A weighted semaphore. Waiters are served in order, so a heavy photo is not starved by a
 * stream of light ones; a weight above the capacity is clamped and simply runs alone.
 */
export const createGate = (capacity: number): Gate => {
  let used = 0;
  const queue: Waiting[] = [];

  const drain = () => {
    for (let next = queue[0]; next && used + next.weight <= capacity; next = queue[0]) {
      queue.shift();
      used += next.weight;
      next.start();
    }
  };

  const run = async <T>(weight: number, task: () => Promise<T>): Promise<T> => {
    const w = Math.min(Math.max(weight, 1), capacity);
    await new Promise<void>((start) => {
      queue.push({ weight: w, start });
      drain();
    });
    try {
      return await task();
    } finally {
      used -= w;
      drain();
    }
  };

  return { run };
};
