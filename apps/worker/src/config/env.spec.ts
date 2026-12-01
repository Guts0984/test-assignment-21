import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { envSchema, parseEnv } from './env.schema';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  MINIO_ROOT_USER: 'user',
  MINIO_ROOT_PASSWORD: 'password1',
};

describe('worker env', () => {
  it('applies non-sensitive defaults and freezes the result', () => {
    const result = parseEnv(valid);
    expect(result.ok && result.env.MINIO_BUCKET).toBe('feed');
    expect(result.ok && Object.isFrozen(result.env)).toBe(true);
  });

  it.each(['DATABASE_URL', 'MINIO_ROOT_USER', 'MINIO_ROOT_PASSWORD'])(
    'requires the secret %s',
    (name) => {
      const result = parseEnv({ ...valid, [name]: undefined });
      expect(!result.ok && result.problems.join()).toContain(name);
    },
  );

  it.each(['', 'ab'])('rejects MINIO_BUCKET=%j', (MINIO_BUCKET) => {
    expect(parseEnv({ ...valid, MINIO_BUCKET }).ok).toBe(false);
  });

  it('never echoes a rejected value', () => {
    const result = parseEnv({ ...valid, MINIO_ROOT_PASSWORD: 'hunter2' });
    expect(!result.ok && result.problems.join()).not.toContain('hunter2');
  });

  it('is fully listed in .env.example', () => {
    const example = readFileSync(`${__dirname}/../../../../.env.example`, 'utf8');
    const missing = Object.keys(envSchema.shape).filter(
      (name) => !new RegExp(`^${name}=`, 'm').test(example),
    );
    expect(missing).toEqual([]);
  });
});
