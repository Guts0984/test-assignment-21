import { idCursorQuery, userIdParam } from '@app/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class UserIdParams extends createZodDto(z.strictObject({ id: userIdParam })) {}
export class IdCursorQuery extends createZodDto(idCursorQuery) {}
