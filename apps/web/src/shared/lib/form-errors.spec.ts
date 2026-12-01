import { describe, expect, it } from 'vitest';
import { toFormProblem } from './form-errors';

const known = ['email', 'username'];

describe('server field errors map to fields', () => {
  it('puts each at its field, in Russian', () => {
    const problem = toFormProblem(
      { code: 'VALIDATION_FAILED', fields: [{ path: 'email', message: 'Invalid' }] },
      known,
    );
    expect(problem).toEqual({
      fields: [{ field: 'email', message: 'Введите корректный email' }],
      form: undefined,
    });
  });

  it('says that a nick is taken', () => {
    const problem = toFormProblem(
      { code: 'CONFLICT', fields: [{ path: 'username', message: 'taken' }] },
      known,
    );
    expect(problem.fields[0]?.message).toBe('Этот ник уже занят');
  });

  it.each([
    [{ code: 'RATE_LIMITED' as const, fields: [] }],
    [{ code: 'VALIDATION_FAILED' as const, fields: [{ path: 'other', message: 'x' }] }],
  ])('falls back to a message for the form: %o', (error) => {
    expect(toFormProblem(error, known).form).toBeTruthy();
  });
});
