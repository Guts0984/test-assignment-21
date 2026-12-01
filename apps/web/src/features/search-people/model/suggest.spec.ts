import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSuggester } from './suggest';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const setup = () => {
  const pending = new Map<string, (value: string) => void>();
  const search = vi.fn(
    (query: string) => new Promise<string>((resolve) => pending.set(query, resolve)),
  );
  const shown: [string, string | undefined][] = [];
  const suggester = createSuggester({
    search,
    delayMs: 200,
    show: (query, result) => shown.push([query, result]),
  });
  return { pending, search, shown, suggester };
};

describe('suggestions', () => {
  it('debounces and drops stale answers', async () => {
    const { pending, search, shown, suggester } = setup();
    suggester.type('a');
    suggester.type('an');
    await vi.advanceTimersByTimeAsync(250);
    suggester.type('ann');
    await vi.advanceTimersByTimeAsync(250);
    expect(search.mock.calls).toEqual([['an'], ['ann']]);
    pending.get('ann')?.('new');
    pending.get('an')?.('old');
    await vi.advanceTimersByTimeAsync(0);
    expect(shown).toEqual([['ann', 'new']]);
  });

  it('clears at once on an empty box and ignores what was on its way', async () => {
    const { pending, shown, suggester } = setup();
    suggester.type('ann');
    await vi.advanceTimersByTimeAsync(250);
    suggester.type('  ');
    pending.get('ann')?.('late');
    await vi.advanceTimersByTimeAsync(0);
    expect(shown).toEqual([['', undefined]]);
  });

  it('searches nothing after stop', async () => {
    const { search, suggester } = setup();
    suggester.type('a');
    suggester.stop();
    await vi.advanceTimersByTimeAsync(500);
    expect(search).not.toHaveBeenCalled();
  });
});
