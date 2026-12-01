import { randomBytes } from 'node:crypto';
import type { TestApp } from './app';
import { client, type Client } from './client';

export const PASSWORD = 'correct-horse-battery';

export const newIdentity = () => {
  const tag = randomBytes(6).toString('hex');
  return {
    email: `${tag}@example.com`,
    username: `u_${tag}`,
    name: `User ${tag}`,
    password: PASSWORD,
  };
};

export type Actor = Client &
  ReturnType<typeof newIdentity> & {
    readonly id: number;
  };

/** A fresh signed-in person, from their own address. */
export const actor = async (app: TestApp, options: { private?: boolean } = {}): Promise<Actor> => {
  const identity = newIdentity();
  const http = client({ port: app.port });
  const registered = await http.post('/api/auth/register', identity);
  if (registered.status !== 202) throw new Error(`register: ${registered.status}`);
  const loggedIn = await http.post('/api/auth/login', {
    email: identity.email,
    password: identity.password,
  });
  if (loggedIn.status !== 200) throw new Error(`login: ${loggedIn.status}`);
  if (options.private) await http.patch('/api/me/profile', { isPrivate: true });
  return { ...http, ...identity, id: loggedIn.body.id as number };
};

export const actors = (app: TestApp, count: number): Promise<Actor[]> =>
  Promise.all(Array.from({ length: count }, () => actor(app)));
