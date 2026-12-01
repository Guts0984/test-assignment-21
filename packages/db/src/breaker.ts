export type BreakerOptions = {
  readonly openMs: number;
  /** Consecutive plain failures (not timeouts) that open it. */
  readonly failureLimit: number;
  readonly now?: () => number;
};

/** Which round of the breaker a command started in; answers from an older round are ignored. */
export type Ticket = number;

/**
 * Closed: everything passes. Open: nothing passes for `openMs`. Then one trial command passes
 * and its answer closes or re-opens it. Pure state so a test can drive it with a fake clock.
 * A timeout opens it at once: a hung server costs one slow request per period, not one each.
 */
export const createBreaker = (options: BreakerOptions) => {
  const now = options.now ?? Date.now;
  let round = 0;
  let state: 'closed' | 'open' | 'trial' = 'closed';
  let until = 0;
  let failures = 0;

  const open = () => {
    round += 1;
    state = 'open';
    until = now() + options.openMs;
    failures = 0;
  };

  return {
    /** A ticket to report the outcome with, or `undefined` when the command must not be sent. */
    enter: (): Ticket | undefined => {
      if (state === 'closed') return round;
      // A trial that never reports back must not wedge the breaker: give it a period, then retry.
      if (now() < until) return undefined;
      round += 1;
      state = 'trial';
      until = now() + options.openMs;
      return round;
    },
    succeed: (ticket: Ticket) => {
      if (ticket !== round) return;
      failures = 0;
      state = 'closed';
    },
    fail: (ticket: Ticket, timedOut: boolean) => {
      if (ticket !== round) return;
      failures += 1;
      if (timedOut || state === 'trial' || failures >= options.failureLimit) open();
    },
    isOpen: () => state !== 'closed',
  } as const;
};

export type Breaker = ReturnType<typeof createBreaker>;
