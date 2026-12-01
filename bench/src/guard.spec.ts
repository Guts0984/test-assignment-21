import { describe, expect, it } from 'vitest';
import { assertBenchProject } from './guard';

describe('bench guard', () => {
  it('accepts its own project', () => {
    expect(assertBenchProject('feed-bench')).toBe('feed-bench');
  });

  it.each(['social-feed', 'social-feed-test', '', 'bench', 'feed-bench-prod', 'Feed-bench'])(
    'refuses a non-bench project: %j',
    (project) => {
      expect(() => assertBenchProject(project)).toThrow(/Refusing/);
    },
  );
});
