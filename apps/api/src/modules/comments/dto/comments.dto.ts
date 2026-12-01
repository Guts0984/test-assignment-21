import { commentPageSchema, commentSchema, createCommentSchema } from '@app/shared';
import { createZodDto } from 'nestjs-zod';

export class CreateCommentDto extends createZodDto(createCommentSchema) {}
export class CommentDto extends createZodDto(commentSchema) {}
export class CommentPageDto extends createZodDto(commentPageSchema) {}
