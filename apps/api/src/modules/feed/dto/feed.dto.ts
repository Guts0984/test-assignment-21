import { newPostsQuery, newPostsSchema, postStateRequest, postStateSchema } from '@app/shared';
import { createZodDto } from 'nestjs-zod';

export class NewPostsQuery extends createZodDto(newPostsQuery) {}
export class NewPostsDto extends createZodDto(newPostsSchema) {}
export class PostStateRequestDto extends createZodDto(postStateRequest) {}
export class PostStateDto extends createZodDto(postStateSchema) {}
