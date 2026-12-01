import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { fail } from '../../common/http/fail';
import { decodePosition } from './domain/cursor';
import {
  MarkReadDto,
  NotificationPageDto,
  NotificationPageQuery,
  UnreadCountDto,
} from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

const readPosition = (cursor: string | undefined) => {
  if (cursor === undefined) return undefined;
  const position = decodePosition(cursor);
  if (!position) throw fail('VALIDATION_FAILED', 'Unknown cursor');
  return position;
};

@ApiTags('notifications')
@Controller('api/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ZodResponse({ status: 200, type: NotificationPageDto })
  page(@CurrentUser() me: number, @Query() { cursor, limit }: NotificationPageQuery) {
    return this.notifications.page(me, readPosition(cursor), limit);
  }

  @Get('unread-count')
  @ZodResponse({ status: 200, type: UnreadCountDto })
  unread(@CurrentUser() me: number) {
    return this.notifications.unread(me);
  }

  @Post('read')
  @HttpCode(200)
  @ZodResponse({ status: 200, type: UnreadCountDto })
  read(@CurrentUser() me: number, @Body() { ids, asOf }: MarkReadDto) {
    return this.notifications.read(me, ids, asOf);
  }
}
