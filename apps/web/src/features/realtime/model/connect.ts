import { SOCKET_PATH } from '@app/shared/limits';
import type { QueryClient } from '@tanstack/react-query';
import { feedKey, removeEverywhere, updatePost, type Pages } from '@/entities/post';
import { likeMutationKey } from '@/features/like-post/@x/realtime';
import { refreshSession } from '@/shared/api';
import { realtimeStatus } from './status';
import { syncPostState } from './sync-state';

export const newPostsKey = ['feed-new'] as const;

const feedPosts = (client: QueryClient) =>
  client.getQueryData<Pages>(feedKey)?.pages.flatMap((page) => page.items) ?? [];

const invalidate = (client: QueryClient, queryKey: readonly string[]) => {
  void client.invalidateQueries({ queryKey });
};

/** Messages are hints: each one makes the screen ask the API again. */
export const connectRealtime = async (client: QueryClient): Promise<() => void> => {
  // Loaded after the first paint, outside the feed's initial JavaScript.
  const { io } = await import('socket.io-client');
  const socket = io({ path: SOCKET_PATH, transports: ['websocket'] });
  const mark = (status: 'connecting' | 'live' | 'degraded') => {
    realtimeStatus.set(status);
    document.documentElement.dataset['socket'] = status === 'live' ? 'connected' : status;
  };
  const catchUp = () => {
    invalidate(client, newPostsKey);
    invalidate(client, ['notifications']);
  };
  const reconnectSignedIn = async () => {
    if (await refreshSession()) socket.connect();
  };

  socket.on('realtime.status', ({ degraded }: { degraded: boolean }) => {
    mark(degraded ? 'degraded' : 'live');
    // Whatever was missed while away is fetched now.
    catchUp();
  });
  socket.on('disconnect', (reason) => {
    mark('connecting');
    // The server closes the socket when the session behind it expires.
    if (reason === 'io server disconnect') void reconnectSignedIn();
  });
  socket.on('connect_error', (error) => {
    mark('connecting');
    if (error.message === 'UNAUTHENTICATED') {
      setTimeout(() => void reconnectSignedIn(), 2000);
    }
  });
  socket.on('feed.new', () => {
    invalidate(client, newPostsKey);
  });
  socket.on('feed.stale', ({ authorId }: { authorId: number }) => {
    const ids = feedPosts(client)
      .filter((post) => post.author.id === authorId)
      .map((post) => post.id);
    void syncPostState(client, ids);
    invalidate(client, newPostsKey);
    invalidate(client, ['profile']);
    invalidate(client, ['notifications']);
  });
  socket.on('post.removed', ({ postId }: { postId: string }) => {
    removeEverywhere(client, new Set([postId]));
    invalidate(client, newPostsKey);
  });
  socket.on(
    'like.changed',
    ({ postId, liked, likeCount }: { postId: string; liked: boolean; likeCount: number }) => {
      // While this tab's own taps are on their way, this describes an earlier one.
      if (client.isMutating({ mutationKey: likeMutationKey(postId) }) > 0) return;
      updatePost(client, postId, (post) => ({ ...post, likedByMe: liked, likeCount }));
    },
  );
  socket.on('notifications.changed', () => {
    invalidate(client, ['notifications']);
  });
  socket.on('photo.updated', ({ photoId }: { photoId: string }) => {
    invalidate(client, ['photo', photoId]);
  });
  socket.on('export.updated', () => {
    invalidate(client, ['exports']);
  });

  return () => {
    socket.removeAllListeners();
    socket.disconnect();
    mark('connecting');
  };
};
