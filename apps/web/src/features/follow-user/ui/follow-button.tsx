'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, unwrap, type Profile } from '@/shared/api';
import { Button } from '@/shared/ui';

const LABEL = {
  none: 'Подписаться',
  requested: 'Отменить заявку',
  following: 'Отписаться',
} as const;

/** After the relation changes, lists that depend on it are loaded afresh. */
const useRelationChange = (change: () => Promise<unknown>) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      client.removeQueries({ queryKey: ['feed'] });
      client.removeQueries({ queryKey: ['feed-new'] });
      await Promise.all(
        [['profile'], ['profile-posts'], ['blocks']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    },
  });
};

export const FollowButton = ({ profile }: { readonly profile: Profile }) => {
  const params = { params: { path: { id: String(profile.id) } } };
  const follow = useRelationChange(() =>
    unwrap(
      profile.followState === 'none'
        ? api.PUT('/api/users/{id}/follow', params)
        : api.DELETE('/api/users/{id}/follow', params),
    ),
  );
  return (
    <Button
      data-testid="follow-button"
      variant={profile.followState === 'none' ? 'primary' : 'secondary'}
      disabled={follow.isPending}
      onClick={() => {
        follow.mutate();
      }}
    >
      {LABEL[profile.followState]}
    </Button>
  );
};

export const BlockButton = ({ userId }: { readonly userId: number }) => {
  const block = useRelationChange(() =>
    unwrap(api.PUT('/api/users/{id}/block', { params: { path: { id: String(userId) } } })),
  );
  return (
    <Button
      data-testid="block-button"
      variant="danger"
      disabled={block.isPending}
      onClick={() => {
        block.mutate();
      }}
    >
      Заблокировать
    </Button>
  );
};
