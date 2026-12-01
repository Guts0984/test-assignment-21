import { exportDownloadQuery, exportListSchema, exportSchema } from '@app/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class ExportDto extends createZodDto(exportSchema) {}
export class ExportListDto extends createZodDto(exportListSchema) {}
export class ExportDownloadQuery extends createZodDto(exportDownloadQuery) {}
export class ExportIdParams extends createZodDto(z.strictObject({ id: z.uuid() })) {}
