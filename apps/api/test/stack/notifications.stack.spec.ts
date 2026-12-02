import { rows } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestApp } from '../attacker/app';
import { pollUntil } from '../attacker/race';
import { listen } from '../attacker/socket';
import { STACK, stack, type Stack } from './harness';

let s: Stack;
beforeAll(async () => {
  s = stack();
  await s.healthy();
});
afterAll(() => s.close());

describe('notifications with two workers', () => {
  it('duplicate jobs count once, one group, emit gaps ≥ 1 s, final state delivered', async () => {
    const author = await s.person();
    const fans = await s.crowd(300);
    const id = (await author.post('/api/posts', { text: 'popular' })).body.id as string;
    const socket = await listen({ port: STACK.port } as TestApp, author);
    for (let from = 0; from < fans.length; from += 20) {
      await Promise.all(fans.slice(from, from + 20).map((f) => f.put(`/api/posts/${id}/like`)));
      // Spread over several seconds, so there is something to throttle.
      const next = Date.now() + 250;
      await pollUntil(async () => Date.now() >= next, 1_000);
    }
    const lastChange = Date.now();
    await s.jobsDone();
    await s.db.pool.query(
      `UPDATE outbox SET done_at = NULL, dispatched_at = NULL, attempts = 0
       WHERE kind = 'notify' AND payload->>'recipientId' = $1`,
      [String(author.id)],
    );
    await s.jobsDone();
    await pollUntil(
      async () => socket.of('notifications.changed').some((m) => m.at >= lastChange),
      5_000,
      'final message',
    );
    const times = socket.of('notifications.changed').map((m) => m.at);
    expect(times.length).toBeGreaterThanOrEqual(3);
    const gaps = times.slice(1).map((at, i) => at - times[i]!);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(1_000);

    const list = (await author.get('/api/notifications')).body;
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ type: 'like', actorCount: 300 });
    expect(list.unreadCount).toBe(1);
    const stored = await rows(
      s.db.pool,
      'SELECT 1 FROM notification_groups WHERE recipient_id = $1',
      [author.id],
    );
    expect(stored).toHaveLength(1);
    socket.socket.close();
  });
});
