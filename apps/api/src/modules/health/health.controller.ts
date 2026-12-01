import type { Db } from '@app/db';
import { statusOk } from '@app/shared';
import { Controller, Get, Inject } from '@nestjs/common';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Public } from '../../common/auth/context';
import { DB } from '../../infra/tokens';

class HealthDto extends createZodDto(statusOk) {}

/** Without Postgres nothing works, so a copy that cannot reach it is not healthy. */
@Controller('api/health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Public()
  @Get()
  @ZodResponse({ status: 200, type: HealthDto })
  async check() {
    await this.db.pool.query('SELECT 1');
    return { status: 'ok' as const };
  }
}
