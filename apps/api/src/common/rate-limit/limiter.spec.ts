import { describe, expect, it } from 'vitest';
import { createLocalLimiter } from './limiter';
import { ipKey } from './keys';

const rule = { max: 3, windowSec: 10 };

describe('local limiter', () => {
  it('allows exactly max per window and says when to come back', () => {
    let at = 0;
    const hit = createLocalLimiter(() => at);
    expect([1, 2, 3, 4].map(() => hit('a', rule).allowed)).toEqual([true, true, true, false]);
    at = 9_100;
    expect(hit('a', rule)).toEqual({ allowed: false, retryAfterSec: 1 });
    at = 10_000;
    expect(hit('a', rule).allowed).toBe(true);
  });

  it('keeps keys apart', () => {
    const hit = createLocalLimiter(() => 0);
    [1, 2, 3, 4].forEach(() => hit('attacker', rule));
    expect(hit('victim', rule).allowed).toBe(true);
  });

  it('stays bounded under a flood of distinct keys', () => {
    const hit = createLocalLimiter(() => 0);
    const began = performance.now();
    for (let i = 0; i < 200_000; i += 1) hit(`k${i}`, rule);
    // Walking all keys for every new one would take minutes.
    expect(performance.now() - began).toBeLessThan(5_000);
    expect(hit('k199999', rule).allowed).toBe(true);
    // The oldest were dropped to stay within bounds.
    expect(hit('k0', rule)).toMatchObject({ allowed: true });
  });
});

describe('ipKey', () => {
  it('groups an IPv6 /64 so rotating addresses inside it does not help', () => {
    expect(ipKey('2001:db8:1:2:aaaa::1')).toBe(ipKey('2001:db8:1:2::ffff'));
    expect(ipKey('2001:db8:1:3::1')).not.toBe(ipKey('2001:db8:1:2::1'));
    expect(ipKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
  });

  it('keeps IPv4, also in IPv6 notation, per address', () => {
    expect(ipKey('::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(ipKey('10.0.0.2')).toBe('10.0.0.2');
  });
});
