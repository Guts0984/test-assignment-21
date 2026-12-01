'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { removeEverywhere } from '@/entities/post';
import { api, unwrap } from '@/shared/api';
import { Button } from '@/shared/ui';

export const DeletePostButton = ({ postId }: { readonly postId: string }) => {
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/posts/{id}', { params: { path: { id: postId } } })),
    onSuccess: () => {
      removeEverywhere(client, new Set([postId]));
    },
  });
  return (
    <Button
      data-testid="delete-post"
      variant={asking ? 'danger' : 'secondary'}
      disabled={remove.isPending}
      onClick={() => {
        if (asking) remove.mutate();
        else setAsking(true);
      }}
      onBlur={() => {
        setAsking(false);
      }}
    >
      {asking ? 'Точно удалить?' : 'Удалить'}
    </Button>
  );
};
