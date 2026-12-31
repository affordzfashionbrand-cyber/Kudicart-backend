import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { Role } from '../../common/enums/role.enum';

export const CANONICAL_SUPPORT_CATEGORIES = [
  'DELIVERY',
  'TRY_AND_BUY',
  'ORDER_ISSUE',
  'PAYMENT_REFUND',
  'PRODUCT_QUALITY',
  'ACCOUNT',
  'GENERAL',
  'PAYOUT',
  'SHIFT',
  'VEHICLE',
  'KYC',
  'DISPATCH',
] as const;

export type CanonicalSupportCategory = (typeof CANONICAL_SUPPORT_CATEGORIES)[number];

const CATEGORY_ALIAS_MAP: Record<string, CanonicalSupportCategory> = {
  DELIVERY: 'DELIVERY',
  'DELIVERY ISSUE': 'DELIVERY',
  'DELIVERY & RIDER HELP': 'DELIVERY',
  DELIVERY_RIDER_HELP: 'DELIVERY',
  'LATE DELIVERY': 'DELIVERY',
  TRY_AND_BUY: 'TRY_AND_BUY',
  'TRY & BUY': 'TRY_AND_BUY',
  'TRY AND BUY': 'TRY_AND_BUY',
  ORDER_ISSUE: 'ORDER_ISSUE',
  ORDER: 'ORDER_ISSUE',
  'ORDER ISSUE': 'ORDER_ISSUE',
  'DAMAGED / WRONG ITEM': 'ORDER_ISSUE',
  'WRONG ITEM': 'ORDER_ISSUE',
  PAYMENT_REFUND: 'PAYMENT_REFUND',
  PAYMENT: 'PAYMENT_REFUND',
  REFUND: 'PAYMENT_REFUND',
  'PAYMENT & REFUND': 'PAYMENT_REFUND',
  'PAYMENT / REFUND': 'PAYMENT_REFUND',
  PRODUCT_QUALITY: 'PRODUCT_QUALITY',
  QUALITY: 'PRODUCT_QUALITY',
  'PRODUCT QUALITY': 'PRODUCT_QUALITY',
  SIZING: 'PRODUCT_QUALITY',
  ACCOUNT: 'ACCOUNT',
  'ACCOUNT & APP': 'ACCOUNT',
  ACCOUNT_APP: 'ACCOUNT',
  PROFILE: 'ACCOUNT',
  PAYOUT: 'PAYOUT',
  EARNINGS: 'PAYOUT',
  'PAYOUTS & EARNINGS': 'PAYOUT',
  SETTLEMENT: 'PAYOUT',
  SHIFT: 'SHIFT',
  DUTY: 'SHIFT',
  VEHICLE: 'VEHICLE',
  KYC: 'KYC',
  DOCUMENTS: 'KYC',
  VERIFICATION: 'KYC',
  DISPATCH: 'DISPATCH',
  ASSIGNMENT: 'DISPATCH',
  GENERAL: 'GENERAL',
  OTHER: 'GENERAL',
};

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  private ensureDbConnected() {
    if (!this.prisma.isConnectedToDb) {
      throw new ServiceUnavailableException('PostgreSQL database connection is unavailable.');
    }
  }

  private async resolveCanonicalUser(
    userId: string,
  ): Promise<{ id: string; role: string; isDriver: boolean }> {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ id: userId }, { firebaseUid: userId }],
      },
      select: {
        id: true,
        role: true,
        driverProfile: { select: { id: true } },
      },
    });

    if (!user) {
      throw new NotFoundException('Authenticated user profile not found.');
    }

    return {
      id: user.id,
      role: user.role,
      isDriver: user.role === Role.DRIVER || Boolean(user.driverProfile),
    };
  }

  private async resolveCanonicalUserId(userId: string): Promise<string> {
    const resolved = await this.resolveCanonicalUser(userId);
    return resolved.id;
  }

  private normalizeCategory(rawCategory: string): CanonicalSupportCategory {
    const normalizedKey = rawCategory.trim().toUpperCase().replace(/\s+/g, ' ');
    const mapped =
      CATEGORY_ALIAS_MAP[normalizedKey] ||
      CATEGORY_ALIAS_MAP[normalizedKey.replace(/[^A-Z]+/g, '_')];
    if (!mapped) {
      throw new BadRequestException(
        `Unsupported support category '${rawCategory}'. Expected one of: ${CANONICAL_SUPPORT_CATEGORIES.join(', ')}`,
      );
    }
    return mapped;
  }

  private normalizePriority(priority?: string): 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT' {
    if (!priority) return 'NORMAL';
    const upper = priority.trim().toUpperCase();
    if (upper === 'MEDIUM') return 'NORMAL';
    if (upper === 'LOW' || upper === 'NORMAL' || upper === 'HIGH' || upper === 'URGENT') {
      return upper;
    }
    throw new BadRequestException(
      `Unsupported priority '${priority}'. Expected LOW, NORMAL, HIGH, or URGENT.`,
    );
  }

  async createTicket(userId: string, dto: CreateTicketDto) {
    this.ensureDbConnected();

    const canonicalUser = await this.resolveCanonicalUser(userId);
    const canonicalUserId = canonicalUser.id;
    const category = this.normalizeCategory(dto.category);
    const priority = this.normalizePriority(dto.priority);

    let resolvedOrderId: string | null = null;
    if (dto.orderId && dto.orderId.trim().length > 0) {
      const order = await this.prisma.order.findFirst({
        where: {
          OR: [{ id: dto.orderId.trim() }, { orderNumber: dto.orderId.trim() }],
        },
        select: {
          id: true,
          customerId: true,
          driverId: true,
          driverProfile: { select: { userId: true } },
        },
      });

      if (!order) {
        throw new NotFoundException(`Order '${dto.orderId}' not found.`);
      }

      const isOwner =
        order.customerId === canonicalUserId ||
        order.driverId === canonicalUserId ||
        order.driverProfile?.userId === canonicalUserId;
      if (!isOwner) {
        throw new ForbiddenException('You can only open order support tickets for your own orders.');
      }

      resolvedOrderId = order.id;
    }

    const attachments = Array.isArray(dto.attachments)
      ? dto.attachments.map((att) => ({
          url: att.url,
          path: att.path || undefined,
          name: att.name,
          mimeType: att.mimeType,
          mediaType:
            att.mediaType || (att.mimeType?.toLowerCase().startsWith('video/') ? 'video' : 'image'),
          sizeBytes: att.sizeBytes ?? undefined,
        }))
      : undefined;

    const created = await this.prisma.supportTicket.create({
      data: {
        id: `tkt-${randomUUID().slice(0, 8)}`,
        userId: canonicalUserId,
        orderId: resolvedOrderId,
        title: dto.title.trim(),
        description: dto.description?.trim() || '',
        category,
        priority,
        status: 'OPEN',
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
      },
    });

    if (this.notificationsService) {
      const sourceTag = canonicalUser.isDriver ? 'Driver Support' : 'Customer Support';
      void this.notificationsService
        .sendNotification({
          recipientRole: Role.ADMIN,
          category: 'ALERT',
          title: `[${sourceTag}] New Ticket #${created.id}`,
          body: `${created.title} (${priority} • ${category})`,
          data: {
            ticketId: created.id,
            ticketSource: canonicalUser.isDriver ? 'DRIVER' : 'CUSTOMER',
            ...(resolvedOrderId ? { orderId: resolvedOrderId } : {}),
            route: `/admin/support?source=${canonicalUser.isDriver ? 'DRIVER' : 'CUSTOMER'}`,
          },
        })
        .catch(() => {});
    }

    return created;
  }

  async getTickets(userId: string) {
    this.ensureDbConnected();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ id: userId }, { firebaseUid: userId }],
      },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('Authenticated user profile not found.');
    }

    return this.prisma.supportTicket.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getTicketById(userId: string, id: string) {
    this.ensureDbConnected();
    const canonicalUserId = await this.resolveCanonicalUserId(userId);

    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id },
    });

    if (!ticket) {
      throw new NotFoundException(`Support ticket '${id}' not found.`);
    }

    if (ticket.userId !== canonicalUserId) {
      throw new ForbiddenException('Access denied for this support ticket.');
    }

    return ticket;
  }
}
