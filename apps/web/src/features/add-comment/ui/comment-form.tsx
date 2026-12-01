'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { updatePost } from '@/entities/post';
import { api, ApiError, unwrap } from '@/shared/api';
import { errorText, fieldText } from '@/shared/lib';
import { Button, Field } from '@/shared/ui';

export const CommentForm = ({ postId }: { readonly postId: string }) => {
  const client = useQueryClient();
  const [failure, setFailure] = useState<string>();
  const { register, handleSubmit, reset, formState } = useForm<{ text: string }>({
    defaultValues: { text: '' },
  });
  const submit = handleSubmit(async ({ text }) => {
    setFailure(undefined);
    try {
      await unwrap(
        api.POST('/api/posts/{id}/comments', {
          params: { path: { id: postId } },
          body: { text },
        }),
      );
      reset();
      updatePost(client, postId, (post) => ({ ...post, commentCount: post.commentCount + 1 }));
      await client.invalidateQueries({ queryKey: ['comments', postId] });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      setFailure(errorText(error.code));
    }
  });
  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex items-end gap-2">
      <div className="flex-1">
        <Field
          label="Комментарий"
          maxLength={1000}
          error={formState.errors.text?.message ?? failure}
          {...register('text', {
            validate: (value) => value.trim().length > 0 || fieldText('text'),
          })}
        />
      </div>
      <Button type="submit" disabled={formState.isSubmitting}>
        Отправить
      </Button>
    </form>
  );
};
