import { expect, request, type APIRequestContext, type BrowserContext } from '@playwright/test';
import { randomBytes } from 'node:crypto';

const PASSWORD = 'e2e-password-123';

export type Person = {
  readonly id: number;
  readonly name: string;
  readonly username: string;
  readonly publish: (text: string) => Promise<string>;
  readonly follow: (other: Person) => Promise<void>;
  readonly block: (other: Person) => Promise<void>;
  readonly like: (postId: string) => Promise<void>;
  /** Makes a browser context this person's. */
  readonly signIn: (context: BrowserContext) => Promise<void>;
  readonly dispose: () => Promise<void>;
};

const ok = async (api: APIRequestContext, method: 'post' | 'put', path: string, data?: unknown) => {
  const response = await api[method](path, data === undefined ? {} : { data });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
  return (await response.json()) as Record<string, unknown>;
};

/** A fresh person, created and driven through the API: only the journey itself uses the UI. */
export const newPerson = async (baseURL: string, name: string): Promise<Person> => {
  const tag = randomBytes(5).toString('hex');
  const credentials = { email: `${tag}@e2e.example.com`, password: PASSWORD };
  const username = `e2e_${tag}`;
  const api = await request.newContext({ baseURL });
  await ok(api, 'post', '/api/auth/register', { ...credentials, username, name });
  const me = await ok(api, 'post', '/api/auth/login', credentials);
  return {
    id: me['id'] as number,
    name,
    username,
    publish: async (text) => (await ok(api, 'post', '/api/posts', { text }))['id'] as string,
    follow: async (other) => {
      await ok(api, 'put', `/api/users/${other.id}/follow`);
    },
    block: async (other) => {
      await ok(api, 'put', `/api/users/${other.id}/block`);
    },
    like: async (postId) => {
      await ok(api, 'put', `/api/posts/${postId}/like`);
    },
    signIn: async (context) => {
      await ok(context.request, 'post', '/api/auth/login', credentials);
    },
    dispose: () => api.dispose(),
  };
};
