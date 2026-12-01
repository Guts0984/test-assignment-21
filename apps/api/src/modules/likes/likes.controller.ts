import { likeStateSchema } from '@app/shared';
import { Controller, Delete, Param, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { notFound } from '../../common/http/fail';
import { RateLimit } from '../../common/rate-limit/rate-limit.guard';
import { PostIdParams } from '../posts/dto/posts.dto';
import { LikesService } from './likes.service';

class LikeStateDto extends createZodDto(likeStateSchema) {}

@ApiTags('likes')
@Controller('api/posts/:id/like')
export class LikesController {
  constructor(private readonly likes: LikesService) {}

  private async set(viewer: number, postId: string, liked: boolean) {
    const state = await this.likes.set(viewer, postId, liked);
    if (!state) throw notFound();
    return state;
  }

  @RateLimit('likes')
  @Put()
  @ZodResponse({ status: 200, type: LikeStateDto })
  like(@CurrentUser() me: number, @Param() { id }: PostIdParams) {
    return this.set(me, id, true);
  }

  @RateLimit('likes')
  @Delete()
  @ZodResponse({ status: 200, type: LikeStateDto })
  unlike(@CurrentUser() me: number, @Param() { id }: PostIdParams) {
    return this.set(me, id, false);
  }
}
