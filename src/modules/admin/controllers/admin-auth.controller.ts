import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Request } from 'express';
import { AdminAuthService } from '../services/admin-auth.service';
import { AdminLoginDto } from '../dto/admin-login.dto';
import { FirebaseLoginDto } from '../../auth/dto/firebase-login.dto';
import { UpdateAdminProfileDto } from '../dto/admin-actions.dto';
import { FirebaseAuthGuard } from '../../../common/guards/auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { Role } from '../../../common/enums/role.enum';
import { CurrentUser, AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { RateLimit } from '../../../common/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../../common/guards/rate-limit.guard';
import { verifyJwtToken } from '../../../common/utils/crypto.util';

function extractClientIp(req: Request): string {
  return (
    req.headers['x-forwarded-for']?.toString().split(',')[0].trim() ||
    req.socket.remoteAddress ||
    '127.0.0.1'
  );
}

function extractJti(req: Request): string | undefined {
  const authHeader = req.headers?.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  const token = authHeader.substring(7).trim();
  const parsed = verifyJwtToken(token);
  return parsed.valid && parsed.payload?.jti ? String(parsed.payload.jti) : undefined;
}

@Controller('api/v1/admin/auth')
export class AdminAuthController {
  constructor(private readonly authService: AdminAuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit({ points: 5, duration: 60 })
  async login(@Body() dto: AdminLoginDto, @Req() req: Request) {
    return this.authService.login(dto, extractClientIp(req), req.headers['user-agent']);
  }

  @Post('firebase/login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit({ points: 10, duration: 60 })
  async firebaseLogin(@Body() dto: FirebaseLoginDto, @Req() req: Request) {
    return this.authService.loginFirebase(
      dto.idToken,
      extractClientIp(req),
      req.headers['user-agent'],
    );
  }

  @Post('login-firebase')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit({ points: 10, duration: 60 })
  async loginFirebaseAlias(@Body() dto: FirebaseLoginDto, @Req() req: Request) {
    return this.firebaseLogin(dto, req);
  }

  @Get('me')
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getProfile(user.id);
  }

  @Patch('me')
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAdminProfileDto,
  ) {
    return this.authService.updateProfile(user.id, dto);
  }

  @Post('rotate-token')
  @HttpCode(HttpStatus.OK)
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async rotateToken(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.authService.rotateSessionToken(
      user.id,
      extractClientIp(req),
      req.headers['user-agent'],
      extractJti(req),
    );
  }

  @Post('revoke-sessions')
  @HttpCode(HttpStatus.OK)
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async revokeSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.revokeAllSessions(user.id);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async logout(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.authService.logout(user.id, extractJti(req));
  }
}
