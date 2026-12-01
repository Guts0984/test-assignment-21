import { statusOk } from '@app/shared';
import { Controller, Get } from '@nestjs/common';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { Public } from '../../common/auth/context';

class HealthDto extends createZodDto(statusOk) {}

@Controller('api/health')
export class HealthController {
  @Public()
  @Get()
  @ZodResponse({ status: 200, type: HealthDto })
  check() {
    return { status: 'ok' as const };
  }
}
