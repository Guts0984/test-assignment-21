'use client';

import { useEffect } from 'react';
import { usePhotoStatus } from '@/features/upload-photo/@x/create-post';

type Props = {
  readonly id: string;
  readonly onReady: () => void;
  readonly onRemove: () => void;
};

export const Attachment = ({ id, onReady, onRemove }: Props) => {
  const status = usePhotoStatus(id).data?.status ?? 'processing';
  useEffect(() => {
    if (status === 'ready') onReady();
  }, [status, onReady]);
  return (
    <li data-testid="attachment" data-status={status} className="flex flex-col gap-1">
      <div className="grid aspect-square place-items-center overflow-hidden rounded-lg bg-neutral-100 text-xs">
        {status === 'ready' ? (
          <img src={`/api/media/photos/${id}/360`} alt="" className="h-full w-full object-cover" />
        ) : (
          <span>{status === 'failed' ? 'Не получилось' : 'Обработка…'}</span>
        )}
      </div>
      <button type="button" onClick={onRemove} className="min-h-8 text-xs underline">
        Убрать
      </button>
    </li>
  );
};
