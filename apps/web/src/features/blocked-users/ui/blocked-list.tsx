'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/shared/api';
import { Button } from '@/shared/ui';

const key = ['blocks'] as const;

export const BlockedUsers = () => {
  const client = useQueryClient();
  const list = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/me/blocks', { params: { query: pageParam ? { cursor: pageParam } : {} } }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const unblock = useMutation({
    mutationFn: (id: number) =>
      unwrap(api.DELETE('/api/users/{id}/block', { params: { path: { id: String(id) } } })),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const people = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section aria-label="Заблокированные">
      <h2 className="mb-2 text-lg font-semibold">Заблокированные</h2>
      {people.length === 0 && <p className="text-neutral-600">Никого</p>}
      {people.map((user) => (
        <div key={user.id}>
          {/* A blocked profile cannot be opened, so the row is not a link. */}
          <div className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1 truncate">
              {user.name} <span className="text-neutral-500">@{user.username}</span>
            </span>
            <Button
              variant="secondary"
              onClick={() => {
                unblock.mutate(user.id);
              }}
            >
              Разблокировать
            </Button>
          </div>
        </div>
      ))}
      {list.hasNextPage && (
        <Button variant="secondary" onClick={() => void list.fetchNextPage()}>
          Показать ещё
        </Button>
      )}
    </section>
  );
};
