import { describe, expect, it } from 'vitest';
import { createDirectRunner } from './direct';

describe('direct runner', () => {
  it('never exceeds its concurrency and runs each submitted id once', async () => {
    let active = 0;
    let peak = 0;
    const ran: string[] = [];
    const releases: (() => void)[] = [];
    const runner = createDirectRunner(async (id) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise<void>((resolve) => releases.push(resolve));
      ran.push(id);
      active -= 1;
    }, 2);
    runner.submit(['1', '2', '3', '4']);
    runner.submit(['3', '4', '5']);
    while (ran.length < 5) {
      releases.shift()?.();
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(peak).toBe(2);
    expect(ran.sort()).toEqual(['1', '2', '3', '4', '5']);
  });

  it('keeps going after a failing job', async () => {
    const ran: string[] = [];
    const runner = createDirectRunner(async (id) => {
      ran.push(id);
      if (id === '1') throw new Error('boom');
    }, 1);
    runner.submit(['1', '2']);
    await new Promise((resolve) => setImmediate(resolve));
    await runner.drain();
    expect(ran).toEqual(['1', '2']);
  });
});
