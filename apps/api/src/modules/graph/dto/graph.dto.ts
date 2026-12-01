import { followResultSchema, userListSchema } from '@app/shared';
import { createZodDto } from 'nestjs-zod';

export class FollowResultDto extends createZodDto(followResultSchema) {}
export class UserListDto extends createZodDto(userListSchema) {}
