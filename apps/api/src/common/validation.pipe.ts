import { createZodValidationPipe } from 'nestjs-zod';
import type { ZodError } from 'zod';
import { fail } from './http/fail';

const toFields = (error: ZodError) =>
  error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));

export const ValidationPipe = createZodValidationPipe({
  createValidationException: (error) =>
    fail('VALIDATION_FAILED', 'Some fields are invalid', toFields(error as ZodError)),
});
