import type { RedisHandle } from '@app/db';
import { userRoom, type RealtimeEvent, type RealtimePayload } from '@app/shared';
import { Inject, type OnModuleDestroy } from '@nestjs/common';
import {
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
  type OnGatewayInit,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { Env } from '../../config/env.schema';
import { ENV, REDIS } from '../../infra/tokens';
import { ACCESS_COOKIE } from '../auth/domain/cookies';
import { verifyAccessToken } from '../auth/domain/tokens';
import { readCookie } from './domain/handshake';

const STATUS_EVERY_MS = 500;

type SessionData = { userId: number; expiresAtMs: number };

/**
 * Rooms are chosen by the server from the verified cookie. Clients send nothing: there are no
 * message handlers, so there is no way to ask for somebody else's room.
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy {
  @WebSocketServer() private readonly server!: Server;
  private watch: NodeJS.Timeout | undefined;
  private degraded = false;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(REDIS) private readonly redis: RedisHandle,
  ) {}

  afterInit(server: Server) {
    server.use((socket, next) => {
      const token = readCookie(socket.handshake.headers.cookie, ACCESS_COOKIE);
      void verifyAccessToken(this.env.JWT_ACCESS_SECRET, token ?? '').then((session) => {
        if (!session) {
          next(new Error('UNAUTHENTICATED'));
          return;
        }
        Object.assign(socket.data as object, {
          userId: session.userId,
          expiresAtMs: session.expiresAtMs,
        } satisfies SessionData);
        next();
      });
    });
    this.degraded = this.redis.client.status !== 'ready';
    this.watch = setInterval(() => {
      const degraded = this.redis.client.status !== 'ready';
      if (degraded === this.degraded) return;
      this.degraded = degraded;
      // Only this copy's own sockets: the others hear it from their own copy.
      server.local.emit('realtime.status', { degraded });
    }, STATUS_EVERY_MS);
  }

  async handleConnection(socket: Socket) {
    const { userId, expiresAtMs } = socket.data as SessionData;
    // A socket must not outlive the session that opened it.
    const expiry = setTimeout(() => socket.disconnect(true), expiresAtMs - Date.now());
    socket.on('disconnect', () => {
      clearTimeout(expiry);
    });
    await socket.join(userRoom(userId));
    socket.emit('realtime.status', { degraded: this.degraded });
  }

  /** Reaches the user's sockets on every copy. */
  toUser<E extends RealtimeEvent>(userId: number, event: E, payload: RealtimePayload<E>) {
    this.server.to(userRoom(userId)).emit(event, payload);
  }

  onModuleDestroy() {
    clearInterval(this.watch);
  }
}
