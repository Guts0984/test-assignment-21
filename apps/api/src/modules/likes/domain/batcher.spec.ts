import { describe, expect, it } from 'vitest';
import { createBatcher, nextBatch } from './batcher';

const key = (item: string) => item[0]!;

describe('like batches', () => {
  it('never puts two operations of one key together, and keeps their order', () => {
    expect(nextBatch(['a1', 'b1', 'a2', 'c1', 'a3'], key, 10)).toEqual({
      batch: ['a1', 'b1', 'c1'],
      rest: ['a2', 'a3'],
    });
  });

  it('respects the size limit without letting a later operation overtake', () => {
    expect(nextBatch(['a1', 'b1', 'c1', 'c2'], key, 2)).toEqual({
      batch: ['a1', 'b1'],
      rest: ['c1', 'c2'],
    });
  });

  it('groups what arrives while a batch is being written', async () => {
    const batches: number[][] = [];
    const releases: (() => void)[] = [];
    const submit = createBatcher<number, number>({
      keyOf: String,
      max: 100,
      run: async (batch) => {
        batches.push([...batch]);
        await new Promise<void>((resolve) => releases.push(resolve));
        return batch.map((n) => n * 10);
      },
    });
    const first = submit(1);
    while (releases.length === 0) await new Promise((resolve) => setImmediate(resolve));
    const later = [submit(2), submit(3), submit(4)];
    releases.shift()!();
    expect(await first).toBe(10);
    while (releases.length === 0) await new Promise((resolve) => setImmediate(resolve));
    releases.shift()!();
    expect(await Promise.all(later)).toEqual([20, 30, 40]);
    expect(batches).toEqual([[1], [2, 3, 4]]);
  });

  it('fails only the batch that failed and carries on', async () => {
    let calls = 0;
    const submit = createBatcher<number, number>({
      keyOf: String,
      max: 1,
      run: async (batch) => {
        calls += 1;
        if (calls === 1) throw new Error('boom');
        return batch;
      },
    });
    const results = await Promise.allSettled([submit(1), submit(2)]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled']);
  });

  it('collects what arrives within the window', async () => {
    const batches: number[][] = [];
    const submit = createBatcher<number, number>({
      keyOf: String,
      max: 100,
      windowMs: 30,
      run: async (batch) => {
        batches.push([...batch]);
        return batch;
      },
    });
    const first = submit(1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await Promise.all([first, submit(2)]);
    expect(batches).toEqual([[1, 2]]);
  });
});
