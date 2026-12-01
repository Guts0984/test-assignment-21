import type { components } from './schema';

export type ErrorBody = components['schemas']['ErrorBody'];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorBody['error']['code'],
    readonly fields: readonly { path: string; message: string }[],
  ) {
    super(code);
  }
}

type Outcome<T> = { data?: T; error?: unknown; response: Response };

/** Turns a generated-client result into data or a thrown `ApiError`, as TanStack Query wants. */
export const unwrap = async <T>(call: Promise<Outcome<T>>): Promise<T> => {
  const { data, error, response } = await call;
  if (response.ok && data !== undefined) return data;
  const body = error as Partial<ErrorBody> | undefined;
  throw new ApiError(
    response.status,
    body?.error?.code ?? 'SERVICE_UNAVAILABLE',
    body?.error?.fields ?? [],
  );
};
