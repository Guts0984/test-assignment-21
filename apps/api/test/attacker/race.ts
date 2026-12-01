/** Starts `n` calls behind one barrier, so they really overlap. */
export const burst = async <T>(n: number, call: (index: number) => Promise<T>): Promise<T[]> => {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  const running = Array.from({ length: n }, async (_, index) => {
    await gate;
    return call(index);
  });
  open();
  return Promise.all(running);
};

/** Waits for an eventual condition, with a deadline instead of a fixed sleep. */
export const pollUntil = async <T>(
  probe: () => Promise<T | undefined | false>,
  timeoutMs: number,
  what = 'condition',
): Promise<T> => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = await probe();
    if (found !== undefined && found !== false) return found;
    if (Date.now() > deadline) throw new Error(`timed out after ${timeoutMs} ms: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
};
