import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { Role } from '../enums/role.enum';
import { AuthenticatedUser } from '../decorators/current-user.decorator';
import { verifyJwtToken } from '../utils/crypto.util';
import { buildPhoneLookupCandidates } from '../utils/phone.util';
import { FirebaseAdminService } from '../../modules/auth/firebase-admin.service';
import { PrismaService } from '../../prisma/prisma.service';

const AUTH_USER_CACHE_TTL_MS = 30_000;
const authUserCache = new Map<string, { user: AuthenticatedUser; status: string; expiresAt: number }>();

export function invalidateAuthUserCache(userId?: string): void {
  if (!userId) {
    authUserCache.clear();
    return;
  }
  authUserCache.delete(`id:${userId}`);
  for (const [k, v] of authUserCache.entries()) {
    if (v.user.id === userId || v.user.firebaseUid === userId) {
      authUserCache.delete(k);
    }
  }
}

@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    @Optional() private readonly firebaseAdmin?: FirebaseAdminService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers?.authorization;

    if (!authHeader || typeof authHeader !== 'string') {
      throw new UnauthorizedException('Authorization header in Bearer token format is required');
    }

    if (!authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authorization header must be in Bearer token format');
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      throw new UnauthorizedException('Authentication token is missing');
    }

    if (
      token.startsWith('mock-') ||
      token === 'test_token' ||
      token === 'driver' ||
      token === 'admin' ||
      token === 'vendor' ||
      token.length < 15
    ) {
      throw new UnauthorizedException('Mock authentication tokens are rejected');
    }

    const jwtResult = verifyJwtToken(token);
    if (jwtResult.valid && jwtResult.payload) {
      const payload = jwtResult.payload;
      const userId = payload.sub || payload.uid;
      if (!userId) {
        throw new UnauthorizedException('Token payload missing subject identifier');
      }

      if (
        payload.jti &&
        this.prisma?.isConnectedToDb &&
        typeof (this.prisma as any).adminSession?.findUnique === 'function'
      ) {
        const sessionRow = await this.prisma.adminSession
          .findUnique({
            where: { tokenJti: String(payload.jti) },
            select: { id: true, isActive: true },
          })
          .catch(() => null);
        if (sessionRow && !sessionRow.isActive) {
          throw new UnauthorizedException('Admin session has been signed out or revoked.');
        }
        if (sessionRow?.isActive) {
          void this.prisma.adminSession
            .update({
              where: { id: sessionRow.id },
              data: { lastSeenAt: new Date() },
            })
            .catch(() => undefined);
        }
      }

      return this.resolveAndSetUser(request, userId, payload.email, payload.role, {
        name: payload.name || payload.displayName,
        phone: payload.phone,
        role: (payload.role as Role) || Role.CUSTOMER,
        driverId: payload.role === Role.DRIVER ? payload.driverId || undefined : undefined,
        vendorId: payload.role === Role.VENDOR ? payload.vendorId || undefined : undefined,
        adminRole: payload.adminRole || undefined,
      });
    }

    if (jwtResult.error === 'Token has expired') {
      throw new UnauthorizedException('Authentication token has expired');
    }

    // Check if token is an internal HMAC-SHA256 token (alg: HS256)
    // If an internal token failed signature verification, reject directly without forwarding to Firebase Admin
    let isInternalJwt = false;
    try {
      const parts = token.split('.');
      if (parts.length === 3) {
        const headerJson = Buffer.from(parts[0], 'base64url').toString('utf8');
        const header = JSON.parse(headerJson);
        if (header?.alg === 'HS256') {
          isInternalJwt = true;
        }
      }
    } catch {}

    if (isInternalJwt) {
      throw new UnauthorizedException(jwtResult.error || 'Invalid or malformed authentication token');
    }

    if (this.firebaseAdmin) {
      return this.verifyFirebaseToken(request, token);
    }

    throw new UnauthorizedException(jwtResult.error || 'Invalid or malformed authentication token');
  }

  private async verifyFirebaseToken(request: any, token: string): Promise<boolean> {
    try {
      const decoded = await this.firebaseAdmin!.verifyIdToken(token);
      if (!decoded || !decoded.uid) {
        throw new UnauthorizedException('Invalid Firebase ID token');
      }

      let role: Role = Role.CUSTOMER;
      let userId = decoded.uid;
      let name = decoded.name || 'Affordz User';
      let email = decoded.email;
      let phone = decoded.phoneNumber;
      let driverId: string | undefined;
      let vendorId: string | undefined;

      if (this.prisma) {
        if (!this.prisma.isConnectedToDb) {
          throw new ServiceUnavailableException('PostgreSQL database connection is unavailable.');
        }
        const canUseCache = process.env.NODE_ENV !== 'test';
        const fbCacheKey = `fb:${decoded.uid}`;
        const cached = canUseCache ? authUserCache.get(fbCacheKey) : undefined;
        if (cached && cached.expiresAt > Date.now()) {
          if (cached.status !== 'ACTIVE') {
            throw new ForbiddenException('Account is inactive or suspended');
          }
          request.user = { ...cached.user };
          return true;
        }

        const phoneCandidates = buildPhoneLookupCandidates(decoded.phoneNumber);
        const orClauses: any[] = [{ firebaseUid: decoded.uid }];
        if (decoded.email) {
          orClauses.push({ email: decoded.email.toLowerCase() });
        }
        if (phoneCandidates.length > 0) {
          orClauses.push(...phoneCandidates.map((p) => ({ phone: p })));
        }

        const dbUser = await this.prisma.user.findFirst({
          where: { OR: orClauses },
          select: {
            id: true,
            firebaseUid: true,
            role: true,
            status: true,
            name: true,
            email: true,
            phone: true,
            driverProfile: { select: { id: true } },
            vendor: { select: { id: true } },
          },
        });
        if (dbUser) {
          if (dbUser.status !== 'ACTIVE') {
            throw new ForbiddenException('Account is inactive or suspended');
          }
          userId = dbUser.id;
          role = dbUser.role as Role;
          name = dbUser.name;
          email = dbUser.email || email;
          phone = dbUser.phone || phone;
          driverId = dbUser.driverProfile?.id;
          vendorId = dbUser.vendor?.id;

          if (canUseCache) {
            const cachedUser: AuthenticatedUser = {
              id: userId,
              firebaseUid: decoded.uid,
              role,
              name,
              email,
              phone,
              driverId,
              vendorId,
            };
            authUserCache.set(fbCacheKey, {
              user: cachedUser,
              status: dbUser.status,
              expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS,
            });
            authUserCache.set(`id:${userId}`, {
              user: cachedUser,
              status: dbUser.status,
              expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS,
            });
          }
        }
      }

      request.user = {
        id: userId,
        firebaseUid: decoded.uid,
        role,
        name,
        email,
        phone,
        driverId,
        vendorId,
      } as AuthenticatedUser;

      return true;
    } catch (err) {
      if (
        err instanceof UnauthorizedException ||
        err instanceof ForbiddenException ||
        err instanceof ServiceUnavailableException
      ) {
        throw err;
      }
      throw new UnauthorizedException('Invalid or expired Firebase authentication token');
    }
  }

  private async resolveAndSetUser(
    request: any,
    userId: string,
    email: string | undefined,
    _role: string | undefined,
    claims: Partial<AuthenticatedUser>,
  ): Promise<boolean> {
    let resolvedUser: AuthenticatedUser = {
      id: userId,
      role: (claims.role as Role) || Role.CUSTOMER,
      name: claims.name || 'Affordz User',
      email: email || claims.email,
      phone: claims.phone,
      driverId: claims.driverId,
      vendorId: claims.vendorId,
      adminRole: claims.adminRole,
    };

    if (this.prisma) {
      if (!this.prisma.isConnectedToDb) {
        throw new ServiceUnavailableException('PostgreSQL database connection is unavailable.');
      }

      const canUseCache = process.env.NODE_ENV !== 'test';
      const idCacheKey = `id:${userId}`;
      const cached = canUseCache ? authUserCache.get(idCacheKey) : undefined;
      if (cached && cached.expiresAt > Date.now()) {
        if (cached.status !== 'ACTIVE') {
          throw new ForbiddenException('User account is not active');
        }
        request.user = {
          ...cached.user,
          adminRole: claims.adminRole ?? cached.user.adminRole,
        };
        return true;
      }

      const includeRelations =
        claims.role === Role.DRIVER
          ? { driverProfile: { select: { id: true } }, vendor: false }
          : claims.role === Role.VENDOR
            ? { driverProfile: false, vendor: { select: { id: true } } }
            : { driverProfile: false, vendor: false };

      let userRecord = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          firebaseUid: true,
          role: true,
          status: true,
          name: true,
          email: true,
          phone: true,
          ...(includeRelations.driverProfile
            ? { driverProfile: { select: { id: true } } }
            : {}),
          ...(includeRelations.vendor ? { vendor: { select: { id: true } } } : {}),
        },
      }) as any;

      if (!userRecord && email) {
        userRecord = await this.prisma.user.findUnique({
          where: { email: email.toLowerCase() },
          select: {
            id: true,
            firebaseUid: true,
            role: true,
            status: true,
            name: true,
            email: true,
            phone: true,
            driverProfile: { select: { id: true } },
            vendor: { select: { id: true } },
          },
        });
      }

      if (!userRecord) {
        throw new UnauthorizedException('User account no longer exists');
      }

      if (userRecord.status !== 'ACTIVE') {
        throw new ForbiddenException('User account is not active');
      }

      resolvedUser = {
        id: userRecord.id,
        firebaseUid: userRecord.firebaseUid || undefined,
        role: (userRecord.role as Role) || Role.CUSTOMER,
        name: userRecord.name || claims.name || 'Affordz User',
        email: userRecord.email || email,
        phone: userRecord.phone || claims.phone,
        driverId:
          userRecord.role === Role.DRIVER && userRecord.driverProfile
            ? userRecord.driverProfile.id
            : claims.driverId,
        vendorId:
          userRecord.role === Role.VENDOR && userRecord.vendor
            ? userRecord.vendor.id
            : claims.vendorId,
        adminRole: claims.adminRole,
      };

      if (canUseCache) {
        authUserCache.set(idCacheKey, {
          user: resolvedUser,
          status: userRecord.status,
          expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS,
        });
      }
    }

    request.user = resolvedUser;
    return true;
  }
}
