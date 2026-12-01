import { errorBodySchema } from '@app/shared';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { z } from 'zod';

const METHODS = ['get', 'put', 'post', 'delete', 'patch'] as const;
type Schemas = NonNullable<NonNullable<OpenAPIObject['components']>['schemas']>;

/** Declares the one error format on every operation. */
const withErrors = (document: OpenAPIObject): OpenAPIObject => {
  const errorSchema = z.toJSONSchema(errorBodySchema, { target: 'openapi-3.0' }) as Schemas[string];
  const response = {
    description: 'Any failure. `error.code` is stable; see the ErrorBody schema.',
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorBody' } } },
  };
  const paths = Object.fromEntries(
    Object.entries(document.paths).map(([path, item]) => [
      path,
      {
        ...item,
        ...Object.fromEntries(
          METHODS.flatMap((method) => {
            const operation = item[method];
            return operation
              ? [
                  [
                    method,
                    { ...operation, responses: { ...operation.responses, default: response } },
                  ],
                ]
              : [];
          }),
        ),
      },
    ]),
  );
  return {
    ...document,
    paths,
    components: {
      ...document.components,
      schemas: { ...document.components?.schemas, ErrorBody: errorSchema },
    },
  };
};

export const buildOpenApi = (app: INestApplication): OpenAPIObject => {
  const config = new DocumentBuilder()
    .setTitle('Social feed API')
    .setVersion('1')
    .addCookieAuth('at')
    .addSecurityRequirements('cookie')
    .build();
  return withErrors(cleanupOpenApiDoc(SwaggerModule.createDocument(app, config)));
};
