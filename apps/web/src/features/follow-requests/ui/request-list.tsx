'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserRow } from '@/entities/user';
import { api, unwrap } from '@/shared/api';
import { Button } from '@/shared/ui';

const key = ['follow-requests'] as const;

export const FollowRequests = () => {
  const client = useQueryClient();
  const list = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/me/follow-requests', {
          params: { query: pageParam ? { cursor: pageParam } : {} },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const decide = useMutation({
    mutationFn: ({ id, accept }: { id: number; accept: boolean }) => {
      const params = { params: { path: { id: String(id) } } };
      return unwrap(
        accept
          ? api.POST('/api/me/follow-requests/{id}/accept', params)
          : api.DELETE('/api/me/follow-requests/{id}', params),
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const people = list.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section aria-label="Follow requests">
      <h2 className="mb-2 text-lg font-semibold">Follow requests</h2>
      {people.length === 0 && <p className="text-neutral-600">No requests</p>}
      {people.map((user) => (
        <div key={user.id} data-testid="follow-request">
          <UserRow user={user}>
            <Button
              onClick={() => {
                decide.mutate({ id: user.id, accept: true });
              }}
            >
              Accept
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                decide.mutate({ id: user.id, accept: false });
              }}
            >
              Decline
            </Button>
          </UserRow>
        </div>
      ))}
      {list.hasNextPage && (
        <Button variant="secondary" onClick={() => void list.fetchNextPage()}>
          Show more
        </Button>
      )}
    </section>
  );
};
