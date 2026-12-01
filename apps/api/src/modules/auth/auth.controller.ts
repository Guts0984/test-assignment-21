import { Body, Controller, Get, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ZodResponse } from 'nestjs-zod';
import { CurrentUser, Public } from '../../common/auth/context';
import { fail } from '../../common/http/fail';
import { RateLimit } from '../../common/rate-limit/rate-limit.guard';
import type { Env } from '../../config/env.schema';
import { ENV } from '../../infra/tokens';
import { AuthService } from './auth.service';
import { clearSessionCookies, REFRESH_COOKIE, setSessionCookies } from './domain/cookies';
import { LoginDto, MeDto, RegisterDto, RegisterResponseDto, StatusDto } from './dto/auth.dto';

const refreshCookie = (request: Request): string =>
  (request.cookies as Readonly<Record<string, string | undefined>>)[REFRESH_COOKIE] ?? '';

@ApiTags('auth')
@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @RateLimit('registerIp')
  @Post('register')
  @ZodResponse({ status: 202, type: RegisterResponseDto })
  async register(@Body() body: RegisterDto) {
    const result = await this.auth.register(body);
    if (!result.ok) {
      throw fail('CONFLICT', 'This username is taken', [
        { path: 'username', message: 'This username is taken' },
      ]);
    }
    return { status: 'accepted' as const };
  }

  @Public()
  @RateLimit('loginIp', 'loginIpEmail')
  @Post('login')
  @ZodResponse({ status: 200, type: MeDto })
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(body);
    if (!result) throw fail('UNAUTHENTICATED', 'Wrong email or password');
    setSessionCookies(response, this.env, result.tokens);
    return result.me;
  }

  @Public()
  @Post('refresh')
  @ZodResponse({ status: 200, type: StatusDto })
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const tokens = await this.auth.refresh(refreshCookie(request));
    if (!tokens) {
      clearSessionCookies(response, this.env);
      throw fail('UNAUTHENTICATED', 'Session expired');
    }
    setSessionCookies(response, this.env, tokens);
    return { status: 'ok' as const };
  }

  @Public()
  @Post('logout')
  @ZodResponse({ status: 200, type: StatusDto })
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(refreshCookie(request));
    clearSessionCookies(response, this.env);
    return { status: 'ok' as const };
  }

  @Get('me')
  @ZodResponse({ status: 200, type: MeDto })
  async me(@CurrentUser() userId: number) {
    const me = await this.auth.me(userId);
    if (!me) throw fail('UNAUTHENTICATED', 'Account no longer exists');
    return me;
  }
}
