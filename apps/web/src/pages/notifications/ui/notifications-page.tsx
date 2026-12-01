'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { NotificationItem } from '@/entities/notification';
import { api, unwrap } from '@/shared/api';
import { Button } from '@/shared/ui';

export const NotificationsPage = () => {
  const client = useQueryClient();
  const list = useInfiniteQuery({
    queryKey: ['notifications', 'list'],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/notifications', {
          params: { query: pageParam ? { cursor: pageParam } : {} },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  // What was shown counts as read, up to the moment the list was fetched.
  const unseen = items.filter((item) => item.unread).map((item) => item.id);
  const asOf = list.data?.pages[0]?.asOf;
  const key = unseen.join();
  useEffect(() => {
    if (!key || !asOf) return;
    void unwrap(
      api.POST('/api/notifications/read', { body: { ids: key.split(',').slice(0, 100), asOf } }),
    ).then((count) => {
      client.setQueryData(['notifications', 'unread'], count);
    });
  }, [key, asOf, client]);

  return (
    <div className="py-4">
      <h1 className="mb-2 text-2xl font-bold">Уведомления</h1>
      {items.map((item) => (
        <NotificationItem key={item.id} item={item} />
      ))}
      {list.data && items.length === 0 && (
        <p className="py-8 text-center text-neutral-600">Пока ничего нового</p>
      )}
      {list.hasNextPage && (
        <Button variant="secondary" onClick={() => void list.fetchNextPage()}>
          Показать ещё
        </Button>
      )}
    </div>
  );
};
