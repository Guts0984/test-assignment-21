import { io, type Socket } from 'socket.io-client';
import type { TestApp } from './app';
import type { Client } from './client';
import { pollUntil } from './race';

export type Received = { readonly event: string; readonly payload: any; readonly at: number }; // eslint-disable-line @typescript-eslint/no-explicit-any

const open = (app: TestApp, headers: Record<string, string>): Socket =>
  io(`http://127.0.0.1:${app.port}`, {
    path: '/socket.io',
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: headers,
  });

const cookieOf = (who: Client) => [...who.cookies].map(([k, v]) => `${k}=${v}`).join('; ');

/** How the server answered a connection attempt. */
export const attempt = (app: TestApp, headers: Record<string, string>) =>
  new Promise<'connected' | 'refused'>((resolve) => {
    const socket = open(app, headers);
    const settle = (outcome: 'connected' | 'refused') => {
      socket.close();
      resolve(outcome);
    };
    socket.on('connect', () => {
      settle('connected');
    });
    socket.on('connect_error', () => {
      settle('refused');
    });
  });

/** A connected socket that records everything it is sent. */
export const listen = async (app: TestApp, who: Client) => {
  const socket = open(app, { cookie: cookieOf(who) });
  const received: Received[] = [];
  socket.onAny((event: string, payload: unknown) => {
    received.push({ event, payload, at: Date.now() });
  });
  await pollUntil(
    async () => received.some((r) => r.event === 'realtime.status'),
    5_000,
    'socket ready',
  );
  return {
    socket,
    received,
    of: (event: string) => received.filter((r) => r.event === event),
    next: (event: string, timeoutMs = 10_000) =>
      pollUntil(async () => received.find((r) => r.event === event), timeoutMs, event),
    cookie: cookieOf(who),
  };
};
