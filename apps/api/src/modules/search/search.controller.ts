import { searchQuerySchema, searchResultSchema } from '@app/shared';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { RateLimit } from '../../common/rate-limit/rate-limit.guard';
import { SearchService } from './search.service';

class SearchQuery extends createZodDto(searchQuerySchema) {}
class SearchResultDto extends createZodDto(searchResultSchema) {}

@ApiTags('search')
@Controller('api/search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @RateLimit('search')
  @Get('users')
  @ZodResponse({ status: 200, type: SearchResultDto })
  users(@CurrentUser() viewer: number, @Query() { q }: SearchQuery) {
    return this.search.users(viewer, q);
  }
}
