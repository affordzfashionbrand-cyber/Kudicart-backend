import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { AdminLoginDto } from '../dto/admin-login.dto';
import { UpdateAdminProfileDto } from '../dto/admin-actions.dto';
import { FirebaseAdminService } from '../../auth/firebase-admin.service';
import { Role } from '../../../common/enums/role.enum';
import { createJwtToken, verifyPassword } from '../../../common/utils/crypto.util';
import { isNonProductionEnvironment } from '../../../common/utils/phone.util';

interface StoredAdminCred {
  id: string;
  userId?: string;
  name: string;
  email: string;
  role: string;
  status: string;
  department?: string;
  passwordHash: string;
  twoFactorEnabled?: boolean;
  lastLogin?: string;
}

export function parseDeviceLabel(userAgent?: string): string {
  const ua = (userAgent || '').trim();
  if (!ua) return 'Admin Web Browser';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Web Client';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Mac OS X|Macintosh/i.test(ua)
      ? 'macOS'
      : /Linux/i.test(ua)
        ? 'Linux'
        : /Android/i.test(ua)
          ? 'Android'
          : /iPhone|iPad/i.test(ua)
            ? 'iOS'
            : 'Desktop';
  return `${browser} on ${os}`;
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly firebaseAdmin?: FirebaseAdminService,
  ) {}

  private ensureDbConnected() {
    if (!this.prisma.isConnectedToDb) {
      throw new ServiceUnavailableException('PostgreSQL database connection is unavailable.');
    }
  }

  private async getAdminCredentialsList(): Promise<StoredAdminCred[]> {
    const setting = await this.prisma.workspaceSetting.findUnique({
      where: { key: 'adminCredentials' },
    });
    return Array.isArray(setting?.value) ? (setting!.value as unknown as StoredAdminCred[]) : [];
  }

  private async saveAdminCredentialsList(list: StoredAdminCred[]): Promise<void> {
    await this.prisma.workspaceSetting.upsert({
      where: { key: 'adminCredentials' },
      update: { value: list as any },
      create: { key: 'adminCredentials', value: list as any },
    });
  }

  private async recordLoginSession(params: {
    userId: string;
    email: string;
    role: string;
    ipAddress?: string;
    userAgent?: string;
    tokenJti: string;
  }) {
    if (typeof (this.prisma as any).adminSession?.create !== 'function') return null;
    try {
      return await this.prisma.adminSession.create({
        data: {
          userId: params.userId,
          email: params.email,
          role: params.role,
          ipAddress: params.ipAddress || '127.0.0.1',
          userAgent: params.userAgent || 'Affordz Admin Web',
          deviceLabel: parseDeviceLabel(params.userAgent),
          tokenJti: params.tokenJti,
          isActive: true,
        },
      });
    } catch {
      return null;
    }
  }

  private async getEffectivePermissionsMap(userId: string): Promise<Record<string, string[]>> {
    if (typeof (this.prisma as any).user?.findUnique !== 'function') return {};
    const user = await this.prisma.user
      .findUnique({
        where: { id: userId },
        include: {
          adminRole: {
            include: { permissions: true },
          },
        },
      })
      .catch(() => null);
    if (!user?.adminRole?.permissions) return {};
    const map: Record<string, string[]> = {};
    for (const p of user.adminRole.permissions) {
      if (Array.isArray(p.actions)) {
        map[p.moduleKey] = p.actions.map(String);
      }
    }
    return map;
  }

  async login(dto: AdminLoginDto, clientIp?: string, userAgent?: string) {
    if (!isNonProductionEnvironment() && process.env.ALLOW_DEV_ADMIN_PASSWORD !== 'true') {
      throw new ForbiddenException(
        'Direct admin password login is disabled in production. Use Firebase authentication.',
      );
    }
    this.ensureDbConnected();

    const emailNormalized = dto.email.trim().toLowerCase();
    const creds = await this.getAdminCredentialsList();
    const adminCred = creds.find((u) => u.email.toLowerCase() === emailNormalized);

    if (!adminCred) {
      throw new UnauthorizedException('Invalid administrative credentials');
    }

    if (adminCred.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'Administrative account is inactive. Contact Super Admin to reactivate.',
      );
    }

    const passwordValid = verifyPassword(dto.password, adminCred.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid administrative credentials');
    }

    let pgUser = await this.prisma.user.findUnique({
      where: { email: emailNormalized },
      include: { adminRole: true },
    });
    if (!pgUser) {
      pgUser = await this.prisma.user.create({
        data: {
          id: `usr-admin-${randomUUID().slice(0, 8)}`,
          firebaseUid: `fb-admin-${adminCred.id.toLowerCase()}`,
          name: adminCred.name,
          email: emailNormalized,
          phone: null,
          role: Role.ADMIN,
          status: 'ACTIVE',
        },
        include: { adminRole: true },
      });
    } else if (pgUser.role !== Role.ADMIN || pgUser.status !== 'ACTIVE') {
      throw new ForbiddenException('Account does not have active administrative permissions');
    }

    const effectiveRole = pgUser.adminRole?.name || adminCred.role || 'Central Admin';
    adminCred.lastLogin = new Date().toISOString();
    await this.saveAdminCredentialsList(creds);

    const tokenJti = randomUUID();
    await this.recordLoginSession({
      userId: pgUser.id,
      email: pgUser.email || emailNormalized,
      role: effectiveRole,
      ipAddress: clientIp,
      userAgent,
      tokenJti,
    });

    const token = createJwtToken({
      jti: tokenJti,
      sub: pgUser.id,
      adminId: adminCred.id,
      email: pgUser.email,
      name: pgUser.name,
      role: Role.ADMIN,
      adminRole: effectiveRole,
    });

    const permissions = await this.getEffectivePermissionsMap(pgUser.id);

    return {
      success: true,
      token,
      role: Role.ADMIN,
      user: {
        id: pgUser.id,
        adminId: adminCred.id,
        name: pgUser.name,
        email: pgUser.email,
        role: effectiveRole,
        department: adminCred.department || 'Operations',
        twoFactorEnabled: Boolean(adminCred.twoFactorEnabled),
        lastLogin: adminCred.lastLogin,
        permissions,
      },
    };
  }

  async loginFirebase(idToken: string, clientIp?: string, userAgent?: string) {
    if (!idToken) {
      throw new BadRequestException('Firebase ID token is required');
    }
    if (!this.firebaseAdmin) {
      throw new UnauthorizedException('Firebase authentication is not configured on this server');
    }
    this.ensureDbConnected();

    const decoded = await this.firebaseAdmin.verifyIdToken(idToken);
    if (!decoded || !decoded.uid) {
      throw new UnauthorizedException('Invalid Firebase ID token');
    }

    const emailNormalized = decoded.email ? decoded.email.trim().toLowerCase() : null;
    const creds = await this.getAdminCredentialsList();
    const adminCred = emailNormalized
      ? creds.find((u) => u.email.toLowerCase() === emailNormalized)
      : undefined;

    let pgUser = await this.prisma.user.findFirst({
      where: {
        OR: [
          { firebaseUid: decoded.uid },
          ...(emailNormalized ? [{ email: emailNormalized }] : []),
        ],
      },
      include: { adminRole: true },
    });

    if (!pgUser && !adminCred) {
      throw new ForbiddenException('No administrative access granted for this Firebase account');
    }

    if (pgUser && pgUser.role !== Role.ADMIN) {
      throw new ForbiddenException('No administrative access granted for this Firebase account');
    }

    if ((pgUser && pgUser.status !== 'ACTIVE') || (adminCred && adminCred.status !== 'ACTIVE')) {
      throw new ForbiddenException(
        'Administrative account is inactive. Contact Super Admin to reactivate.',
      );
    }

    if (!pgUser && adminCred && emailNormalized) {
      pgUser = await this.prisma.user.create({
        data: {
          id: `usr-admin-${randomUUID().slice(0, 8)}`,
          firebaseUid: decoded.uid,
          name: decoded.name || adminCred.name,
          email: emailNormalized,
          phone: null,
          role: Role.ADMIN,
          status: 'ACTIVE',
        },
        include: { adminRole: true },
      });
    } else if (pgUser && pgUser.firebaseUid.startsWith('fb-') && decoded.uid !== pgUser.firebaseUid) {
      const uidTaken = await this.prisma.user.findUnique({ where: { firebaseUid: decoded.uid } });
      if (!uidTaken) {
        pgUser = await this.prisma.user.update({
          where: { id: pgUser.id },
          data: { firebaseUid: decoded.uid },
          include: { adminRole: true },
        });
      }
    }

    if (adminCred) {
      adminCred.lastLogin = new Date().toISOString();
      await this.saveAdminCredentialsList(creds);
    }

    const adminRole = pgUser?.adminRole?.name || adminCred?.role || 'Super Admin';
    const tokenJti = randomUUID();
    await this.recordLoginSession({
      userId: pgUser!.id,
      email: pgUser!.email || emailNormalized || '',
      role: adminRole,
      ipAddress: clientIp,
      userAgent: userAgent || 'Affordz Admin Web (Firebase)',
      tokenJti,
    });

    const token = createJwtToken({
      jti: tokenJti,
      sub: pgUser!.id,
      adminId: adminCred?.id || pgUser!.id,
      email: pgUser!.email,
      name: pgUser!.name,
      role: Role.ADMIN,
      adminRole,
    });

    const permissions = await this.getEffectivePermissionsMap(pgUser!.id);

    return {
      success: true,
      token,
      role: Role.ADMIN,
      user: {
        id: pgUser!.id,
        adminId: adminCred?.id || pgUser!.id,
        name: pgUser!.name,
        email: pgUser!.email,
        role: adminRole,
        department: adminCred?.department || 'Operations',
        twoFactorEnabled: Boolean(adminCred?.twoFactorEnabled),
        lastLogin: adminCred?.lastLogin || new Date().toISOString(),
        permissions,
      },
    };
  }

  async getProfile(userId: string) {
    this.ensureDbConnected();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { adminRole: true },
    });
    if (!user || user.role !== Role.ADMIN) {
      throw new ForbiddenException('Administrative profile not found');
    }

    const creds = await this.getAdminCredentialsList();
    const cred = creds.find((u) => u.email.toLowerCase() === (user.email || '').toLowerCase());
    const permissions = await this.getEffectivePermissionsMap(user.id);

    return {
      id: user.id,
      adminId: cred?.id || user.id,
      name: user.name,
      email: user.email,
      role: user.adminRole?.name || cred?.role || 'Super Admin',
      department: cred?.department || 'Operations',
      status: user.status,
      twoFactorEnabled: Boolean(cred?.twoFactorEnabled),
      lastLogin: cred?.lastLogin || user.updatedAt.toISOString(),
      permissions,
    };
  }

  async updateProfile(userId: string, dto: UpdateAdminProfileDto) {
    this.ensureDbConnected();
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { adminRole: true },
    });
    if (!existing || existing.role !== Role.ADMIN) {
      throw new BadRequestException('Admin account not found');
    }

    const nextName = dto.displayName?.trim() || existing.name;
    const nextEmail = dto.email ? dto.email.trim().toLowerCase() : existing.email;

    const updated = await this.prisma.user.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        email: nextEmail,
      },
      include: { adminRole: true },
    });

    const creds = await this.getAdminCredentialsList();
    const cred = creds.find(
      (u) =>
        u.email.toLowerCase() === (existing.email || '').toLowerCase() ||
        u.id === userId,
    );
    if (cred) {
      cred.name = nextName;
      if (nextEmail) cred.email = nextEmail;
      await this.saveAdminCredentialsList(creds);
    }

    return {
      success: true,
      user: {
        id: updated.id,
        adminId: cred?.id || updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.adminRole?.name || cred?.role || 'Super Admin',
      },
    };
  }

  async rotateSessionToken(userId: string, clientIp?: string, userAgent?: string, currentJti?: string) {
    this.ensureDbConnected();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { adminRole: true },
    });
    if (!user || user.role !== Role.ADMIN || user.status !== 'ACTIVE') {
      throw new ForbiddenException('Administrative account not eligible for session rotation');
    }

    const creds = await this.getAdminCredentialsList();
    const cred = creds.find((u) => u.email.toLowerCase() === (user.email || '').toLowerCase());
    const adminRole = user.adminRole?.name || cred?.role || 'Super Admin';
    const now = new Date();

    if (typeof (this.prisma as any).adminSession?.updateMany === 'function') {
      await this.prisma.adminSession.updateMany({
        where: {
          userId: user.id,
          isActive: true,
          ...(currentJti ? { tokenJti: currentJti } : {}),
        },
        data: {
          isActive: false,
          logoutAt: now,
          logoutReason: 'TOKEN_ROTATED',
        },
      });
    }

    const newJti = randomUUID();
    const newSession = await this.recordLoginSession({
      userId: user.id,
      email: user.email || '',
      role: adminRole,
      ipAddress: clientIp,
      userAgent,
      tokenJti: newJti,
    });

    const token = createJwtToken({
      jti: newJti,
      sub: user.id,
      adminId: cred?.id || user.id,
      email: user.email,
      name: user.name,
      role: Role.ADMIN,
      adminRole,
    });

    return {
      success: true,
      message: 'Session authentication token rotated cleanly.',
      token,
      session: newSession,
    };
  }

  async revokeAllSessions(userId: string, reason = 'REVOKE_ALL_SESSIONS') {
    this.ensureDbConnected();
    const now = new Date();
    let revokedCount = 0;

    if (typeof (this.prisma as any).adminSession?.updateMany === 'function') {
      const res = await this.prisma.adminSession.updateMany({
        where: {
          userId,
          isActive: true,
        },
        data: {
          isActive: false,
          logoutAt: now,
          logoutReason: reason,
        },
      });
      revokedCount = res.count || 0;
    }

    return {
      success: true,
      revokedCount,
      message: `Signed out and closed ${revokedCount} active session(s).`,
    };
  }

  async logout(userId: string, tokenJti?: string) {
    this.ensureDbConnected();
    const now = new Date();

    if (typeof (this.prisma as any).adminSession?.updateMany === 'function') {
      if (tokenJti) {
        await this.prisma.adminSession
          .updateMany({
            where: { userId, tokenJti, isActive: true },
            data: { isActive: false, logoutAt: now, logoutReason: 'EXPLICIT_SIGNOUT' },
          })
          .catch(() => undefined);
      } else {
        const latest = await this.prisma.adminSession
          .findFirst({
            where: { userId, isActive: true },
            orderBy: { loginAt: 'desc' },
          })
          .catch(() => null);
        if (latest) {
          await this.prisma.adminSession
            .update({
              where: { id: latest.id },
              data: { isActive: false, logoutAt: now, logoutReason: 'EXPLICIT_SIGNOUT' },
            })
            .catch(() => undefined);
        }
      }
    }

    return {
      success: true,
      message: 'Signed out cleanly',
    };
  }
}
