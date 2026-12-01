'use client';

import { registerSchema, type RegisterInput } from '@app/shared/forms';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, ApiError, unwrap } from '@/shared/api';
import { toFormProblem } from '@/shared/lib';
import { Button, Field } from '@/shared/ui';
import { schemaResolver } from '../model/schema-resolver';

const FIELDS = [
  { name: 'name', label: 'Name', type: 'text', autoComplete: 'name' },
  { name: 'username', label: 'Username', type: 'text', autoComplete: 'username' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
  { name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password' },
] as const;

export const RegisterForm = () => {
  const [failure, setFailure] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<RegisterInput>({
    resolver: schemaResolver<RegisterInput>(registerSchema),
  });
  const submit = handleSubmit(async (values) => {
    setFailure(undefined);
    try {
      await unwrap(api.POST('/api/auth/register', { body: values }));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const problem = toFormProblem(
        error,
        FIELDS.map((field) => field.name),
      );
      for (const { field, message } of problem.fields) {
        setError(field as keyof RegisterInput, { message });
      }
      setFailure(problem.form);
      return;
    }
    // The API answers alike for a new and a known e-mail, so signing in is what tells.
    try {
      const { email, password } = values;
      await unwrap(api.POST('/api/auth/login', { body: { email, password } }));
      window.location.assign('/');
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      setFailure('Could not sign in. If you already have an account, log in with its password.');
    }
  });
  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      {FIELDS.map(({ name, ...field }) => (
        <Field key={name} {...field} error={formState.errors[name]?.message} {...register(name)} />
      ))}
      {failure && (
        <p role="alert" className="text-sm text-red-700">
          {failure}
        </p>
      )}
      <Button type="submit" disabled={formState.isSubmitting}>
        Sign up
      </Button>
    </form>
  );
};
