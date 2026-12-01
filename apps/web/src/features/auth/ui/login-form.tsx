'use client';

import { loginSchema, type LoginInput } from '@app/shared/forms';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { api, ApiError, unwrap } from '@/shared/api';
import { toFormProblem } from '@/shared/lib';
import { Button, Field } from '@/shared/ui';
import { schemaResolver } from '../model/schema-resolver';

export const LoginForm = () => {
  const [failure, setFailure] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<LoginInput>({
    resolver: schemaResolver<LoginInput>(loginSchema),
  });
  const submit = handleSubmit(async (values) => {
    setFailure(undefined);
    try {
      await unwrap(api.POST('/api/auth/login', { body: values }));
      // A full load: nothing cached for a previous account survives.
      window.location.assign('/');
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const problem = toFormProblem(error, ['email', 'password']);
      for (const { field, message } of problem.fields) {
        setError(field as keyof LoginInput, { message });
      }
      setFailure(problem.form);
    }
  });
  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <Field
        label="Email"
        type="email"
        autoComplete="email"
        error={formState.errors.email?.message}
        {...register('email')}
      />
      <Field
        label="Password"
        type="password"
        autoComplete="current-password"
        error={formState.errors.password?.message}
        {...register('password')}
      />
      {failure && (
        <p role="alert" className="text-sm text-red-700">
          {failure}
        </p>
      )}
      <Button type="submit" disabled={formState.isSubmitting}>
        Log in
      </Button>
    </form>
  );
};
