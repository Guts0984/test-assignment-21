'use client';

import { updateProfileSchema, type UpdateProfileInput } from '@app/shared/forms';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { meKey } from '@/entities/session';
import { Avatar } from '@/entities/user';
import { uploadError, uploadPhoto } from '@/features/upload-photo/@x/edit-profile';
import { api, ApiError, unwrap, type Me } from '@/shared/api';
import { fieldText, toFormProblem } from '@/shared/lib';
import { Button, Field } from '@/shared/ui';

const AVATAR_WAIT_MS = 30_000;

/** Waits for the worker, since only a processed photo can become an avatar. */
const processedAvatar = async (file: File): Promise<string> => {
  const id = await uploadPhoto(file, 'avatar');
  const deadline = Date.now() + AVATAR_WAIT_MS;
  for (;;) {
    const photo = await unwrap(api.GET('/api/photos/{id}', { params: { path: { id } } }));
    if (photo.status === 'ready') return id;
    if (photo.status === 'failed' || Date.now() > deadline) {
      throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', []);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
};

type Values = { name: string; bio: string; isPrivate: boolean };

export const ProfileForm = ({ me }: { readonly me: Me }) => {
  const client = useQueryClient();
  const [notice, setNotice] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [avatarError, setAvatarError] = useState<string>();
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    defaultValues: { name: me.name, bio: me.bio, isPrivate: me.isPrivate },
  });

  const save = async (change: UpdateProfileInput) => {
    const updated = await unwrap(api.PATCH('/api/me/profile', { body: change }));
    client.setQueryData(meKey, updated);
    await client.invalidateQueries({ queryKey: ['profile'] });
    setNotice('Сохранено');
  };

  const submit = handleSubmit(async (values) => {
    setNotice(undefined);
    setFailure(undefined);
    const checked = updateProfileSchema.safeParse(values);
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        const field = String(issue.path[0]) as keyof Values;
        setError(field, { message: fieldText(field) });
      }
      return;
    }
    try {
      await save(values);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const problem = toFormProblem(error, ['name', 'bio']);
      for (const { field, message } of problem.fields) {
        setError(field as keyof Values, { message });
      }
      setFailure(problem.form);
    }
  });

  const changeAvatar = async (file: File | undefined) => {
    if (!file) return;
    setAvatarError(undefined);
    setNotice('Обрабатываем фото…');
    try {
      await save({ avatarPhotoId: await processedAvatar(file) });
    } catch (error) {
      setNotice(undefined);
      setAvatarError(uploadError(error));
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Avatar user={me} size={64} />
        <label className="flex flex-col gap-1 text-sm font-medium">
          Аватар
          <input
            type="file"
            data-testid="avatar-input"
            accept="image/jpeg,image/png,image/heic,.heic"
            onChange={(event) => void changeAvatar(event.target.files?.[0])}
          />
        </label>
      </div>
      {avatarError && (
        <p role="alert" className="text-sm text-red-700">
          {avatarError}
        </p>
      )}
      <Field label="Имя" error={formState.errors.name?.message} {...register('name')} />
      <Field label="О себе" multiline error={formState.errors.bio?.message} {...register('bio')} />
      <label className="flex min-h-10 items-center gap-3">
        <input type="checkbox" className="size-5" {...register('isPrivate')} />
        <span>Закрытый аккаунт: посты видят только одобренные подписчики</span>
      </label>
      {failure && (
        <p role="alert" className="text-sm text-red-700">
          {failure}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-green-800">
          {notice}
        </p>
      )}
      <Button type="submit" disabled={formState.isSubmitting}>
        Сохранить
      </Button>
    </form>
  );
};
