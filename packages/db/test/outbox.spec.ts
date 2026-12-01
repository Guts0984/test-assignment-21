import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { claim, complete, enqueue, heartbeat, release, takeDue } from '../src/jobs/outbox';
import { createDb } from '../src/pool';
import { rows } from '../src/tx';

const db = createDb({ connectionString: inject('databaseUrl'), max: 10 });
afterAll(db.close);
beforeEach(() => db.pool.query('DELETE FROM outbox'));

const add = async (key?: string) =>
  (await enqueue(db.pool, 'purgePost', { postId: '1' }, key)) as { id: string };

const state = async (id: string) =>
  (
    await rows<{ done: boolean; failed: boolean; attempts: number }>(
      db.pool,
      `SELECT done_at IS NOT NULL AS done, failed_at IS NOT NULL AS failed, attempts
       FROM outbox WHERE id = $1`,
      [id],
    )
  )[0]!;

const expireLease = (id: string) =>
  db.pool.query(
    `UPDATE outbox SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1`,
    [id],
  );

describe('outbox', () => {
  it('writes a job once per dedupe key', async () => {
    expect(await add('same')).toBeDefined();
    expect(await add('same')).toBeUndefined();
  });

  it('lets exactly one of many racing claimers run a job', async () => {
    for (let round = 0; round < 10; round += 1) {
      const { id } = await add();
      const claims = await Promise.all(Array.from({ length: 8 }, () => claim(db.pool, id, 30)));
      expect(claims.filter(Boolean)).toHaveLength(1);
    }
  });

  it('hands a silent job to another run and ignores the old one afterwards', async () => {
    const { id } = await add();
    const first = (await claim(db.pool, id, 30))!;
    await expireLease(id);
    const second = (await claim(db.pool, id, 30))!;
    expect(second.attempts).toBe(first.attempts + 1);
    expect(await heartbeat(db.pool, first, 30)).toBe(false);
    await complete(db.pool, first);
    expect((await state(id)).done).toBe(false);
    await complete(db.pool, second);
    expect((await state(id)).done).toBe(true);
    expect(await claim(db.pool, id, 30)).toBeUndefined();
  });

  it('keeps saved progress for the next run', async () => {
    const { id } = await add();
    const job = (await claim(db.pool, id, 30))!;
    await heartbeat(db.pool, job, 30, { after: 7 });
    await expireLease(id);
    expect((await claim(db.pool, id, 30))!.payload).toEqual({ postId: '1', after: 7 });
  });

  it('backs off after a failure and gives up after the last attempt', async () => {
    const { id } = await add();
    await release(db.pool, (await claim(db.pool, id, 30))!, 'boom', 2);
    expect(await claim(db.pool, id, 30)).toBeUndefined();
    await db.pool.query('UPDATE outbox SET available_at = clock_timestamp() WHERE id = $1', [id]);
    await release(db.pool, (await claim(db.pool, id, 30))!, 'boom', 2);
    expect(await state(id)).toEqual({ done: false, failed: true, attempts: 2 });
  });

  it('announces a due job to one reconciler, and again only after a pause', async () => {
    await add();
    const taken = await Promise.all([takeDue(db.pool, 60_000, 10), takeDue(db.pool, 60_000, 10)]);
    expect(taken.flat()).toHaveLength(1);
    expect(await takeDue(db.pool, 60_000, 10)).toEqual([]);
    expect(await takeDue(db.pool, 0, 10)).toHaveLength(1);
  });

  it('does not announce a job that is running', async () => {
    const { id } = await add();
    await claim(db.pool, id, 30);
    expect(await takeDue(db.pool, 0, 10)).toEqual([]);
  });
});
