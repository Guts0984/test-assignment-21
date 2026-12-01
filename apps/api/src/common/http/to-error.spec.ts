import { errorBodySchema } from '@app/shared';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { fail } from './fail';
import { toFailure } from './to-error';

describe('toFailure', () => {
  it.each([
    new Error('SELECT * FROM users failed at /srv/app.js:1'),
    new InternalServerErrorException('boom'),
    Object.assign(new Error('relation "x" does not exist'), { code: '42P01' }),
    'a thrown string',
    null,
    undefined,
  ])('turns %s into a 503 that says nothing about the cause', (thrown) => {
    const failure = toFailure(thrown);
    expect(failure.status).toBe(503);
    expect(errorBodySchema.parse(failure.body).error.code).toBe('SERVICE_UNAVAILABLE');
    expect(JSON.stringify(failure.body)).not.toMatch(/SELECT|boom|relation|\.js/);
  });

  it('keeps its own coded errors and recodes framework ones', () => {
    expect(toFailure(fail('CONFLICT', 'taken')).body.error.code).toBe('CONFLICT');
    expect(toFailure(new BadRequestException('Unexpected token')).body.error.code).toBe(
      'MALFORMED_REQUEST',
    );
    expect(toFailure(Object.assign(new Error('x'), { code: '22003' })).status).toBe(400);
  });
});
