import type { RedisHandle } from '@app/db';
import { socketAdapterKey, userRoom, type RealtimeEvent, type RealtimePayload } from '@app/shared';
import { Emitter } from '@socket.io/redis-emitter';

/**
 * Sends socket messages through Redis to whichever API copy holds the socket. While Redis is
 * away the message is dropped: clients are told realtime is degraded and poll instead.
 */
export const createEmitter = (redis: RedisHandle, keyPrefix: string) => {
  const publisher = {
    publish: (channel: string, message: string | Buffer) => {
      void redis.attempt((client) => client.publish(channel, message));
    },
  };
  const emitter = new Emitter(publisher, { key: socketAdapterKey(keyPrefix) });
  return <E extends RealtimeEvent>(
    userIds: readonly number[],
    event: E,
    payload: RealtimePayload<E>,
  ): void => {
    if (userIds.length === 0 || redis.client.status !== 'ready') return;
    emitter.to(userIds.map(userRoom)).emit(event, payload);
  };
};

export type Emit = ReturnType<typeof createEmitter>;
