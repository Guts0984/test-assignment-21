import { z } from 'zod';

/** Stable error codes. A code is part of the public API: never rename or reuse one. */
export const ERROR_STATUS = {
  VALIDATION_FAILED: 400,
  MALFORMED_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  RATE_LIMITED: 429,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export const ERROR_CODES = Object.keys(ERROR_STATUS) as readonly ErrorCode[] as [
  ErrorCode,
  ...ErrorCode[],
];

export const fieldErrorSchema = z.strictObject({
  path: z.string(),
  message: z.string(),
});

export const errorBodySchema = z.strictObject({
  error: z.strictObject({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    fields: z.array(fieldErrorSchema).optional(),
  }),
});

export type FieldError = z.infer<typeof fieldErrorSchema>;
export type ErrorBody = z.infer<typeof errorBodySchema>;

export const errorBody = (
  code: ErrorCode,
  message: string,
  fields?: readonly FieldError[],
): ErrorBody => ({
  error: { code, message, ...(fields ? { fields: [...fields] } : {}) },
});
