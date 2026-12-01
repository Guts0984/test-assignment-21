import { describe, expect, it } from 'vitest';
import { exitCode, table, type Result } from './report';

const result = (pass: boolean): Result => ({
  id: '1',
  name: 'x',
  p50: 1,
  p95: null,
  budget: '< 50 ms',
  pass,
  details: {},
});

describe('report', () => {
  it('one miss → exit 1', () => {
    expect(exitCode([result(true), result(false), result(true)])).toBe(1);
    expect(exitCode([result(true)])).toBe(0);
  });

  it('measuring nothing is a failure', () => {
    expect(exitCode([])).toBe(1);
  });

  it('prints process, p50, p95, budget and result', () => {
    expect(table([result(false)])).toContain('| 1 | x | 1.0 ms | — | < 50 ms | FAIL |');
  });
});
