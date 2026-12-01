import { profileSchema, updateProfileSchema, username } from '@app/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class ProfileDto extends createZodDto(profileSchema) {}
export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}
export class UsernameParams extends createZodDto(z.strictObject({ username })) {}
