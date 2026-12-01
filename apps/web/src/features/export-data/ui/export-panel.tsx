'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, unwrap, type ExportInfo } from '@/shared/api';
import { countOf, errorText, formatDate } from '@/shared/lib';
import { Button } from '@/shared/ui';

const key = ['exports'] as const;
const STATUS = {
  pending: 'В очереди',
  running: 'Собирается',
  ready: 'Готов',
  failed: 'Не получилось',
} as const;

const active = (item: ExportInfo) => item.status === 'pending' || item.status === 'running';

export const ExportPanel = () => {
  const client = useQueryClient();
  const list = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/exports')),
    // Often while one is being built; otherwise often enough to renew the short-lived link.
    refetchInterval: (query) => (query.state.data?.items.some(active) ? 1500 : 60_000),
  });
  const request = useMutation({
    mutationFn: () => unwrap(api.POST('/api/exports')),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  return (
    <section aria-label="Мои данные" className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Мои данные</h2>
      <p className="text-sm text-neutral-600">
        Архив со всеми вашими постами, фото, комментариями и лайками.
      </p>
      <Button
        disabled={request.isPending || list.data?.items.some(active)}
        onClick={() => {
          request.mutate();
        }}
      >
        Собрать архив
      </Button>
      {request.error instanceof ApiError && (
        <p role="alert" className="text-sm text-red-700">
          {errorText(request.error.code)}
        </p>
      )}
      <ul>
        {list.data?.items.map((item) => (
          <li key={item.id} data-testid="export" className="flex justify-between gap-3 py-2">
            <span className="text-sm">
              {formatDate(item.createdAt)} — {STATUS[item.status]}
              {item.sizeBytes !== null &&
                `, ${countOf(Math.ceil(item.sizeBytes / 1024), ['КБ', 'КБ', 'КБ'])}`}
            </span>
            {item.downloadUrl && (
              <a href={item.downloadUrl} className="text-sm underline" download>
                Скачать
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
