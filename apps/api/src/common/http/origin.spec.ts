import { describe, expect, it } from 'vitest';
import { originAllowed } from './origin';

const PUBLIC = 'http://localhost:8080';
const HOST = '127.0.0.1:8080';

describe('originAllowed', () => {
  it.each([undefined, PUBLIC, 'http://127.0.0.1:8080'])('accepts %s', (origin) => {
    expect(originAllowed(origin, HOST, PUBLIC)).toBe(true);
  });

  it.each([
    'https://evil.example',
    'null',
    '',
    'http://localhost:8081',
    'http://127.0.0.1:8080.evil.example',
    'http://evil.example/?127.0.0.1:8080',
  ])('refuses %j', (origin) => {
    expect(originAllowed(origin, HOST, PUBLIC)).toBe(false);
  });
});
