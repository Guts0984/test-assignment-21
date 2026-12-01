import type { RedisHandle } from '@app/db';

export type Hit = { readonly allowed: boolean; readonly retryAfterSec: number };
export type Rule = { readonly max: number; readonly windowSec: number };

const toHit = (count: number, ttlMs: number, rule: Rule): Hit => ({
  allowed: count <= rule.max,
  retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)),
});

const MAX_LOCAL_KEYS = 20_000;

/** Fixed window in process memory: the fallback while Redis is away. */
export const createLocalLimiter = (now: () => number = Date.now) => {
  const windows = new Map<string, { count: number; readonly resetAt: number }>();
  const makeRoom = (at: number) => {
    for (const [key, window] of windows) if (window.resetAt <= at) windows.delete(key);
    // A Map iterates in insertion order, so this drops the oldest windows first. A tenth is
    // freed at once, so that this walk over every key happens rarely, not for each new one.
    for (const key of windows.keys()) {
      if (windows.size <= MAX_LOCAL_KEYS * 0.9) break;
      windows.delete(key);
    }
  };
  return (key: string, rule: Rule): Hit => {
    const at = now();
    const current = windows.get(key);
    if (current && current.resetAt > at) {
      current.count += 1;
      return toHit(current.count, current.resetAt - at, rule);
    }
    if (windows.size >= MAX_LOCAL_KEYS) makeRoom(at);
    const resetAt = at + rule.windowSec * 1000;
    windows.delete(key);
    windows.set(key, { count: 1, resetAt });
    return toHit(1, resetAt - at, rule);
  };
};

/** Counts atomically and never leaves a counter without an expiry. */
const SCRIPT = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {count, ttl}`;

export const createLimiter = (redis: RedisHandle) => {
  const local = createLocalLimiter();
  return async (key: string, rule: Rule): Promise<Hit> => {
    const shared = await redis.attempt(
      (client) =>
        client.eval(SCRIPT, 1, `rl:${key}`, rule.windowSec * 1000) as Promise<[number, number]>,
    );
    return shared ? toHit(shared[0], shared[1], rule) : local(key, rule);
  };
};
