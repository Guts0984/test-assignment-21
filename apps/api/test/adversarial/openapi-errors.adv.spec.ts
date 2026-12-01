import { ERROR_CODES } from '@app/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, type TestApp } from '../attacker/app';
import { client } from '../attacker/client';

let app: TestApp;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('OpenAPI', () => {
  it('every operation declares the error schema', async () => {
    const reply = await client({ port: app.port }).get('/docs-json');
    expect(reply.status).toBe(200);
    const document = reply.body;
    expect(document.components.schemas.ErrorBody.properties.error.properties.code.enum).toEqual(
      ERROR_CODES,
    );
    const operations = Object.values(document.paths).flatMap(
      (item) => Object.values(item as Record<string, any>), // eslint-disable-line @typescript-eslint/no-explicit-any
    );
    expect(operations.length).toBeGreaterThan(10);
    for (const operation of operations) {
      expect(operation.responses.default.content['application/json'].schema.$ref).toBe(
        '#/components/schemas/ErrorBody',
      );
      const success = Object.keys(operation.responses).filter((s) => s.startsWith('2'));
      expect(success, operation.operationId).toHaveLength(1);
      expect(operation.responses[success[0]!].content, operation.operationId).toBeDefined();
    }
  });

  it('serves the Swagger UI at /docs', async () => {
    const reply = await client({ port: app.port }).get('/docs');
    expect(reply.status).toBe(200);
    expect(reply.body).toContain('swagger-ui');
  });
});
