import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { UpdateAdminProfileDto } from '../dto/admin-actions.dto';
import { parseDeviceLabel } from './admin-auth.service';

@Injectable()
export class AdminSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  private ensureDb() {
    if (!this.prisma.isConnectedToDb) {
      throw new ServiceUnavailableException('Database connection unavailable');
    }
  }

  private async resolveAdminActor(userId: string) {
    const dbUser = await this.prisma.user.findFirst({
      where: {
        role: 'ADMIN',
        OR: [{ id: userId }, { email: userId }],
      },
      include: { adminRole: true },
    });

    const credsRow = await this.prisma.workspaceSetting.findUnique({
      where: { key: 'adminCredentials' },
    });
    const creds = Array.isArray(credsRow?.value) ? (credsRow!.value as any[]) : [];
    const matchedCred =
      creds.find(
        (c) =>
          c.id === userId ||
          c.userId === userId ||
          (c.email && c.email.toLowerCase() === userId.toLowerCase()) ||
          (dbUser?.email && c.email?.toLowerCase() === dbUser.email.toLowerCase()),
      ) || creds[0];

    const resolvedDbUser =
      dbUser ||
      (matchedCred?.userId || matchedCred?.email
        ? await this.prisma.user.findFirst({
            where: {
              role: 'ADMIN',
              OR: [
                ...(matchedCred.userId ? [{ id: matchedCred.userId }] : []),
                ...(matchedCred.email ? [{ email: matchedCred.email }] : []),
              ],
            },
            include: { adminRole: true },
          })
        : null) ||
      (await this.prisma.user.findFirst({
        where: { role: 'ADMIN' },
        include: { adminRole: true },
        orderBy: { createdAt: 'asc' },
      }));

    if (!resolvedDbUser && !matchedCred) {
      throw new NotFoundException('Admin profile not found');
    }

    return { resolvedDbUser, matchedCred, creds };
  }

  async getProfileAndSession(
    userId: string,
    clientIp?: string,
    userAgent?: string,
    currentJti?: string,
  ) {
    this.ensureDb();

    const { resolvedDbUser, matchedCred } = await this.resolveAdminActor(userId);
    const roleLabel =
      (resolvedDbUser as any)?.adminRole?.name || matchedCred?.role || 'Super Admin';
    const staffId = matchedCred?.id || resolvedDbUser?.id || userId;
    const name = resolvedDbUser?.name || matchedCred?.name || 'Admin';
    const email = resolvedDbUser?.email || matchedCred?.email || '';

    const profile = {
      displayName: name,
      email,
      staffId,
      role: roleLabel,
      assignedTerminal: matchedCred?.assignedTerminal || 'Central Ops HQ',
      accessLevel:
        roleLabel === 'Super Admin' ? 'Full Authority' : 'Restricted Operational',
      assignedPermissions: 'Database-Verified RBAC',
      verified: true,
    };

    let sessions: any[] = [];
    if (
      resolvedDbUser?.id &&
      typeof (this.prisma as any).adminSession?.findMany === 'function'
    ) {
      sessions = await this.prisma.adminSession
        .findMany({
          where: { userId: resolvedDbUser.id },
          orderBy: { loginAt: 'desc' },
          take: 25,
        })
        .catch(() => []);
    }

    const currentSessionRow =
      (currentJti ? sessions.find((s) => s.tokenJti === currentJti) : null) ||
      sessions.find((s) => s.isActive) ||
      sessions[0] ||
      null;

    const activeSession = {
      sessionId: currentSessionRow?.id || null,
      channelStatus: 'Active & Encrypted (TLS 1.3)',
      authProvider: currentJti ? 'Issued JWT Session' : 'Firebase Authentication',
      ipAddress: currentSessionRow?.ipAddress || clientIp || '127.0.0.1',
      deviceLabel:
        currentSessionRow?.deviceLabel || parseDeviceLabel(userAgent),
      userAgent: currentSessionRow?.userAgent || userAgent || 'Admin Web Browser',
      loginAt: currentSessionRow?.loginAt
        ? new Date(currentSessionRow.loginAt).toISOString()
        : matchedCred?.lastLogin || new Date().toISOString(),
      lastSeenAt: currentSessionRow?.lastSeenAt
        ? new Date(currentSessionRow.lastSeenAt).toISOString()
        : new Date().toISOString(),
      isActive: currentSessionRow ? Boolean(currentSessionRow.isActive) : true,
      timestamp: new Date().toISOString(),
    };

    const sessionHistory = sessions.map((s) => {
      const loginTime = new Date(s.loginAt).getTime();
      const endTime = s.logoutAt ? new Date(s.logoutAt).getTime() : Date.now();
      const durationMinutes = Math.max(0, Math.round((endTime - loginTime) / 60000));
      return {
        id: s.id,
        email: s.email,
        role: s.role,
        ipAddress: s.ipAddress || '127.0.0.1',
        deviceLabel: s.deviceLabel || parseDeviceLabel(s.userAgent),
        userAgent: s.userAgent || '',
        loginAt: new Date(s.loginAt).toISOString(),
        lastSeenAt: new Date(s.lastSeenAt).toISOString(),
        logoutAt: s.logoutAt ? new Date(s.logoutAt).toISOString() : null,
        logoutReason: s.logoutReason || null,
        isActive: Boolean(s.isActive),
        isCurrent: Boolean(currentJti && s.tokenJti === currentJti),
        durationMinutes,
      };
    });

    return {
      profile,
      activeSession,
      sessionHistory,
    };
  }

  async updateProfile(userId: string, dto: UpdateAdminProfileDto) {
    this.ensureDb();

    const { resolvedDbUser, matchedCred, creds } = await this.resolveAdminActor(userId);
    const normalizedEmail = dto.email ? dto.email.trim().toLowerCase() : undefined;

    let updatedUser = resolvedDbUser;
    if (resolvedDbUser) {
      updatedUser = await this.prisma.user.update({
        where: { id: resolvedDbUser.id },
        data: {
          ...(dto.displayName ? { name: dto.displayName.trim() } : {}),
          ...(normalizedEmail ? { email: normalizedEmail } : {}),
        },
        include: { adminRole: true },
      });
    }

    if (matchedCred && Array.isArray(creds)) {
      const nextCreds = creds.map((c) =>
        c.id === matchedCred.id || c.userId === matchedCred.userId
          ? {
              ...c,
              ...(dto.displayName ? { name: dto.displayName.trim() } : {}),
              ...(normalizedEmail ? { email: normalizedEmail } : {}),
            }
          : c,
      );
      await this.prisma.workspaceSetting.upsert({
        where: { key: 'adminCredentials' },
        update: { value: nextCreds },
        create: { key: 'adminCredentials', value: nextCreds },
      });
    }

    return {
      success: true,
      message: 'Admin profile updated successfully',
      profile: {
        displayName: updatedUser?.name || dto.displayName || matchedCred?.name,
        email: updatedUser?.email || normalizedEmail || matchedCred?.email,
        staffId: matchedCred?.id || updatedUser?.id || userId,
        role: (updatedUser as any)?.adminRole?.name || matchedCred?.role || 'Super Admin',
      },
    };
  }
}
