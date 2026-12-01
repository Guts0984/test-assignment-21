import type { Storage } from '@app/db';
import { variantKey, type PhotoWidth } from '@app/shared';
import { Controller, Get, Inject, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser } from '../../common/auth/context';
import { fail, notFound } from '../../common/http/fail';
import { sendObject } from '../../common/http/send-object';
import { RateLimit } from '../../common/rate-limit/rate-limit.guard';
import type { Env } from '../../config/env.schema';
import { ENV, STORAGE } from '../../infra/tokens';
import { PhotoIdParams, PhotoSizeParams, PhotoStatusDto, PhotoUploadQuery } from './dto/media.dto';
import { MediaService } from './media.service';

/** Post photos are rechecked after a second, so a lost permission takes effect at once. */
const CACHE = {
  post: 'private, max-age=1, must-revalidate',
  avatar: 'private, max-age=60, must-revalidate',
} as const;

@ApiTags('media')
@Controller('api')
export class MediaController {
  constructor(
    private readonly media: MediaService,
    @Inject(ENV) private readonly env: Env,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  /** The body is the file itself, streamed to storage as it arrives. */
  @RateLimit('uploads')
  @Post('photos')
  @ApiConsumes('image/jpeg', 'image/png', 'image/heic')
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ZodResponse({ status: 202, type: PhotoStatusDto })
  async upload(
    @CurrentUser() me: number,
    @Query() { purpose }: PhotoUploadQuery,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const length = Number(request.headers['content-length']);
    const refuse = (error: Error) => {
      // The rest of the body is read and dropped, so the client receives the answer.
      request.resume();
      response.setHeader('Connection', 'close');
      return error;
    };
    if (!Number.isSafeInteger(length) || length <= 0) {
      throw refuse(fail('MALFORMED_REQUEST', 'Send the file with a Content-Length'));
    }
    if (length > this.env.UPLOAD_MAX_BYTES) {
      throw refuse(fail('PAYLOAD_TOO_LARGE', 'The photo is larger than 10 MB'));
    }
    const chunks = request.iterator({ destroyOnReturn: false });
    const result = await this.media.upload(me, purpose, chunks, length);
    if (!result.ok) {
      throw refuse(fail('UNSUPPORTED_MEDIA_TYPE', 'Only JPEG, PNG and HEIC photos are accepted'));
    }
    return result.value;
  }

  @Get('photos/:id')
  @ZodResponse({ status: 200, type: PhotoStatusDto })
  async status(@CurrentUser() me: number, @Param() { id }: PhotoIdParams) {
    const photo = await this.media.status(me, id);
    if (!photo) throw notFound();
    return photo;
  }

  @Get('media/photos/:id/:size')
  @ApiProduces('image/webp')
  @ApiResponse({ status: 200, schema: { type: 'string', format: 'binary' } })
  async file(
    @CurrentUser() viewer: number,
    @Param() { id, size }: PhotoSizeParams,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    // Checked on every request, also for a revalidation that ends in 304.
    const photo = await this.media.viewable(viewer, id);
    if (!photo) throw notFound();
    const etag = `"${id}-${size}"`;
    response.setHeader('Cache-Control', CACHE[photo.purpose]);
    response.setHeader('ETag', etag);
    response.setHeader('Vary', 'Cookie');
    if (request.headers['if-none-match'] === etag) {
      response.status(304).end();
      return;
    }
    response.setHeader('Content-Type', 'image/webp');
    await sendObject(
      response,
      { env: this.env, storage: this.storage },
      variantKey(id, Number(size) as PhotoWidth),
    );
  }
}
