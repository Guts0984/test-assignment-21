import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { readCursor } from '../../common/cursor';
import { notFound } from '../../common/http/fail';
import { RateLimit } from '../../common/rate-limit/rate-limit.guard';
import { PostIdParams, PostPageQuery } from '../posts/dto/posts.dto';
import { CommentsService } from './comments.service';
import { CommentDto, CommentPageDto, CreateCommentDto } from './dto/comments.dto';

@ApiTags('comments')
@Controller('api/posts/:id/comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get()
  @ZodResponse({ status: 200, type: CommentPageDto })
  async page(
    @CurrentUser() viewer: number,
    @Param() { id }: PostIdParams,
    @Query() { cursor, limit }: PostPageQuery,
  ) {
    const page = await this.comments.page(viewer, id, readCursor(cursor), limit);
    if (!page) throw notFound();
    return page;
  }

  @RateLimit('comments')
  @Post()
  @ZodResponse({ status: 201, type: CommentDto })
  async add(
    @CurrentUser() me: number,
    @Param() { id }: PostIdParams,
    @Body() { text }: CreateCommentDto,
  ) {
    const comment = await this.comments.add(me, id, text);
    if (!comment) throw notFound();
    return comment;
  }
}
