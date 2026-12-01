import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { readCursor } from '../../common/cursor';
import { fail, notFound } from '../../common/http/fail';
import { RateLimit } from '../../common/rate-limit/rate-limit.guard';
import { StatusDto } from '../auth/dto/auth.dto';
import { UsernameParams } from '../profiles/dto/profiles.dto';
import {
  CreatePostDto,
  PostCardDto,
  PostIdParams,
  PostPageDto,
  PostPageQuery,
} from './dto/posts.dto';
import { PostsService } from './posts.service';

@ApiTags('posts')
@Controller('api')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @RateLimit('posts')
  @Post('posts')
  @ZodResponse({ status: 201, type: PostCardDto })
  async create(@CurrentUser() me: number, @Body() body: CreatePostDto) {
    const result = await this.posts.create(me, body);
    if (!result.ok) {
      throw fail('VALIDATION_FAILED', 'A photo is not available', [
        { path: 'photoIds', message: 'Upload the photo again' },
      ]);
    }
    return result.value;
  }

  @Get('posts/:id')
  @ZodResponse({ status: 200, type: PostCardDto })
  async find(@CurrentUser() viewer: number, @Param() { id }: PostIdParams) {
    const card = await this.posts.find(viewer, id);
    if (!card) throw notFound();
    return card;
  }

  @Delete('posts/:id')
  @ZodResponse({ status: 200, type: StatusDto })
  async delete(@CurrentUser() me: number, @Param() { id }: PostIdParams) {
    if (!(await this.posts.delete(me, id))) throw notFound();
    return { status: 'ok' as const };
  }

  @Get('users/:username/posts')
  @ZodResponse({ status: 200, type: PostPageDto })
  async ofProfile(
    @CurrentUser() viewer: number,
    @Param() { username }: UsernameParams,
    @Query() { cursor, limit }: PostPageQuery,
  ) {
    const page = await this.posts.ofProfile(viewer, username, readCursor(cursor), limit);
    if (!page) throw notFound();
    return page;
  }
}
