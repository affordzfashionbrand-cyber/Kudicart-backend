import { Controller, Get, INestApplication, UseGuards } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request = require('supertest');
import { HealthController } from '../src/modules/health/health.controller';
import { PrismaService } from '../src/prisma/prisma.service';
import { QueueService } from '../src/modules/queue/queue.service';
import { FirebaseAdminService } from '../src/modules/auth/firebase-admin.service';
import { TrackingRealtimeGateway } from '../src/modules/orders/tracking-realtime.gateway';
import { FirebaseAuthGuard } from '../src/common/guards/auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { Roles } from '../src/common/decorators/roles.decorator';
import { RequirePermission } from '../src/common/decorators/permissions.decorator';
import { Role } from '../src/common/enums/role.enum';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { createJwtToken } from '../src/common/utils/crypto.util';

@Controller('e2e-protected')
@UseGuards(FirebaseAuthGuard, RolesGuard, PermissionsGuard)
class E2EProtectedController {
  @Get('reports')
  @Roles(Role.ADMIN)
  @RequirePermission('reports', 'view')
  getReports() {
    return { ok: true };
  }
}

describe('KudiCart Backend E2E (Health & Security Guards)', () => {
  let app: INestApplication;
  let mockPrisma: any;

  beforeAll(async () => {
    mockPrisma = {
      isConnectedToDb: true,
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
      adminSession: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
      },
      adminRole: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };

    const mockFirebaseAdmin = {
      isInitialized: jest.fn().mockReturnValue(true),
      isReady: jest.fn().mockReturnValue(true),
      verifyIdToken: jest.fn(),
    };

    const mockQueueService = {
      getQueueStatus: jest.fn().mockReturnValue({
        mode: 'in-memory',
        redisConnected: false,
        queues: {},
      }),
    };

    const mockTrackingGateway = {
      getActiveConnectionCount: jest.fn().mockReturnValue(0),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [HealthController, E2EProtectedController],
      providers: [
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QueueService, useValue: mockQueueService },
        { provide: FirebaseAdminService, useValue: mockFirebaseAdmin },
        { provide: TrackingRealtimeGateway, useValue: mockTrackingGateway },
        FirebaseAuthGuard,
        RolesGuard,
        PermissionsGuard,
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /health returns UP with autoDispatchDisabled invariant', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('UP');
    expect(res.body.service).toBe('kudicart-backend');
    expect(res.body.security?.autoDispatchDisabled).toBe(true);
  });

  it('GET /e2e-protected/reports rejects unauthenticated request with 401', async () => {
    await request(app.getHttpServer()).get('/e2e-protected/reports').expect(401);
  });

  it('GET /e2e-protected/reports rejects ADMIN with null adminRole (403)', async () => {
    const adminUser = {
      id: 'user-admin-1',
      email: 'admin@kudicart.com',
      role: Role.ADMIN,
      status: 'ACTIVE',
      adminRole: null,
    };
    mockPrisma.user.findFirst.mockResolvedValue(adminUser);
    mockPrisma.user.findUnique.mockResolvedValue(adminUser);

    const token = createJwtToken({
      sub: 'user-admin-1',
      email: 'admin@kudicart.com',
      role: Role.ADMIN,
    });

    await request(app.getHttpServer())
      .get('/e2e-protected/reports')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('GET /e2e-protected/reports allows ADMIN with explicit reports:view permission', async () => {
    const opsAdmin = {
      id: 'user-admin-2',
      email: 'ops@kudicart.com',
      role: Role.ADMIN,
      status: 'ACTIVE',
      adminRole: {
        id: 'role-ops',
        name: 'Ops Manager',
        slug: 'ops-manager',
        permissions: [{ moduleKey: 'reports', actions: ['view'] }],
      },
    };
    mockPrisma.user.findFirst.mockResolvedValue(opsAdmin);
    mockPrisma.user.findUnique.mockResolvedValue(opsAdmin);

    const token = createJwtToken({
      sub: 'user-admin-2',
      email: 'ops@kudicart.com',
      role: Role.ADMIN,
    });

    const res = await request(app.getHttpServer())
      .get('/e2e-protected/reports')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body).toEqual({ ok: true });
  });
});
