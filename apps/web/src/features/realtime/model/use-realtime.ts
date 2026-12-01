'use client';

import { STATE_POLL_MS } from '@app/shared/limits';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { connectRealtime, newPostsKey } from './connect';
import { onScreen, realtimeStatus } from './status';
import { syncPostState } from './sync-state';

/** Keeps a signed-in screen current: socket hints, plus a regular check of what is shown. */
export const useRealtime = (signedIn: boolean) => {
  const client = useQueryClient();
  useEffect(() => {
    if (!signedIn) return;
    let closed = false;
    let disconnect: (() => void) | undefined;
    void connectRealtime(client).then((close) => {
      if (closed) close();
      else disconnect = close;
    });
    let busy = false;
    const timer = setInterval(() => {
      if (document.hidden) return;
      // Without hints, new posts and notifications have to be asked for.
      if (realtimeStatus.get() !== 'live') {
        void client.invalidateQueries({ queryKey: newPostsKey });
        void client.invalidateQueries({ queryKey: ['notifications'] });
      }
      const ids = onScreen.get();
      if (busy || ids.length === 0) return;
      busy = true;
      void syncPostState(client, ids)
        .catch(() => {
          // The next tick asks again.
        })
        .finally(() => {
          busy = false;
        });
    }, STATE_POLL_MS);
    return () => {
      closed = true;
      clearInterval(timer);
      disconnect?.();
    };
  }, [client, signedIn]);
};
