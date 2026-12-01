import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { envSchema, parseEnv } from './env.schema';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  MINIO_ROOT_USER: 'user',
  MINIO_ROOT_PASSWORD: 'password1',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  REFRESH_TOKEN_PEPPER: 'b'.repeat(32),
  EXPORT_LINK_SECRET: 'c'.repeat(32),
};

const secrets = [
  'DATABASE_URL',
  'MINIO_ROOT_USER',
  'MINIO_ROOT_PASSWORD',
  'JWT_ACCESS_SECRET',
  'REFRESH_TOKEN_PEPPER',
  'EXPORT_LINK_SECRET',
] as const;
const limitNames = Object.keys(envSchema.shape).filter((name) => name.startsWith('RL_'));

describe('api env', () => {
  it('applies non-sensitive defaults and freezes the result', () => {
    const result = parseEnv(valid);
    expect(result.ok && result.env.API_PORT).toBe(3000);
    expect(result.ok && Object.isFrozen(result.env)).toBe(true);
  });

  it.each(secrets)('requires the secret %s', (name) => {
    const result = parseEnv({ ...valid, [name]: undefined });
    expect(!result.ok && result.problems.join()).toContain(name);
  });

  it.each(['', '0', '65536', 'abc', '3000.5'])('rejects API_PORT=%j', (API_PORT) => {
    expect(parseEnv({ ...valid, API_PORT }).ok).toBe(false);
  });

  it('never echoes a rejected value', () => {
    const result = parseEnv({ ...valid, MINIO_ROOT_PASSWORD: 'hunter2' });
    expect(!result.ok && result.problems.join()).not.toContain('hunter2');
  });

  it.each(limitNames)('every limit comes from env: %s', (name) => {
    const result = parseEnv({ ...valid, [name]: '7' });
    expect(result.ok && (result.env as Record<string, unknown>)[name]).toBe(7);
    expect(parseEnv({ ...valid, [name]: '0' }).ok).toBe(false);
  });

  it('is fully listed in .env.example', () => {
    const example = readFileSync(`${__dirname}/../../../../.env.example`, 'utf8');
    const missing = Object.keys(envSchema.shape).filter(
      (name) => !new RegExp(`^${name}=`, 'm').test(example),
    );
    expect(missing).toEqual([]);
  });
});
