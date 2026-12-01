import { counterMismatches, rows } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { actor, actors, type Actor } from '../attacker/actors';
import { startApp, type TestApp } from '../attacker/app';
import { burst } from '../attacker/race';

let app: TestApp;
beforeAll(async () => {
  app = await startApp({ RL_FOLLOWS_MAX: '100000' });
});
afterAll(() => app.close());

const profile = async (viewer: Actor, of: Actor) =>
  (await viewer.get(`/api/users/${of.username}`)).body;

const edges = (a: number, b: number) =>
  rows<{ kind: string }>(
    app.db.pool,
    `SELECT 'follow' AS kind FROM follows
       WHERE (follower_id, followee_id) IN (($1::int, $2::int), ($2, $1))
     UNION ALL SELECT 'request' FROM follow_requests
       WHERE (follower_id, followee_id) IN (($1, $2), ($2, $1))`,
    [a, b],
  );

const mismatchesOf = async (...people: Actor[]) => {
  const ids = new Set(people.map((p) => String(p.id)));
  return (await counterMismatches(app.db.pool)).filter(
    (m) => (m.kind === 'followers' || m.kind === 'following') && ids.has(m.id),
  );
};

describe('follow graph', () => {
  it('follow state machine', async () => {
    const me = await actor(app);
    const open = await actor(app);
    const closed = await actor(app, { private: true });

    expect((await me.put(`/api/users/${open.id}/follow`)).body).toEqual({
      followState: 'following',
    });
    expect((await me.put(`/api/users/${open.id}/follow`)).body.followState).toBe('following');
    expect(await profile(me, open)).toMatchObject({ followerCount: 1, followState: 'following' });
    expect(await profile(open, me)).toMatchObject({ followingCount: 1, followsYou: true });

    expect((await me.put(`/api/users/${closed.id}/follow`)).body.followState).toBe('requested');
    expect(await profile(me, closed)).toMatchObject({ followerCount: 0, followState: 'requested' });
    expect((await closed.get('/api/me/follow-requests')).body.items).toEqual([
      expect.objectContaining({ id: me.id }),
    ]);

    expect((await closed.post(`/api/me/follow-requests/${me.id}/accept`)).status).toBe(200);
    expect((await closed.post(`/api/me/follow-requests/${me.id}/accept`)).status).toBe(404);
    expect(await profile(me, closed)).toMatchObject({ followerCount: 1, followState: 'following' });

    await me.del(`/api/users/${closed.id}/follow`);
    await me.del(`/api/users/${closed.id}/follow`);
    expect(await profile(me, closed)).toMatchObject({ followerCount: 0, followState: 'none' });
    expect(await mismatchesOf(me, open, closed)).toEqual([]);
  });

  it('rejects a request without creating a follow', async () => {
    const me = await actor(app);
    const closed = await actor(app, { private: true });
    await me.put(`/api/users/${closed.id}/follow`);
    expect((await closed.del(`/api/me/follow-requests/${me.id}`)).status).toBe(200);
    expect(await edges(me.id, closed.id)).toEqual([]);
  });

  it('approves everyone waiting when an account becomes public', async () => {
    const closed = await actor(app, { private: true });
    const fans = await actors(app, 5);
    await Promise.all(fans.map((fan) => fan.put(`/api/users/${closed.id}/follow`)));
    await closed.patch('/api/me/profile', { isPrivate: false });
    expect(await profile(fans[0]!, closed)).toMatchObject({
      followerCount: 5,
      followState: 'following',
    });
    expect(await mismatchesOf(closed, ...fans)).toEqual([]);
  });

  it('block removes both edges and stops new ones', async () => {
    const [a, b] = await actors(app, 2);
    await a!.put(`/api/users/${b!.id}/follow`);
    await b!.put(`/api/users/${a!.id}/follow`);
    await a!.put(`/api/users/${b!.id}/block`);
    expect(await edges(a!.id, b!.id)).toEqual([]);
    expect((await b!.put(`/api/users/${a!.id}/follow`)).status).toBe(404);
    expect((await a!.put(`/api/users/${b!.id}/follow`)).status).toBe(404);
    expect(await mismatchesOf(a!, b!)).toEqual([]);
  });

  it('refuses to follow or block oneself or nobody', async () => {
    const me = await actor(app);
    for (const action of ['follow', 'block']) {
      expect((await me.put(`/api/users/${me.id}/${action}`)).status).toBe(400);
      expect((await me.put(`/api/users/2000000000/${action}`)).status).toBe(404);
    }
  });

  it('concurrent follow+block never leaves an edge', async () => {
    for (let round = 0; round < 10; round += 1) {
      const [a, b] = await actors(app, 2);
      const replies = await burst(8, (i) =>
        i === 4
          ? b!.put(`/api/users/${a!.id}/block`)
          : (i % 2 ? a! : b!).put(`/api/users/${(i % 2 ? b! : a!).id}/follow`),
      );
      expect(replies.every((r) => r.status < 500)).toBe(true);
      expect(await edges(a!.id, b!.id)).toEqual([]);
      expect(await mismatchesOf(a!, b!)).toEqual([]);
    }
  });

  it('going public while a follower blocks never leaves an edge', async () => {
    for (let round = 0; round < 10; round += 1) {
      const closed = await actor(app, { private: true });
      const fans = await actors(app, 4);
      await Promise.all(fans.map((fan) => fan.put(`/api/users/${closed.id}/follow`)));
      await burst(5, (i) =>
        i === 4
          ? closed.patch('/api/me/profile', { isPrivate: false })
          : fans[i]!.put(`/api/users/${closed.id}/block`),
      );
      for (const fan of fans) expect(await edges(fan.id, closed.id)).toEqual([]);
      expect(await mismatchesOf(closed, ...fans)).toEqual([]);
    }
  });

  it('going private while people follow leaves no approval that was never given', async () => {
    for (let round = 0; round < 10; round += 1) {
      const star = await actor(app);
      const fans = await actors(app, 5);
      const replies = await burst(6, (i) =>
        i === 3
          ? star.patch('/api/me/profile', { isPrivate: true })
          : fans[i < 3 ? i : i - 1]!.put(`/api/users/${star.id}/follow`),
      );
      // Every answer matches what is stored.
      for (const [i, reply] of replies.entries()) {
        if (i === 3) continue;
        const fan = fans[i < 3 ? i : i - 1]!;
        const expected = reply.body.followState === 'following' ? 'follow' : 'request';
        expect(await edges(fan.id, star.id)).toEqual([{ kind: expected }]);
      }
      expect(await mismatchesOf(star, ...fans)).toEqual([]);
    }
  });

  it('counters survive a storm of follow, unfollow and block', async () => {
    const people = await actors(app, 6);
    const replies = await burst(150, (i) => {
      const from = people[i % 6]!;
      const to = people[((i % 6) + 1 + (i % 5)) % 6]!;
      const step = i % 7;
      if (step === 0) return from.put(`/api/users/${to.id}/block`);
      if (step === 1) return from.del(`/api/users/${to.id}/block`);
      if (step < 4) return from.del(`/api/users/${to.id}/follow`);
      return from.put(`/api/users/${to.id}/follow`);
    });
    expect(replies.filter((r) => r.status >= 500)).toEqual([]);
    expect(await mismatchesOf(...people)).toEqual([]);
  });
});
