import type { Storage } from '@app/db';
import { Controller, Get, HttpCode, Inject, Param, Post, Query, Res } from '@nestjs/common';
import { ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { fail, notFound } from '../../common/http/fail';
import { sendObject } from '../../common/http/send-object';
import { RateLimit } from '../../common/rate-limit/rate-limit.guard';
import type { Env } from '../../config/env.schema';
import { ENV, STORAGE } from '../../infra/tokens';
import { ExportDownloadQuery, ExportDto, ExportIdParams, ExportListDto } from './dto/exports.dto';
import { ExportsService } from './exports.service';

@ApiTags('exports')
@Controller('api/exports')
export class ExportsController {
  constructor(
    private readonly exports: ExportsService,
    @Inject(ENV) private readonly env: Env,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  @RateLimit('exports')
  @Post()
  @HttpCode(202)
  @ZodResponse({ status: 202, type: ExportDto })
  async request(@CurrentUser() me: number) {
    const created = await this.exports.request(me);
    // The active export finished between the two statements: asking again works.
    if (!created) throw fail('CONFLICT', 'Try again');
    return created;
  }

  @Get()
  @ZodResponse({ status: 200, type: ExportListDto })
  list(@CurrentUser() me: number) {
    return this.exports.list(me);
  }

  @Get(':id/download')
  @ApiProduces('application/zip')
  @ApiResponse({ status: 200, schema: { type: 'string', format: 'binary' } })
  async download(
    @CurrentUser() me: number,
    @Param() { id }: ExportIdParams,
    @Query() { expires, signature }: ExportDownloadQuery,
    @Res() response: Response,
  ) {
    const key = await this.exports.open(me, id, Number(expires), signature);
    // Foreign, forged, expired and unknown all look the same.
    if (!key) throw notFound();
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader('Content-Disposition', 'attachment; filename="my-data.zip"');
    await sendObject(response, { env: this.env, storage: this.storage }, key);
  }
}
