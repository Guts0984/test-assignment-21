import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { NO_LIMITS, publish } from '../attacker/posts';

let app: TestApp;
const statements: string[] = [];
let viewer: Actor;
let postId: string;

beforeAll(async () => {
  app = await startApp(NO_LIMITS, (sql) => statements.push(sql));
  const people = await actors(app, 6);
  viewer = people[0]!;
  postId = await publish(viewer);
  for (let i = 0; i < 52; i += 1) {
    await people[i % 6]!.post(`/api/posts/${postId}/comments`, { text: `c${i}` });
  }
});
afterAll(() => app.close());

describe('SQL statements per page', () => {
  it('comments: the same for 5, 20 and 50', async () => {
    const counts = [];
    for (const limit of [5, 20, 50]) {
      statements.length = 0;
      const reply = await viewer.get(`/api/posts/${postId}/comments?limit=${limit}`);
      expect(reply.body.items).toHaveLength(limit);
      counts.push(statements.length);
    }
    expect(new Set(counts).size).toBe(1);
    expect(counts[0]).toBeLessThanOrEqual(3);
  });
});
