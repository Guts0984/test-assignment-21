'use client';

import { POST_PHOTOS_MAX, POST_TEXT_MAX } from '@app/shared/limits';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { feedKey, prependPosts, type Pages } from '@/entities/post';
import { uploadError, uploadPhoto } from '@/features/upload-photo/@x/create-post';
import { api, ApiError, unwrap } from '@/shared/api';
import { toFormProblem } from '@/shared/lib';
import { Button, Field } from '@/shared/ui';
import { Attachment } from './attachment';

type Values = { text: string };

export const Composer = () => {
  const client = useQueryClient();
  const router = useRouter();
  const [photos, setPhotos] = useState<readonly string[]>([]);
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const [uploading, setUploading] = useState(0);
  const [photoError, setPhotoError] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    defaultValues: { text: '' },
  });

  const attach = async (files: FileList | null) => {
    setPhotoError(undefined);
    const chosen = [...(files ?? [])];
    if (chosen.length + photos.length > POST_PHOTOS_MAX) {
      setPhotoError(`Не больше ${POST_PHOTOS_MAX} фото`);
      return;
    }
    setUploading((n) => n + chosen.length);
    for (const file of chosen) {
      try {
        const id = await uploadPhoto(file, 'post');
        setPhotos((current) => [...current, id]);
      } catch (error) {
        setPhotoError(uploadError(error));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const submit = handleSubmit(async ({ text }) => {
    setFailure(undefined);
    if (!text.trim() && photos.length === 0) {
      setError('text', { message: 'Напишите что-нибудь или добавьте фото' });
      return;
    }
    try {
      const post = await unwrap(api.POST('/api/posts', { body: { text, photoIds: [...photos] } }));
      client.setQueryData<Pages>(feedKey, (data) => data && prependPosts(data, [post]));
      client.removeQueries({ queryKey: ['profile-posts', post.author.username] });
      router.push('/');
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const problem = toFormProblem(error, ['text', 'photoIds']);
      for (const { field, message } of problem.fields) {
        if (field === 'text') setError('text', { message });
        else setPhotoError(message);
      }
      setFailure(problem.form);
    }
  });

  const waiting = uploading > 0 || photos.some((id) => !ready.has(id));
  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <Field
        label="Текст"
        multiline
        maxLength={POST_TEXT_MAX}
        error={formState.errors.text?.message}
        {...register('text')}
      />
      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor="photos">
          Фото (до {POST_PHOTOS_MAX}, не больше 10 МБ каждое)
        </label>
        <input
          id="photos"
          data-testid="photo-input"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/heic,.heic"
          onChange={(event) => {
            void attach(event.target.files);
            event.target.value = '';
          }}
        />
        {photoError && (
          <p role="alert" className="text-sm text-red-700">
            {photoError}
          </p>
        )}
        <ul className="grid grid-cols-4 gap-2">
          {photos.map((id) => (
            <Attachment
              key={id}
              id={id}
              onReady={() => {
                setReady((current) => (current.has(id) ? current : new Set(current).add(id)));
              }}
              onRemove={() => {
                setPhotos((current) => current.filter((other) => other !== id));
              }}
            />
          ))}
        </ul>
      </div>
      {failure && (
        <p role="alert" className="text-sm text-red-700">
          {failure}
        </p>
      )}
      <Button type="submit" data-testid="publish" disabled={waiting || formState.isSubmitting}>
        {waiting ? 'Обрабатываем фото…' : 'Опубликовать'}
      </Button>
    </form>
  );
};
