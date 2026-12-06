import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { Public } from './decorators/public.decorator.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';

const REFRESH_COOKIE_NAME = 'vendix_refresh_token';
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function extractCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [rawKey, ...rawValue] = part.trim().split('=');
    if (rawKey === name) {
      return decodeURIComponent(rawValue.join('='));
    }
  }
  return undefined;
}

function getRefreshCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/auth',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ auth: { limit: 5, ttl: 60000 } }) // Max 5 créations de compte / minute par IP
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const result = await this.authService.register(dto);
    const refreshToken = result?.tokens?.refresh_token;
    if (refreshToken && res?.cookie) {
      res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    }
    return result;
  }

  @Public()
  @Throttle({ auth: { limit: 5, ttl: 60000 } }) // Max 5 tentatives de connexion / minute par IP (anti brute-force)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const result = await this.authService.login(dto);
    const refreshToken = result?.tokens?.refresh_token;
    if (refreshToken && res?.cookie) {
      res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
    }
    return result;
  }

  @Public()
  @Throttle({ auth: { limit: 10, ttl: 60000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const cookieToken = extractCookie(req?.headers?.cookie, REFRESH_COOKIE_NAME);
    const refreshToken = cookieToken || dto?.refresh_token;
    if (!refreshToken) {
      throw new UnauthorizedException('Jeton de rafraîchissement manquant.');
    }

    const result = await this.authService.refreshTokens({
      refresh_token: refreshToken,
    });
    if (result?.refresh_token && res?.cookie) {
      res.cookie(REFRESH_COOKIE_NAME, result.refresh_token, getRefreshCookieOptions());
    }
    return result;
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    if (res?.clearCookie) {
      const { maxAge: _, ...clearOptions } = getRefreshCookieOptions();
      res.clearCookie(REFRESH_COOKIE_NAME, clearOptions);
    }
    return this.authService.logout(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getProfile(@CurrentUser() user: unknown) {
    return { user };
  }
}
