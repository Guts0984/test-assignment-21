import { describe, expect, it } from 'vitest';
import { notificationText } from './format';

const nbsp = String.fromCharCode(0xa0);
const actors = [{ id: 1, username: 'anna', name: 'Аня Смирнова', avatarPhotoId: null }];
const like = (actorCount: number) => notificationText({ type: 'like', actors, actorCount });

describe('plural forms and number grouping', () => {
  it('matches the sentence from the assignment', () => {
    expect(like(1241)).toBe(`Аня и ещё 1${nbsp}240 человек оценили ваш пост`);
  });

  it.each([
    [2, 'Аня и ещё 1 человек оценили ваш пост'],
    [3, 'Аня и ещё 2 человека оценили ваш пост'],
    [5, 'Аня и ещё 4 человека оценили ваш пост'],
    [6, 'Аня и ещё 5 человек оценили ваш пост'],
    [12, 'Аня и ещё 11 человек оценили ваш пост'],
    [23, 'Аня и ещё 22 человека оценили ваш пост'],
  ])('%i people', (count, text) => {
    expect(like(count)).toBe(text);
  });

  it('speaks about one person in the singular', () => {
    expect(like(1)).toBe('Аня оценил(а) ваш пост');
    expect(notificationText({ type: 'follow_request', actors, actorCount: 1 })).toBe(
      'Аня хочет подписаться на вас',
    );
  });
});
