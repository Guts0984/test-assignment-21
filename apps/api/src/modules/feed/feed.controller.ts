import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { readCursor } from '../../common/cursor';
import { PostPageDto, PostPageQuery } from '../posts/dto/posts.dto';
import { NewPostsDto, NewPostsQuery, VisibleIdsDto, VisiblePostsDto } from './dto/feed.dto';
import { FeedService } from './feed.service';

@ApiTags('feed')
@Controller('api/feed')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get()
  @ZodResponse({ status: 200, type: PostPageDto })
  page(@CurrentUser() viewer: number, @Query() { cursor, limit }: PostPageQuery) {
    return this.feed.page(viewer, readCursor(cursor), limit);
  }

  @Get('new')
  @ZodResponse({ status: 200, type: NewPostsDto })
  newer(@CurrentUser() viewer: number, @Query() { since }: NewPostsQuery) {
    return this.feed.newer(viewer, since);
  }

  @Post('visible')
  @HttpCode(200)
  @ZodResponse({ status: 200, type: VisibleIdsDto })
  visible(@CurrentUser() viewer: number, @Body() { ids }: VisiblePostsDto) {
    return this.feed.stillVisible(viewer, ids);
  }
}
