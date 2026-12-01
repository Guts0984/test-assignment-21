import { describe, expect, it } from 'vitest';
import { createBreaker } from '../src/breaker';

const setup = () => {
  const clock = { at: 1_000 };
  const breaker = createBreaker({ openMs: 1_000, failureLimit: 3, now: () => clock.at });
  return { clock, breaker };
};

describe('breaker', () => {
  it('opens at once on a timeout and refuses until the period is over', () => {
    const { clock, breaker } = setup();
    breaker.fail(breaker.enter() ?? -1, true);
    expect(breaker.isOpen()).toBe(true);
    expect(breaker.enter()).toBeUndefined();
    clock.at += 999;
    expect(breaker.enter()).toBeUndefined();
    clock.at += 1;
    expect(breaker.enter()).toBeDefined();
  });

  it('lets one trial through and closes when it succeeds', () => {
    const { clock, breaker } = setup();
    breaker.fail(breaker.enter() ?? -1, true);
    clock.at += 1_000;
    const trial = breaker.enter();
    expect(breaker.enter()).toBeUndefined();
    breaker.succeed(trial ?? -1);
    expect(breaker.isOpen()).toBe(false);
    expect(breaker.enter()).toBeDefined();
  });

  it('re-opens when the trial fails, and retries if the trial never answers', () => {
    const { clock, breaker } = setup();
    breaker.fail(breaker.enter() ?? -1, true);
    clock.at += 1_000;
    breaker.fail(breaker.enter() ?? -1, false);
    expect(breaker.enter()).toBeUndefined();
    clock.at += 1_000;
    expect(breaker.enter()).toBeDefined();
    clock.at += 1_000;
    expect(breaker.enter()).toBeDefined();
  });

  it('opens after consecutive plain failures, and a success resets the count', () => {
    const { breaker } = setup();
    for (let i = 0; i < 2; i += 1) breaker.fail(breaker.enter() ?? -1, false);
    breaker.succeed(breaker.enter() ?? -1);
    for (let i = 0; i < 2; i += 1) breaker.fail(breaker.enter() ?? -1, false);
    expect(breaker.isOpen()).toBe(false);
    breaker.fail(breaker.enter() ?? -1, false);
    expect(breaker.isOpen()).toBe(true);
  });

  it('ignores answers of commands that started before it opened', () => {
    const { clock, breaker } = setup();
    const slow = breaker.enter() ?? -1;
    breaker.fail(breaker.enter() ?? -1, true);
    breaker.succeed(slow);
    expect(breaker.isOpen()).toBe(true);
    clock.at += 1_000;
    const trial = breaker.enter() ?? -1;
    breaker.fail(slow, true);
    breaker.succeed(trial);
    expect(breaker.isOpen()).toBe(false);
  });
});
