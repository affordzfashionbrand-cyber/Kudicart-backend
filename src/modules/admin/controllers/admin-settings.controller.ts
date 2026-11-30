import {
  Controller,
  Get,
  Patch,
  Post,
  Body,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Request } from 'express';
import { AdminSettingsService } from '../services/admin-settings.service';
import { AdminAuthService } from '../services/admin-auth.service';
import { UpdateAdminProfileDto } from '../dto/admin-actions.dto';
import { FirebaseAuthGuard } from '../../../common/guards/auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { Role } from '../../../common/enums/role.enum';
import { CurrentUser, AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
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
  const parsed = verifyJwtToken(authHeader.substring(7).trim());
  return parsed.valid && parsed.payload?.jti ? String(parsed.payload.jti) : undefined;
}

@Controller('api/v1/admin/settings')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminSettingsController {
  constructor(
    private readonly settingsService: AdminSettingsService,
    private readonly authService: AdminAuthService,
  ) {}

  @Get('profile')
  async getProfile(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.settingsService.getProfileAndSession(
      user.id,
      extractClientIp(req),
      req.headers['user-agent'],
      extractJti(req),
    );
  }

  @Patch('profile')
  async updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAdminProfileDto,
  ) {
    return this.settingsService.updateProfile(user.id, dto);
  }

  @Post('sessions/rotate')
  @HttpCode(HttpStatus.OK)
  async rotateSession(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.authService.rotateSessionToken(
      user.id,
      extractClientIp(req),
      req.headers['user-agent'],
      extractJti(req),
    );
  }

  @Post('sessions/revoke-all')
  @HttpCode(HttpStatus.OK)
  async revokeAllSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.revokeAllSessions(user.id);
  }
}
