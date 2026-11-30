import {
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { AdminQueryDto } from '../dto/admin-query.dto';
import { UpdateSupportTicketDto } from '../dto/admin-domain.dto';
import { NotificationsService } from '../../notifications/notifications.service';
import { Role } from '../../../common/enums/role.enum';

function formatTimeAgo(dateValue?: Date | string | null): string {
  if (!dateValue) return 'Just now';
  const ts = dateValue instanceof Date ? dateValue.getTime() : new Date(dateValue).getTime();
  if (!Number.isFinite(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

@Injectable()
export class AdminSupportService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  private readonly ticketInclude = {
    user: {
      include: {
        driverProfile: true,
      },
    },
    order: {
      include: {
        items: true,
        address: true,
      },
    },
  } as const;

  private ensureDb() {
    if (!this.prisma.isConnectedToDb) {
      throw new ServiceUnavailableException('Database connection unavailable');
    }
  }

  private formatTicket(t: any) {
    const orderItems = Array.isArray(t.order?.items) ? t.order.items : [];
    const orderProductSummary =
      orderItems.length > 0
        ? orderItems
            .map((it: any) => `${it.quantity || 1}x ${it.title || 'Item'}`)
            .join(', ')
        : t.order?.orderNumber
          ? `Order #${t.order.orderNumber}`
          : 'General Support Inquiry';
    const addr = (t.order?.deliveryAddress as any) || t.order?.address || null;
    const locationParts = [addr?.locality, addr?.city].filter(Boolean);
    const isDriver = t.user?.role === Role.DRIVER || Boolean(t.user?.driverProfile);
    const driverProfile = t.user?.driverProfile || null;
    const location =
      locationParts.length > 0
        ? locationParts.join(', ')
        : isDriver
          ? driverProfile?.vehicleNumber || 'Driver Partner App'
          : 'Customer Account';

    return {
      id: t.id,
      userId: t.userId,
      ticketSource: (isDriver ? 'DRIVER' : 'CUSTOMER') as 'CUSTOMER' | 'DRIVER',
      requesterRole: t.user?.role || 'CUSTOMER',
      orderId: t.orderId,
      orderNumber: t.order?.orderNumber || '',
      orderAmount: Number(t.order?.grandTotal || 0),
      orderDeliveryStatus: t.order?.status || 'N/A',
      orderProductSummary,
      location,
      timeAgo: formatTimeAgo(t.createdAt),
      customerName: t.user?.name || (isDriver ? 'Delivery Partner' : 'Customer'),
      customerEmail: t.user?.email || '',
      customerPhone: t.user?.phone || '',
      customerTier: isDriver
        ? `Driver Partner (${driverProfile?.vehicleType || 'Courier'})`
        : 'Verified Customer',
      driverInfo: driverProfile
        ? {
            id: driverProfile.id,
            vehicleType: driverProfile.vehicleType || null,
            vehicleNumber: driverProfile.vehicleNumber || null,
            kycStatus: driverProfile.kycStatus || 'PENDING',
            isOnline: Boolean(driverProfile.isOnline),
          }
        : null,
      subject: t.title,
      title: t.title,
      description: t.description || '',
      category: t.category,
      priority: t.priority || 'MEDIUM',
      status: t.status,
      attachments: Array.isArray(t.attachments) ? t.attachments : [],
      assignee: t.assignee || 'Unassigned',
      resolutionRemarks: t.resolutionRemarks || null,
      resolutionNote: t.resolutionRemarks || null,
      resolvedAt: t.resolvedAt ? new Date(t.resolvedAt).toISOString() : null,
      createdAt: t.createdAt instanceof Date ? t.createdAt.toISOString() : t.createdAt,
      updatedAt: t.updatedAt instanceof Date ? t.updatedAt.toISOString() : t.updatedAt,
    };
  }

  async listTickets(query: AdminQueryDto) {
    this.ensureDb();

    const andConditions: any[] = [];

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      andConditions.push({
        OR: [
          { id: { contains: q, mode: 'insensitive' } },
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
          { user: { name: { contains: q, mode: 'insensitive' } } },
          { user: { email: { contains: q, mode: 'insensitive' } } },
          { user: { phone: { contains: q, mode: 'insensitive' } } },
          { order: { orderNumber: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    if (query.category && query.category !== 'ALL') {
      andConditions.push({ category: query.category });
    }

    if (query.priority && query.priority !== 'ALL') {
      andConditions.push({ priority: query.priority });
    }

    if (query.assignee && query.assignee !== 'ALL') {
      if (query.assignee === 'UNASSIGNED') {
        andConditions.push({
          OR: [{ assignee: null }, { assignee: '' }, { assignee: 'Unassigned' }],
        });
      } else {
        andConditions.push({
          assignee: { contains: query.assignee, mode: 'insensitive' },
        });
      }
    }

    const baseWithoutSource = andConditions.length > 0 ? { AND: andConditions } : {};
    const sourceNorm = (query.source || 'ALL').trim().toUpperCase();
    const sourceFilter =
      sourceNorm === 'DRIVER'
        ? {
            OR: [
              { user: { role: Role.DRIVER } },
              { user: { driverProfile: { isNot: null } } },
            ],
          }
        : sourceNorm === 'CUSTOMER'
          ? {
              AND: [
                { user: { role: Role.CUSTOMER } },
                { user: { driverProfile: { is: null } } },
              ],
            }
          : null;

    const baseWhere = sourceFilter
      ? { AND: [...andConditions, sourceFilter] }
      : baseWithoutSource;

    const filteredWhere = {
      ...(Object.keys(baseWhere).length > 0 ? baseWhere : {}),
      ...(query.status && query.status !== 'ALL' ? { status: query.status as any } : {}),
    };

    const [rows, allMatchingForCounts, allForSourceCounts] = await Promise.all([
      this.prisma.supportTicket.findMany({
        where: filteredWhere,
        include: this.ticketInclude,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.supportTicket.findMany({
        where: baseWhere,
        select: { status: true },
      }),
      this.prisma.supportTicket.findMany({
        where: baseWithoutSource,
        select: {
          user: {
            select: {
              role: true,
              driverProfile: { select: { id: true } },
            },
          },
        },
      }),
    ]);

    const tickets = rows.map((t) => this.formatTicket(t));
    const driverCount = allForSourceCounts.filter(
      (t) => t.user?.role === Role.DRIVER || Boolean(t.user?.driverProfile),
    ).length;

    return {
      data: tickets,
      total: tickets.length,
      counts: {
        all: allMatchingForCounts.length,
        open: allMatchingForCounts.filter((t) => t.status === 'OPEN').length,
        inProgress: allMatchingForCounts.filter((t) => t.status === 'IN_PROGRESS').length,
        resolved: allMatchingForCounts.filter((t) => t.status === 'RESOLVED').length,
        closed: allMatchingForCounts.filter((t) => t.status === 'CLOSED').length,
      },
      sourceCounts: {
        all: allForSourceCounts.length,
        customer: allForSourceCounts.length - driverCount,
        driver: driverCount,
      },
    };
  }

  async getTicketById(id: string) {
    this.ensureDb();

    const cleanId = id.trim().replace(/^#/, '');
    const ticket = await this.prisma.supportTicket.findFirst({
      where: {
        OR: [{ id }, { id: cleanId }],
      },
      include: this.ticketInclude,
    });

    if (!ticket) {
      throw new NotFoundException(`Support ticket '${id}' was not found.`);
    }

    return this.formatTicket(ticket);
  }

  async updateTicket(
    id: string,
    dto: UpdateSupportTicketDto,
    actorId?: string,
    actorName?: string,
  ) {
    this.ensureDb();

    const cleanId = id.trim().replace(/^#/, '');
    const existing = await this.prisma.supportTicket.findFirst({
      where: {
        OR: [{ id }, { id: cleanId }],
      },
      include: this.ticketInclude,
    });

    if (!existing) {
      throw new NotFoundException(`Support ticket '${id}' was not found.`);
    }

    const previousStatus = existing.status;
    const remarks =
      dto.resolutionRemarks !== undefined
        ? dto.resolutionRemarks
        : dto.resolutionNote !== undefined
          ? dto.resolutionNote
          : undefined;
    const nextStatus = dto.status || existing.status;
    const shouldResolve = nextStatus === 'RESOLVED' || nextStatus === 'CLOSED';

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.supportTicket.update({
        where: { id: existing.id },
        data: {
          ...(dto.status ? { status: dto.status } : {}),
          ...(dto.assignee !== undefined ? { assignee: dto.assignee } : {}),
          ...(remarks !== undefined ? { resolutionRemarks: remarks } : {}),
          ...(dto.status && shouldResolve && !existing.resolvedAt
            ? { resolvedAt: new Date() }
            : {}),
        },
        include: this.ticketInclude,
      });

      await tx.auditLog.create({
        data: {
          userId: actorId || 'ADMIN',
          userEmail: actorName || null,
          userRole: 'ADMIN',
          action: 'SUPPORT_TICKET_UPDATED',
          entityType: 'SupportTicket',
          entityId: existing.id,
          details: JSON.stringify({
            previousStatus,
            newStatus: row.status,
            assignee: row.assignee,
            resolutionRemarks: row.resolutionRemarks,
            subject: existing.title,
          }),
        },
      });

      return row;
    });

    if (this.notificationsService && updated.userId) {
      const isDriverTicket =
        updated.user?.role === Role.DRIVER || Boolean(updated.user?.driverProfile);
      const statusLabel = updated.status.replace(/_/g, ' ');
      const bodyText = updated.resolutionRemarks
        ? `Support update (${statusLabel}): ${updated.resolutionRemarks}`
        : `Your support ticket #${updated.id} is now ${statusLabel}.`;
      void this.notificationsService
        .sendNotification({
          recipientUserId: updated.userId,
          recipientRole: isDriverTicket ? Role.DRIVER : Role.CUSTOMER,
          category: 'ALERT',
          title: isDriverTicket
            ? `Driver Support Update • #${updated.id}`
            : `Concierge Update • #${updated.id}`,
          body: bodyText,
          data: {
            ticketId: updated.id,
            ticketSource: isDriverTicket ? 'DRIVER' : 'CUSTOMER',
            ...(updated.orderId ? { orderId: updated.orderId } : {}),
            route: isDriverTicket ? '/profile/help-support' : '/support',
          },
        })
        .catch(() => {});
    }

    return {
      success: true,
      message: `Support ticket #${updated.id} updated successfully.`,
      ticket: this.formatTicket(updated),
    };
  }
}

