import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { jobsDone } from '../attacker/outbox';
import { NO_LIMITS, publish } from '../attacker/posts';
import { workerFarm } from '../attacker/worker';

let app: TestApp;
const statements: string[] = [];
let author: Actor;

beforeAll(async () => {
  app = await startApp(NO_LIMITS, (sql) => statements.push(sql));
  const farm = workerFarm(app);
  await farm.start();
  const people = await actors(app, 4);
  author = people[0]!;
  for (let i = 0; i < 52; i += 1) {
    const id = await publish(author, `p${i}`);
    await people[1 + (i % 3)]!.put(`/api/posts/${id}/like`);
    if (i % 2) await people[1]!.post(`/api/posts/${id}/comments`, { text: 'c' });
  }
  await people[2]!.put(`/api/users/${author.id}/follow`);
  await jobsDone(app);
  await farm.stopAll();
});
afterAll(() => app.close());

describe('SQL statements per page', () => {
  it('notifications: the same for 5, 20 and 50', async () => {
    const counts = [];
    for (const limit of [5, 20, 50]) {
      statements.length = 0;
      const reply = await author.get(`/api/notifications?limit=${limit}`);
      expect(reply.body.items).toHaveLength(limit);
      counts.push(statements.length);
    }
    expect(new Set(counts).size).toBe(1);
    expect(counts[0]).toBeLessThanOrEqual(3);
  });
});
