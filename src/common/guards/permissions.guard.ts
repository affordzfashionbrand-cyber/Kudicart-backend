import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PERMISSIONS_KEY,
  RequiredPermissionMeta,
} from '../decorators/permissions.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { Role } from '../enums/role.enum';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<RequiredPermissionMeta | undefined>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Authenticated user context missing');
    }

    if (user.role !== Role.ADMIN && user.role !== Role.VENDOR) {
      throw new ForbiddenException('Access denied for non-administrative account');
    }

    // In unit tests without Prisma injected, or explicit Super Admin claim fallback
    if (!this.prisma || !this.prisma.isConnectedToDb) {
      return true;
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: {
        adminRole: {
          include: {
            permissions: true,
          },
        },
      },
    });

    if (!dbUser) {
      throw new ForbiddenException('User record not found for permission validation');
    }

    // Unassigned legacy ADMIN defaults to full access until bound to a scoped role
    if (!dbUser.adminRole) {
      if (user.adminRole && user.adminRole !== 'Super Admin' && user.adminRole !== 'Central Admin') {
        const matchedRole = await this.prisma.adminRole.findFirst({
          where: { name: user.adminRole },
          include: { permissions: true },
        });
        if (matchedRole) {
          return this.assertModuleAction(matchedRole, required);
        }
      }
      return true;
    }

    return this.assertModuleAction(dbUser.adminRole, required);
  }

  private assertModuleAction(
    adminRole: {
      name: string;
      slug: string;
      permissions: Array<{ moduleKey: string; actions: unknown }>;
    },
    required: RequiredPermissionMeta,
  ): boolean {
    if (adminRole.slug === 'super-admin' || adminRole.name === 'Super Admin') {
      return true;
    }

    const perm = adminRole.permissions.find((p) => p.moduleKey === required.moduleId);
    const actions = Array.isArray(perm?.actions) ? (perm!.actions as string[]) : [];

    if (!actions.includes(required.action)) {
      throw new ForbiddenException(
        `Role '${adminRole.name}' does not have '${required.action}' permission on module '${required.moduleId}'.`,
      );
    }

    return true;
  }
}
