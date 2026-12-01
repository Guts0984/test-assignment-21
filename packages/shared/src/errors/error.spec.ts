import { describe, expect, it } from 'vitest';
import { ERROR_CODES, errorBody, errorBodySchema } from './error';

describe('error body', () => {
  it('accepts every declared code', () => {
    for (const code of ERROR_CODES) {
      expect(errorBodySchema.safeParse(errorBody(code, 'x')).success).toBe(true);
    }
  });

  it('rejects unknown codes and extra fields such as a stack', () => {
    expect(errorBodySchema.safeParse({ error: { code: 'BOOM', message: 'x' } }).success).toBe(
      false,
    );
    expect(
      errorBodySchema.safeParse({ error: { code: 'NOT_FOUND', message: 'x', stack: 's' } }).success,
    ).toBe(false);
  });
});
