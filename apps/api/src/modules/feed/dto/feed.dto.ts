import { newPostsQuery, newPostsSchema, visiblePostsSchema } from '@app/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class NewPostsQuery extends createZodDto(newPostsQuery) {}
export class NewPostsDto extends createZodDto(newPostsSchema) {}
export class VisiblePostsDto extends createZodDto(visiblePostsSchema) {}
export class VisibleIdsDto extends createZodDto(z.strictObject({ ids: z.array(z.string()) })) {}
