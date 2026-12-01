import { Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { fail, notFound } from '../../common/http/fail';
import { IdCursorQuery, UserIdParams } from '../../common/params.dto';
import { RateLimit } from '../../common/rate-limit/rate-limit.guard';
import { StatusDto } from '../auth/dto/auth.dto';
import { FollowResultDto, UserListDto } from './dto/graph.dto';
import { GraphService } from './graph.service';
import type { RelationError } from './repo/graph.repo';

const relationFailure = (error: RelationError) =>
  error === 'self' ? fail('VALIDATION_FAILED', 'You cannot do this to yourself') : notFound();

const done = { status: 'ok' as const };

@ApiTags('graph')
@Controller('api')
export class GraphController {
  constructor(private readonly graph: GraphService) {}

  @RateLimit('follows')
  @Put('users/:id/follow')
  @ZodResponse({ status: 200, type: FollowResultDto })
  async follow(@CurrentUser() me: number, @Param() { id }: UserIdParams) {
    const result = await this.graph.follow(me, id);
    if (!result.ok) throw relationFailure(result.error);
    return { followState: result.value };
  }

  @RateLimit('follows')
  @Delete('users/:id/follow')
  @ZodResponse({ status: 200, type: FollowResultDto })
  async unfollow(@CurrentUser() me: number, @Param() { id }: UserIdParams) {
    await this.graph.unfollow(me, id);
    return { followState: 'none' as const };
  }

  @RateLimit('follows')
  @Put('users/:id/block')
  @ZodResponse({ status: 200, type: StatusDto })
  async block(@CurrentUser() me: number, @Param() { id }: UserIdParams) {
    const result = await this.graph.block(me, id);
    if (!result.ok) throw relationFailure(result.error);
    return done;
  }

  @RateLimit('follows')
  @Delete('users/:id/block')
  @ZodResponse({ status: 200, type: StatusDto })
  async unblock(@CurrentUser() me: number, @Param() { id }: UserIdParams) {
    await this.graph.unblock(me, id);
    return done;
  }

  @Get('me/blocks')
  @ZodResponse({ status: 200, type: UserListDto })
  blocked(@CurrentUser() me: number, @Query() { cursor, limit }: IdCursorQuery) {
    return this.graph.blocked(me, cursor, limit);
  }

  @Get('me/follow-requests')
  @ZodResponse({ status: 200, type: UserListDto })
  requests(@CurrentUser() me: number, @Query() { cursor, limit }: IdCursorQuery) {
    return this.graph.requests(me, cursor, limit);
  }

  @RateLimit('follows')
  @Post('me/follow-requests/:id/accept')
  @ZodResponse({ status: 200, type: StatusDto })
  async accept(@CurrentUser() me: number, @Param() { id }: UserIdParams) {
    if (!(await this.graph.accept(me, id))) throw notFound();
    return done;
  }

  @RateLimit('follows')
  @Delete('me/follow-requests/:id')
  @ZodResponse({ status: 200, type: StatusDto })
  async reject(@CurrentUser() me: number, @Param() { id }: UserIdParams) {
    if (!(await this.graph.reject(me, id))) throw notFound();
    return done;
  }
}
