import { photoSizeParam, photoStatusSchema, photoUploadQuery } from '@app/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class PhotoStatusDto extends createZodDto(photoStatusSchema) {}
export class PhotoUploadQuery extends createZodDto(photoUploadQuery) {}
export class PhotoIdParams extends createZodDto(z.strictObject({ id: z.uuid() })) {}
export class PhotoSizeParams extends createZodDto(
  z.strictObject({ id: z.uuid(), size: photoSizeParam }),
) {}
