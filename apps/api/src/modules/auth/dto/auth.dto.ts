import { loginSchema, meSchema, registerResponse, registerSchema, statusOk } from '@app/shared';
import { createZodDto } from 'nestjs-zod';

export class RegisterDto extends createZodDto(registerSchema) {}
export class RegisterResponseDto extends createZodDto(registerResponse) {}
export class LoginDto extends createZodDto(loginSchema) {}
export class MeDto extends createZodDto(meSchema) {}
export class StatusDto extends createZodDto(statusOk) {}
