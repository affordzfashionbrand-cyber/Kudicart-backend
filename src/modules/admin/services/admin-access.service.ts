import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { AdminQueryDto } from '../dto/admin-query.dto';
import {
  CreateAdminRoleDto,
  CreateAdminUserDto,
  UpdateAdminRoleDto,
  UpdateAdminUserRoleDto,
  UpdateRolePermissionsDto,
} from '../dto/admin-domain.dto';
import { hashPassword } from '../../../common/utils/crypto.util';
import { FirebaseAdminService } from '../../auth/firebase-admin.service';
import {
  ALL_RBAC_MODULES,
  DEFAULT_RBAC_ROLES,
  RBAC_MODULE_GROUPS,
} from '../constants/rbac.constants';

function toSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getInitials(name: string): string {
  return (name || 'US')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

@Injectable()
export class AdminAccessService {
  private rolesSeeded = false;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly firebaseAdmin?: FirebaseAdminService,
  ) {}

  private ensureDb() {
    if (!this.prisma.isConnectedToDb) {
      throw new ServiceUnavailableException('Database connection unavailable');
    }
  }

  private async getAdminCredentials(): Promise<any[]> {
    const row = await this.prisma.workspaceSetting.findUnique({
      where: { key: 'adminCredentials' },
    });
    return Array.isArray(row?.value) ? [...(row!.value as any[])] : [];
  }

  private async saveAdminCredentials(creds: any[]) {
    await this.prisma.workspaceSetting.upsert({
      where: { key: 'adminCredentials' },
      update: { value: creds },
      create: { key: 'adminCredentials', value: creds },
    });
  }

  async ensureDefaultRolesSeeded() {
    if (this.rolesSeeded) return;
    const existingRoles = await this.prisma.adminRole.findMany({
      select: { id: true, slug: true, name: true },
    });

    const bySlug = new Map(existingRoles.map((r) => [r.slug, r]));
    const missingTemplates = DEFAULT_RBAC_ROLES.filter((t) => !bySlug.has(t.slug));

    if (missingTemplates.length === 0 && existingRoles.length > 0) {
      this.rolesSeeded = true;
      return;
    }

    const permRows: Array<{ roleId: string; moduleKey: string; actions: any }> = [];
    for (const template of missingTemplates) {
      const role = await this.prisma.adminRole.upsert({
        where: { slug: template.slug },
        update: {},
        create: {
          name: template.name,
          slug: template.slug,
          description: template.description,
          isSystemProtected: template.isSystemProtected,
        },
      });
      for (const [moduleKey, actions] of Object.entries(template.permissions || {})) {
        permRows.push({
          roleId: role.id,
          moduleKey,
          actions,
        });
      }
    }

    if (permRows.length > 0) {
      await this.prisma.adminRolePermission.createMany({
        data: permRows,
        skipDuplicates: true,
      });
    }
    this.rolesSeeded = true;
  }

  async resolveRoleRecord(roleIdOrName?: string) {
    await this.ensureDefaultRolesSeeded();
    const target = (roleIdOrName || '').trim();
    if (!target) return null;

    const aliasNormalized =
      target.toLowerCase() === 'operations manager' ||
      target.toLowerCase() === 'operations-manager'
        ? 'Marketplace Operations'
        : target;
    const slugGuess = toSlug(aliasNormalized);
    return this.prisma.adminRole.findFirst({
      where: {
        OR: [
          { id: target },
          { slug: target },
          { slug: slugGuess },
          { name: { equals: target, mode: 'insensitive' } },
          { name: { equals: aliasNormalized, mode: 'insensitive' } },
        ],
      },
      include: { permissions: true },
    });
  }

  private validateStrongPassword(password: string) {
    const trimmed = password.trim();
    if (trimmed.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long.');
    }
    const hasLetter = /[A-Za-z]/.test(trimmed);
    const hasDigitOrSymbol = /[\d!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?]/.test(trimmed);
    if (!hasLetter || !hasDigitOrSymbol) {
      throw new BadRequestException(
        'Password must include letters and at least one number or special character.',
      );
    }
  }

  async listUsers(query: AdminQueryDto) {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const [creds, dbUsers, roles] = await Promise.all([
      this.getAdminCredentials(),
      this.prisma.user.findMany({
        where: {
          role: { in: ['ADMIN', 'VENDOR'] },
          status: { not: 'DELETED' },
        },
        include: {
          adminRole: true,
          vendor: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.adminRole.findMany(),
    ]);

    const credByUserId = new Map<string, any>();
    const credByEmail = new Map<string, any>();
    for (const c of creds) {
      if (c?.userId) credByUserId.set(c.userId, c);
      if (c?.email) credByEmail.set(String(c.email).toLowerCase(), c);
    }

    const rolesByName = new Map(roles.map((r) => [r.name.toLowerCase(), r]));
    const defaultVendorRole =
      roles.find((r) => r.slug === 'vendor-boutique-manager') || roles[0];
    const defaultAdminRole =
      roles.find((r) => r.slug === 'central-admin') ||
      roles.find((r) => r.slug === 'super-admin') ||
      roles[0];

    const seenKeys = new Set<string>();
    const combinedUsers: any[] = [];

    for (const u of dbUsers) {
      const emailKey = (u.email || '').toLowerCase();
      const matchedCred = credByUserId.get(u.id) || (emailKey ? credByEmail.get(emailKey) : undefined);
      if (emailKey) seenKeys.add(emailKey);

      const isVendor = u.role === 'VENDOR' || Boolean(u.vendor);
      const credRoleRecord = matchedCred?.role
        ? rolesByName.get(String(matchedCred.role).toLowerCase())
        : undefined;
      const effectiveRole =
        u.adminRole || credRoleRecord || (isVendor ? defaultVendorRole : defaultAdminRole);

      combinedUsers.push({
        id: u.id,
        userId: u.id,
        adminId: matchedCred?.id || u.id,
        accountType: isVendor ? 'VENDOR' : 'EMPLOYEE',
        name: u.name,
        email: u.email || '',
        phone: u.phone || u.vendor?.phone || null,
        role: effectiveRole?.name || matchedCred?.role || (isVendor ? 'Vendor Boutique Manager' : 'Central Admin'),
        roleId: effectiveRole?.id || null,
        status: u.status,
        storeName: u.vendor?.storeName || null,
        vendorId: u.vendor?.id || null,
        department:
          matchedCred?.department ||
          (isVendor ? `Boutique • ${u.vendor?.operatingHub || 'Marketplace'}` : 'Marketplace Operations'),
        avatarInitials: matchedCred?.avatarInitials || getInitials(u.name),
        assignedTerminal:
          matchedCred?.assignedTerminal || (isVendor ? 'Vendor Partner Portal' : 'Central Ops HQ'),
        lastActive: matchedCred?.lastLogin || u.updatedAt.toISOString(),
        createdAt: u.createdAt.toISOString(),
      });
    }

    // Legacy adminCredentials records that do not yet have a corresponding DB User row
    for (const c of creds) {
      const emailKey = String(c?.email || '').toLowerCase();
      if (emailKey && seenKeys.has(emailKey)) continue;
      const { passwordHash, ...safeCred } = c;
      const roleMatch = c?.role ? rolesByName.get(String(c.role).toLowerCase()) : undefined;
      combinedUsers.push({
        ...safeCred,
        accountType: 'EMPLOYEE',
        roleId: roleMatch?.id || null,
        storeName: null,
        vendorId: null,
      });
    }

    let filtered = combinedUsers;

    if (query.accountType && query.accountType !== 'ALL') {
      const targetType = query.accountType.toUpperCase();
      filtered = filtered.filter((u) => u.accountType === targetType);
    }

    if (query.search && query.search.trim()) {
      const q = query.search.toLowerCase().trim();
      filtered = filtered.filter(
        (u) =>
          (u.name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.role || '').toLowerCase().includes(q) ||
          (u.storeName || '').toLowerCase().includes(q),
      );
    }

    if (query.role && query.role !== 'ALL') {
      const rNorm = query.role.toLowerCase();
      filtered = filtered.filter(
        (u) =>
          (u.role || '').toLowerCase() === rNorm ||
          (u.roleId || '').toLowerCase() === rNorm,
      );
    }

    if (query.status && query.status !== 'ALL') {
      filtered = filtered.filter((u) => u.status === query.status);
    }

    return {
      data: filtered,
      total: filtered.length,
    };
  }

  async inviteUser(
    dto: CreateAdminUserDto,
    _actorId?: string,
    _actorName?: string,
    actorRoleName?: string,
  ) {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const cleanEmail = dto.email.trim().toLowerCase();
    const [creds, existingDbUser, targetRole] = await Promise.all([
      this.getAdminCredentials(),
      this.prisma.user.findUnique({ where: { email: cleanEmail } }),
      this.resolveRoleRecord(dto.roleId || dto.role),
    ]);

    if (!targetRole) {
      throw new BadRequestException(
        `Role '${dto.roleId || dto.role || ''}' does not exist.`,
      );
    }

    if (
      targetRole.slug === 'super-admin' &&
      actorRoleName &&
      actorRoleName !== 'Super Admin' &&
      actorRoleName !== 'Central Admin'
    ) {
      throw new ForbiddenException('Only Super Admin or Central Admin can assign the Super Admin role.');
    }

    const existingCred = creds.find(
      (u) => (u.email || '').toLowerCase() === cleanEmail,
    );
    if (existingCred || existingDbUser) {
      throw new BadRequestException(
        `An account with email '${cleanEmail}' already exists.`,
      );
    }

    let rawPassword: string;
    if (dto.password && dto.password.trim()) {
      this.validateStrongPassword(dto.password);
      rawPassword = dto.password.trim();
    } else {
      rawPassword = `Afz!${randomBytes(6).toString('base64url')}9#`;
    }
    const defaultHash = hashPassword(rawPassword);

    const adminId = `ADM-${(creds.length + 1).toString().padStart(3, '0')}`;
    let firebaseUid = `fb-admin-${adminId.toLowerCase()}-${randomUUID().slice(0, 6)}`;

    if (this.firebaseAdmin?.isInitialized?.()) {
      const fbUser = await this.firebaseAdmin.createAuthUser({
        email: cleanEmail,
        password: rawPassword,
        displayName: dto.name.trim(),
      });
      await this.firebaseAdmin.setUserClaims(fbUser.uid, {
        role: 'ADMIN',
        adminRole: targetRole.name,
      });
      firebaseUid = fbUser.uid;
    } else if (
      (process.env.APP_ENV || '').toLowerCase() === 'production' ||
      (process.env.NODE_ENV || '').toLowerCase() === 'production'
    ) {
      throw new ServiceUnavailableException(
        'Firebase Admin SDK must be initialized before creating administrators in production.',
      );
    }

    const createdUser = await this.prisma.user.create({
      data: {
        firebaseUid,
        name: dto.name.trim(),
        email: cleanEmail,
        role: 'ADMIN',
        adminRoleId: targetRole.id,
        status: (dto.status as any) || 'ACTIVE',
      },
    });

    const newCredRecord = {
      id: adminId,
      userId: createdUser.id,
      name: createdUser.name,
      email: cleanEmail,
      passwordHash: defaultHash,
      role: targetRole.name,
      roleId: targetRole.id,
      status: createdUser.status,
      lastActive: 'Just created',
      department: dto.department?.trim() || 'Marketplace Operations',
      avatarInitials: getInitials(createdUser.name),
      assignedTerminal: dto.assignedTerminal?.trim() || 'Central Ops HQ',
      createdAt: createdUser.createdAt.toISOString(),
    };

    creds.push(newCredRecord);
    await this.saveAdminCredentials(creds);

    const { passwordHash: _omitted, ...safeCred } = newCredRecord;
    return {
      success: true,
      message: `User ${createdUser.name} created with role ${targetRole.name}.`,
      user: {
        ...safeCred,
        id: createdUser.id,
        userId: createdUser.id,
        accountType: 'EMPLOYEE',
      },
      ...(!dto.password?.trim() ? { temporaryPassword: rawPassword } : {}),
    };
  }

  async updateUserRole(
    id: string,
    dto: UpdateAdminUserRoleDto,
    actorId?: string,
    _actorName?: string,
    actorRoleName?: string,
  ) {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const creds = await this.getAdminCredentials();
    const index = creds.findIndex((u) => u.id === id || u.userId === id);

    const dbUser = await this.prisma.user.findFirst({
      where: {
        role: { in: ['ADMIN', 'VENDOR'] },
        OR: [
          { id },
          { vendor: { id } },
          ...(index >= 0 && creds[index].userId ? [{ id: creds[index].userId }] : []),
          ...(index >= 0 && creds[index].email ? [{ email: creds[index].email }] : []),
        ],
      },
      include: { adminRole: true, vendor: true },
    });

    if (index === -1 && !dbUser) {
      throw new NotFoundException(`User account '${id}' was not found.`);
    }

    let nextRoleRecord: any = null;
    if (dto.roleId || dto.role) {
      nextRoleRecord = await this.resolveRoleRecord(dto.roleId || dto.role);
      if (!nextRoleRecord) {
        throw new BadRequestException(`Role '${dto.roleId || dto.role}' was not found.`);
      }
      if (
        nextRoleRecord.slug === 'super-admin' &&
        actorRoleName &&
        actorRoleName !== 'Super Admin' &&
        actorRoleName !== 'Central Admin'
      ) {
        throw new ForbiddenException('Only Super Admin or Central Admin can assign Super Admin.');
      }
    }

    const currentlySuperAdmin =
      dbUser?.adminRole?.slug === 'super-admin' ||
      (index >= 0 && creds[index].role === 'Super Admin');

    if (currentlySuperAdmin) {
      const droppingSuperAdmin =
        nextRoleRecord && nextRoleRecord.slug !== 'super-admin';
      const deactivatingSelf = dto.status && dto.status !== 'ACTIVE';
      if (droppingSuperAdmin || deactivatingSelf) {
        const superRole = await this.prisma.adminRole.findUnique({
          where: { slug: 'super-admin' },
        });
        const otherActiveSuperAdmins = superRole
          ? await this.prisma.user.count({
              where: {
                adminRoleId: superRole.id,
                status: 'ACTIVE',
                id: { not: dbUser?.id || '' },
              },
            })
          : 0;
        if (otherActiveSuperAdmins === 0) {
          throw new BadRequestException(
            'Cannot demote or suspend the last active Super Admin account.',
          );
        }
        if (dbUser && actorId && dbUser.id === actorId && droppingSuperAdmin) {
          throw new BadRequestException(
            'You cannot remove your own Super Admin privileges.',
          );
        }
      }
    }

    let updatedUser = dbUser;
    if (dbUser) {
      updatedUser = await this.prisma.user.update({
        where: { id: dbUser.id },
        data: {
          ...(nextRoleRecord ? { adminRoleId: nextRoleRecord.id } : {}),
          ...(dto.status ? { status: dto.status as any } : {}),
        },
        include: { adminRole: true, vendor: true },
      });

      if (dbUser.vendor && dto.status) {
        await this.prisma.vendor.update({
          where: { id: dbUser.vendor.id },
          data: {
            status: dto.status === 'ACTIVE' ? 'ACTIVE' : 'SUSPENDED',
            isOnline: dto.status === 'ACTIVE' ? dbUser.vendor.isOnline : false,
          },
        });
      }

      if (
        dbUser.firebaseUid &&
        !dbUser.firebaseUid.startsWith('fb-admin-') &&
        this.firebaseAdmin?.isInitialized?.() &&
        nextRoleRecord
      ) {
        await this.firebaseAdmin
          .setUserClaims(dbUser.firebaseUid, {
            role: dbUser.role,
            adminRole: nextRoleRecord.name,
          })
          .catch(() => {});
      }
    }

    if (index >= 0) {
      creds[index] = {
        ...creds[index],
        ...(nextRoleRecord ? { role: nextRoleRecord.name, roleId: nextRoleRecord.id } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      };
      await this.saveAdminCredentials(creds);
    }

    const effectiveRoleName =
      updatedUser?.adminRole?.name ||
      nextRoleRecord?.name ||
      (index >= 0 ? creds[index].role : 'Central Admin');

    return {
      success: true,
      message: `Access configuration for ${updatedUser?.name || creds[index]?.name} updated successfully.`,
      user: {
        id: updatedUser?.id || creds[index]?.id,
        name: updatedUser?.name || creds[index]?.name,
        email: updatedUser?.email || creds[index]?.email,
        role: effectiveRoleName,
        roleId: updatedUser?.adminRoleId || nextRoleRecord?.id || null,
        status: updatedUser?.status || creds[index]?.status || 'ACTIVE',
      },
    };
  }

  async listRoles() {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const [roles, creds] = await Promise.all([
      this.prisma.adminRole.findMany({
        include: {
          permissions: true,
          _count: { select: { users: true } },
        },
        orderBy: [{ isSystemProtected: 'desc' }, { createdAt: 'asc' }],
      }),
      this.getAdminCredentials(),
    ]);

    const totalModulesCount = ALL_RBAC_MODULES.length;
    const mapped = roles.map((r) => {
      const enabledModulesCount = r.permissions.filter(
        (p) => Array.isArray(p.actions) && p.actions.length > 0,
      ).length;
      const legacyCount = creds.filter(
        (c) =>
          !c.userId &&
          String(c.role || '').toLowerCase() === r.name.toLowerCase(),
      ).length;
      return {
        id: r.id,
        slug: r.slug,
        name: r.name,
        description: r.description,
        isSystemProtected: r.isSystemProtected,
        assignedUsersCount: (r._count?.users || 0) + legacyCount,
        enabledModulesCount,
        totalModulesCount,
      };
    });

    return {
      data: mapped,
      total: mapped.length,
      modules: RBAC_MODULE_GROUPS,
    };
  }

  async createRole(dto: CreateAdminRoleDto) {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const cleanName = dto.name.trim();
    const slug = toSlug(cleanName);
    if (!slug) {
      throw new BadRequestException('Role name must contain alphanumeric characters.');
    }

    const existing = await this.prisma.adminRole.findFirst({
      where: {
        OR: [{ slug }, { name: { equals: cleanName, mode: 'insensitive' } }],
      },
    });
    if (existing) {
      throw new BadRequestException(`A role named '${cleanName}' already exists.`);
    }

    const created = await this.prisma.adminRole.create({
      data: {
        name: cleanName,
        slug,
        description: dto.description?.trim() || '',
        isSystemProtected: false,
      },
    });

    const initialPermissions = dto.permissions || { dashboard: ['view'] };
    for (const [moduleKey, actions] of Object.entries(initialPermissions)) {
      if (Array.isArray(actions) && actions.length > 0) {
        await this.prisma.adminRolePermission.create({
          data: {
            roleId: created.id,
            moduleKey,
            actions,
          },
        });
      }
    }

    return {
      success: true,
      message: `Role '${created.name}' created successfully.`,
      role: created,
    };
  }

  async updateRole(id: string, dto: UpdateAdminRoleDto) {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const existing = await this.resolveRoleRecord(id);
    if (!existing) {
      throw new NotFoundException(`Role '${id}' was not found.`);
    }

    if (existing.isSystemProtected && dto.name && dto.name.trim() !== existing.name) {
      throw new BadRequestException(`System role '${existing.name}' cannot be renamed.`);
    }

    const nextName = dto.name?.trim() || existing.name;
    const updated = await this.prisma.adminRole.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
      },
    });

    return {
      success: true,
      message: `Role '${updated.name}' updated.`,
      role: updated,
    };
  }

  async deleteRole(id: string) {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const existing = await this.resolveRoleRecord(id);
    if (!existing) {
      throw new NotFoundException(`Role '${id}' was not found.`);
    }
    if (existing.isSystemProtected) {
      throw new BadRequestException(`Protected role '${existing.name}' cannot be deleted.`);
    }

    const assignedCount = await this.prisma.user.count({
      where: { adminRoleId: existing.id, status: { not: 'DELETED' } },
    });
    if (assignedCount > 0) {
      throw new BadRequestException(
        `Cannot delete '${existing.name}' while ${assignedCount} active user(s) are assigned to it.`,
      );
    }

    await this.prisma.adminRole.delete({ where: { id: existing.id } });
    return {
      success: true,
      message: `Role '${existing.name}' deleted.`,
    };
  }

  async getRolePermissions() {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const roles = await this.prisma.adminRole.findMany({
      include: { permissions: true },
      orderBy: [{ isSystemProtected: 'desc' }, { createdAt: 'asc' }],
    });

    const matrix: Record<string, Record<string, string[]>> = {};
    for (const r of roles) {
      const moduleMap: Record<string, string[]> = {};
      for (const p of r.permissions) {
        if (Array.isArray(p.actions)) {
          moduleMap[p.moduleKey] = p.actions.map(String);
        }
      }
      matrix[r.id] = moduleMap;
    }

    return {
      data: matrix,
      roles: roles.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        description: r.description,
        isSystemProtected: r.isSystemProtected,
      })),
      modules: RBAC_MODULE_GROUPS,
    };
  }

  async updateRolePermissions(
    dto: UpdateRolePermissionsDto,
    _actorId?: string,
    _actorName?: string,
  ) {
    this.ensureDb();
    await this.ensureDefaultRolesSeeded();

    const role = await this.resolveRoleRecord(dto.roleId);
    if (!role) {
      throw new NotFoundException(`Role '${dto.roleId}' was not found.`);
    }

    const sanitized: Record<string, string[]> = {};
    const validModuleIds = new Set(ALL_RBAC_MODULES.map((m) => m.moduleId));

    for (const [moduleKey, actions] of Object.entries(dto.permissions || {})) {
      if (!validModuleIds.has(moduleKey) || !Array.isArray(actions)) continue;
      const modSpec = ALL_RBAC_MODULES.find((m) => m.moduleId === moduleKey)!;
      const validActions = new Set<string>(modSpec.supportedActions.map((a) => a.key));
      const cleanActions = Array.from(new Set(actions.filter((a) => validActions.has(a))));
      if (cleanActions.length > 0) {
        sanitized[moduleKey] = cleanActions;
      }
    }

    // Lockout protection: Super Admin always retains roles_permissions & settings control
    if (role.slug === 'super-admin') {
      sanitized.roles_permissions = ['view', 'create', 'edit', 'delete'];
      sanitized.settings = ['view', 'edit'];
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.adminRolePermission.deleteMany({
        where: { roleId: role.id },
      });

      const rows = Object.entries(sanitized).map(([moduleKey, actions]) => ({
        roleId: role.id,
        moduleKey,
        actions,
      }));
      if (rows.length > 0) {
        await tx.adminRolePermission.createMany({ data: rows });
      }
    });

    return {
      success: true,
      message: `Permissions updated successfully for role '${role.name}'.`,
      roleId: role.id,
      permissions: sanitized,
    };
  }
}
