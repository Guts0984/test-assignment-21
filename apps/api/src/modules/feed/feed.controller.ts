import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { readCursor } from '../../common/cursor';
import { PostPageDto, PostPageQuery } from '../posts/dto/posts.dto';
import { NewPostsDto, NewPostsQuery, PostStateDto, PostStateRequestDto } from './dto/feed.dto';
import { FeedService } from './feed.service';

@ApiTags('feed')
@Controller('api')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get('feed')
  @ZodResponse({ status: 200, type: PostPageDto })
  page(@CurrentUser() viewer: number, @Query() { cursor, limit }: PostPageQuery) {
    return this.feed.page(viewer, readCursor(cursor), limit);
  }

  @Get('feed/new')
  @ZodResponse({ status: 200, type: NewPostsDto })
  newer(@CurrentUser() viewer: number, @Query() { since }: NewPostsQuery) {
    return this.feed.newer(viewer, since);
  }

  /** A read, sent as POST only because the list of ids does not fit a URL. */
  @Post('posts-state')
  @HttpCode(200)
  @ZodResponse({ status: 200, type: PostStateDto })
  states(@CurrentUser() viewer: number, @Body() { ids }: PostStateRequestDto) {
    return this.feed.states(viewer, ids);
  }
}
