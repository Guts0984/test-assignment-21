export type Sample = {
  readonly ms: number;
  /** Milliseconds since the run began, when the request was due. */
  readonly at: number;
  readonly ok: boolean;
};

export const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * `users` people, each sending one request, waiting about `thinkMs`, sending the next. Starts
 * are spread out so they do not move in step.
 */
export const closedLoop = async (options: {
  readonly users: number;
  readonly durationMs: number;
  readonly thinkMs: number;
  readonly run: (user: number, turn: number) => Promise<boolean>;
}): Promise<Sample[]> => {
  const samples: Sample[] = [];
  const began = performance.now();
  const user = async (id: number) => {
    await pause(Math.random() * options.thinkMs);
    for (let turn = 0; performance.now() - began < options.durationMs; turn += 1) {
      const from = performance.now();
      const ok = await options.run(id, turn);
      samples.push({ ms: performance.now() - from, at: from - began, ok });
      // Think time varies by half either way.
      await pause(options.thinkMs * (0.5 + Math.random()));
    }
  };
  await Promise.all(Array.from({ length: options.users }, (_, id) => user(id)));
  return samples;
};

/**
 * Requests arrive at a fixed rate whether or not earlier ones have answered, and latency runs
 * from the moment each was due, so a stalled server cannot hide its own delay.
 */
export const openLoop = async (options: {
  readonly rate: number;
  readonly durationMs: number;
  readonly fire: (index: number) => Promise<boolean>;
}): Promise<Sample[]> => {
  const samples: Sample[] = [];
  const running: Promise<void>[] = [];
  const total = Math.floor((options.rate * options.durationMs) / 1000);
  const began = performance.now();
  let next = 0;
  while (next < total) {
    const elapsed = performance.now() - began;
    for (; next < total && (next * 1000) / options.rate <= elapsed; next += 1) {
      const due = began + (next * 1000) / options.rate;
      running.push(
        options.fire(next).then((ok) => {
          samples.push({ ms: performance.now() - due, at: due - began, ok });
        }),
      );
    }
    await pause(1);
  }
  await Promise.all(running);
  return samples;
};
