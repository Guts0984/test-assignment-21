import { describe, expect, it } from 'vitest';
import { canSeePosts, canSeeProfile } from './visibility';

const bools = [false, true] as const;
const all = bools.flatMap((isSelf) =>
  bools.flatMap((authorIsPrivate) =>
    bools.flatMap((viewerFollowsAuthor) =>
      bools.map((blocked) => ({ isSelf, authorIsPrivate, viewerFollowsAuthor, blocked })),
    ),
  ),
);

describe('visibility rules', () => {
  it('always shows people their own posts', () => {
    expect(all.filter((r) => r.isSelf).every(canSeePosts)).toBe(true);
  });

  it('hides both profile and posts across a block, even from an approved follower', () => {
    const blocked = all.filter((r) => !r.isSelf && r.blocked);
    expect(blocked.some(canSeePosts)).toBe(false);
    expect(blocked.some(canSeeProfile)).toBe(false);
  });

  it('shows a private account posts to approved followers only', () => {
    const base = { isSelf: false, authorIsPrivate: true, blocked: false };
    expect(canSeePosts({ ...base, viewerFollowsAuthor: false })).toBe(false);
    expect(canSeePosts({ ...base, viewerFollowsAuthor: true })).toBe(true);
    expect(canSeeProfile({ ...base, viewerFollowsAuthor: false })).toBe(true);
  });
});
