import { describe, expect, it } from 'vitest';
import { notificationText } from './format';

const actors = [{ id: 1, username: 'anna', name: 'Anna Smith', avatarPhotoId: null }];
const like = (actorCount: number) => notificationText({ type: 'like', actors, actorCount });

describe('plural forms and number grouping', () => {
  it('groups the digits of a large group', () => {
    expect(like(1241)).toBe('Anna and 1,240 other people liked your post');
  });

  it.each([
    [2, 'Anna and 1 other person liked your post'],
    [3, 'Anna and 2 other people liked your post'],
    [23, 'Anna and 22 other people liked your post'],
  ])('%i people', (count, text) => {
    expect(like(count)).toBe(text);
  });

  it('agrees the verb with one person or several', () => {
    expect(like(1)).toBe('Anna liked your post');
    expect(notificationText({ type: 'follow_request', actors, actorCount: 1 })).toBe(
      'Anna wants to follow you',
    );
    expect(notificationText({ type: 'follow_request', actors, actorCount: 2 })).toBe(
      'Anna and 1 other person want to follow you',
    );
  });
});
