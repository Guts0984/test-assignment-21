import {
  bigId,
  createPostSchema,
  postCardSchema,
  postPageQuery,
  postPageSchema,
} from '@app/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class CreatePostDto extends createZodDto(createPostSchema) {}
export class PostCardDto extends createZodDto(postCardSchema) {}
export class PostPageDto extends createZodDto(postPageSchema) {}
export class PostPageQuery extends createZodDto(postPageQuery) {}
export class PostIdParams extends createZodDto(z.strictObject({ id: bigId })) {}
