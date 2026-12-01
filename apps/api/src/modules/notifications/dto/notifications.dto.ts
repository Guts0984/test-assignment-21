import {
  markReadSchema,
  notificationPageSchema,
  postPageQuery,
  unreadCountSchema,
} from '@app/shared';
import { createZodDto } from 'nestjs-zod';

export class NotificationPageDto extends createZodDto(notificationPageSchema) {}
export class NotificationPageQuery extends createZodDto(postPageQuery) {}
export class UnreadCountDto extends createZodDto(unreadCountSchema) {}
export class MarkReadDto extends createZodDto(markReadSchema) {}
