type Pending<Op, Result> = {
  readonly op: Op;
  readonly resolve: (result: Result) => void;
  readonly reject: (error: unknown) => void;
};

export type BatcherOptions<Op, Result> = {
  /** Does the whole batch at once; answers in the order of the operations. */
  readonly run: (batch: readonly Op[]) => Promise<readonly Result[]>;
  /** Two operations with the same key never share a batch, so they apply in order. */
  readonly keyOf: (op: Op) => string;
  readonly max: number;
  /** How long a first operation waits for company. */
  readonly windowMs?: number;
};

/** Splits the queue into the next batch and what has to wait for the one after. */
export const nextBatch = <T>(
  queue: readonly T[],
  keyOf: (item: T) => string,
  max: number,
): { readonly batch: T[]; readonly rest: T[] } => {
  const batch: T[] = [];
  const rest: T[] = [];
  const taken = new Set<string>();
  for (const item of queue) {
    const key = keyOf(item);
    // Once a key has to wait, its later operations wait behind it.
    if (batch.length < max && !taken.has(key)) batch.push(item);
    else rest.push(item);
    taken.add(key);
  }
  return { batch, rest };
};

/**
 * Group commit. Operations arriving within the window, or while a batch is being written,
 * leave together: one statement and one commit for all of them.
 */
export const createBatcher = <Op, Result>({
  run,
  keyOf,
  max,
  windowMs = 0,
}: BatcherOptions<Op, Result>) => {
  let queue: Pending<Op, Result>[] = [];
  let busy = false;
  let timer: NodeJS.Timeout | undefined;
  const schedule = (): void => {
    if (busy || timer !== undefined || queue.length === 0) return;
    timer = setTimeout(() => {
      timer = undefined;
      void flush();
    }, windowMs);
  };
  const flush = async (): Promise<void> => {
    busy = true;
    const { batch, rest } = nextBatch(queue, (pending) => keyOf(pending.op), max);
    queue = rest;
    try {
      const results = await run(batch.map((pending) => pending.op));
      batch.forEach((pending, i) => {
        pending.resolve(results[i] as Result);
      });
    } catch (error) {
      batch.forEach((pending) => {
        pending.reject(error);
      });
    } finally {
      busy = false;
      schedule();
    }
  };
  return (op: Op): Promise<Result> =>
    new Promise((resolve, reject) => {
      queue.push({ op, resolve, reject });
      schedule();
    });
};
