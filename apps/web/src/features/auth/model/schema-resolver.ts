import { zodResolver } from '@hookform/resolvers/zod';
import type { FieldValues, Resolver } from 'react-hook-form';
import { fieldText } from '@/shared/lib';

/** The shared schema decides what is valid; the app decides the words under the field. */
export const schemaResolver = <T extends FieldValues>(
  schema: Parameters<typeof zodResolver>[0],
): Resolver<T> => {
  const resolve = zodResolver(schema) as unknown as Resolver<T>;
  return async (...args) => {
    const result = await resolve(...args);
    const errors = Object.fromEntries(
      Object.entries(result.errors).map(([field, error]) => [
        field,
        { ...(error as object), message: fieldText(field) },
      ]),
    );
    return { ...result, errors } as Awaited<ReturnType<Resolver<T>>>;
  };
};
