import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { DeliveryAssignmentService } from '../orders/delivery-assignment.service';
import { OrderTransitionService } from '../orders/order-transition.service';
import { HomeContentService } from '../home-content/home-content.service';
import { computeTryAndBuyFinancials } from '../orders/order-pricing.util';
import { QueueJobType } from '../queue/queue.constants';
import { Role } from '../../common/enums/role.enum';
import { FirebaseAdminService } from '../auth/firebase-admin.service';
import { createJwtToken } from '../../common/utils/crypto.util';
import { buildPhoneLookupCandidates } from '../../common/utils/phone.util';

const VENDOR_ORDER_INCLUDE = {
  items: true,
  address: true,
  customer: {
    select: {
      id: true,
      name: true,
      phone: true,
    },
  },
  vendor: {
    select: {
      id: true,
      storeName: true,
      address: true,
      phone: true,
    },
  },
  driverProfile: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      vehicleType: true,
      vehicleRegistration: true,
      rating: true,
    },
  },
  history: {
    orderBy: { createdAt: 'asc' as const },
  },
  tryAndBuySession: true,
  dispatchAssignment: true,
};

@Injectable()
export class VendorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService,
    private readonly orderTransition: OrderTransitionService,
    @Optional() private readonly firebaseAdmin?: FirebaseAdminService,
    @Optional() private readonly homeContentService?: HomeContentService,
    @Optional() private readonly deliveryAssignment?: DeliveryAssignmentService,
  ) {}

  private ensureDbConnected() {
    if (!this.prisma.isConnectedToDb) {
      throw new ServiceUnavailableException('PostgreSQL database connection is unavailable.');
    }
  }

  private async resolveVendor(userId: string, _role: string) {
    const vendor = await this.prisma.vendor.findFirst({ where: { userId } });
    if (!vendor) {
      throw new ForbiddenException('Vendor store account is not linked to your user profile');
    }
    return vendor;
  }

  private async getAuthorizedOrder(userId: string, role: string, orderId: string) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);
    const cleanId = orderId.trim().replace(/^#/, '');

    const order = await this.prisma.order.findFirst({
      where: { OR: [{ id: orderId }, { id: cleanId }, { orderNumber: cleanId }] },
      include: VENDOR_ORDER_INCLUDE,
    });

    if (!order) {
      throw new NotFoundException(`Order '${orderId}' not found`);
    }

    if (order.vendorId !== vendor.id || order.fulfillmentType !== 'VENDOR') {
      throw new ForbiddenException('Order does not belong to your vendor store');
    }

    return order;
  }

  async loginFirebase(idToken: string) {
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
    const phoneCandidates = buildPhoneLookupCandidates(decoded.phoneNumber);
    const orClauses: any[] = [{ firebaseUid: decoded.uid }];
    if (emailNormalized) orClauses.push({ email: emailNormalized });
    if (phoneCandidates.length > 0) {
      orClauses.push(...phoneCandidates.map((p) => ({ phone: p })));
    }

    let user = await this.prisma.user.findFirst({
      where: { OR: orClauses },
      include: { vendor: true },
    });

    if (!user || (user.role !== Role.VENDOR && user.role !== Role.ADMIN)) {
      throw new ForbiddenException('No active vendor account is linked to this Firebase user');
    }
    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException('Vendor account is inactive or suspended');
    }
    if (!user.vendor && user.role !== Role.ADMIN) {
      throw new ForbiddenException('Vendor store profile not found for this account');
    }
    if (user.vendor && user.vendor.status === 'SUSPENDED') {
      throw new ForbiddenException('Vendor store has been suspended by administration');
    }

    if (user.firebaseUid.startsWith('fb-') && decoded.uid !== user.firebaseUid) {
      const uidTaken = await this.prisma.user.findUnique({ where: { firebaseUid: decoded.uid } });
      if (!uidTaken) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: { firebaseUid: decoded.uid },
          include: { vendor: true },
        });
      }
    }

    const vendor = user.vendor;
    const token = createJwtToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      vendorId: vendor?.id,
    });

    return {
      success: true,
      token,
      role: user.role,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        vendorId: vendor?.id || null,
      },
      vendor: vendor
        ? {
            id: vendor.id,
            storeName: vendor.storeName,
            status: vendor.status,
            operatingHub: vendor.operatingHub,
            category: vendor.category,
          }
        : null,
    };
  }

  async getProfile(userId: string) {
    this.ensureDbConnected();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { vendor: true },
    });
    if (!user || (user.role !== Role.VENDOR && user.role !== Role.ADMIN)) {
      throw new ForbiddenException('Vendor profile not found');
    }
    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException('Account is inactive or suspended');
    }

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatar: user.avatar,
        role: user.role,
        vendorId: user.vendor?.id || null,
      },
      vendor: user.vendor,
    };
  }

  async updateProfile(
    userId: string,
    dto: { name?: string; phone?: string; storeName?: string; contactPerson?: string; address?: string },
  ) {
    this.ensureDbConnected();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { vendor: true },
    });
    if (!user || (user.role !== Role.VENDOR && user.role !== Role.ADMIN)) {
      throw new ForbiddenException('Vendor profile not found');
    }

    const userData: Record<string, any> = {};
    if (dto.name !== undefined && dto.name.trim()) {
      userData.name = dto.name.trim();
    }
    if (dto.phone !== undefined) {
      userData.phone = dto.phone.trim() || null;
    }

    const updatedUser =
      Object.keys(userData).length > 0
        ? await this.prisma.user.update({ where: { id: user.id }, data: userData })
        : user;

    let updatedVendor = user.vendor;
    if (user.vendor) {
      const vendorData: Record<string, any> = {};
      if (dto.storeName !== undefined && dto.storeName.trim()) {
        vendorData.storeName = dto.storeName.trim();
      }
      if (dto.contactPerson !== undefined && dto.contactPerson.trim()) {
        vendorData.contactPerson = dto.contactPerson.trim();
      }
      if (dto.address !== undefined && dto.address.trim()) {
        vendorData.address = dto.address.trim();
      }
      if (dto.phone !== undefined && dto.phone.trim()) {
        vendorData.phone = dto.phone.trim();
      }
      if (Object.keys(vendorData).length > 0) {
        updatedVendor = await this.prisma.vendor.update({
          where: { id: user.vendor.id },
          data: vendorData,
        });
      }
    }

    return {
      success: true,
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        phone: updatedUser.phone,
        role: updatedUser.role,
        vendorId: updatedVendor?.id || null,
      },
      vendor: updatedVendor,
    };
  }

  async logout(userId: string) {
    this.ensureDbConnected();
    await this.prisma.auditLog
      .create({
        data: {
          userId,
          userRole: Role.VENDOR,
          action: 'VENDOR_LOGOUT',
          entityType: 'VendorAuth',
          entityId: userId,
          details: 'Vendor explicitly signed out of session',
        },
      })
      .catch(() => undefined);

    return {
      success: true,
      message: 'Signed out cleanly',
    };
  }

  async getOrders(userId: string, role: string, status?: string) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);

    const where: any = {
      vendorId: vendor.id,
      fulfillmentType: 'VENDOR',
    };
    if (status && status !== 'ALL') {
      where.status = status;
    }

    const orders = await this.prisma.order.findMany({
      where,
      include: VENDOR_ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });

    return {
      vendorId: vendor?.id || null,
      storeName: vendor?.storeName || 'Affordz Operations Store',
      orders: orders.map((o) => this.ordersService.formatOrderResponse(o, role, userId)),
    };
  }

  async getOrderById(userId: string, role: string, orderId: string) {
    const order = await this.getAuthorizedOrder(userId, role, orderId);
    return this.ordersService.formatOrderResponse(order, role, userId);
  }

  async acceptOrder(userId: string, role: string, orderId: string) {
    const order = await this.getAuthorizedOrder(userId, role, orderId);
    const updated = await this.orderTransition.executeTransition({
      orderId: order.id,
      nextStatus: 'ACCEPTED',
      actorRole: role === Role.ADMIN ? Role.ADMIN : Role.VENDOR,
      actorId: userId,
      note: 'Order accepted; delivery partner assignment triggered',
      auditAction: 'VENDOR_ORDER_ACCEPTED',
      triggerAutoAssignment: true,
    });
    return this.ordersService.formatOrderResponse(updated, role, userId);
  }

  async prepareOrder(userId: string, role: string, orderId: string) {
    const order = await this.getAuthorizedOrder(userId, role, orderId);
    const updated = await this.orderTransition.executeTransition({
      orderId: order.id,
      nextStatus: 'PACKING',
      actorRole: role === Role.ADMIN ? Role.ADMIN : Role.VENDOR,
      actorId: userId,
      note: 'Order is getting packed',
      auditAction: 'VENDOR_ORDER_PACKING',
    });
    return this.ordersService.formatOrderResponse(updated, role, userId);
  }

  async readyForPickup(userId: string, role: string, orderId: string) {
    const order = await this.getAuthorizedOrder(userId, role, orderId);
    let updated = await this.orderTransition.executeTransition({
      orderId: order.id,
      nextStatus: 'READY_FOR_PICKUP',
      actorRole: role === Role.ADMIN ? Role.ADMIN : Role.VENDOR,
      actorId: userId,
      note: 'Packed and ready for pickup by delivery partner',
      auditAction: 'VENDOR_ORDER_READY_FOR_PICKUP',
    });

    if (
      updated &&
      this.deliveryAssignment &&
      updated.deliveryAssignmentStatus !== 'ASSIGNED' &&
      updated.deliveryAssignmentStatus !== 'ACCEPTED_BY_DELIVERY_PARTNER'
    ) {
      const retry = await this.deliveryAssignment
        .retryOrderAssignment(updated.id, {
          actorId: userId,
          actorRole: role === Role.ADMIN ? Role.ADMIN : Role.VENDOR,
        })
        .catch(() => null);
      if (retry?.order) {
        updated = retry.order;
      }
    }

    return this.ordersService.formatOrderResponse(updated, role, userId);
  }

  async reconcileReturn(
    userId: string,
    role: string,
    orderId: string,
    note?: string,
  ) {
    const order = await this.getAuthorizedOrder(userId, role, orderId);
    if (order.status !== 'RETURNING') {
      throw new BadRequestException(
        `Store return reconciliation requires status RETURNING (current: ${order.status})`,
      );
    }

    const selections: Record<string, 'KEEP' | 'RETURN'> = {};
    for (const it of order.items || []) {
      selections[it.id] = it.tryAndBuyDecision === 'RETURN' ? 'RETURN' : 'KEEP';
    }

    const financials = computeTryAndBuyFinancials({
      order: {
        itemTotal: order.itemTotal,
        deliveryFee: order.deliveryFee,
        taxes: order.taxes,
        discountAmount: order.discountAmount,
        giftWrapFee: order.giftWrapFee,
        donationAmount: order.donationAmount,
        grandTotal: order.grandTotal,
        paymentMethod: order.paymentMethod,
      },
      items: (order.items || []).map((i: any) => ({
        id: i.id,
        price: i.price,
        quantity: i.quantity,
      })),
      selections,
    });

    const alreadyReconciled = order.tryAndBuySession?.storeReconciliationStatus === 'RECONCILED';
    const extraOutboxEvents =
      order.paymentMethod === 'RAZORPAY' && financials.refundAmount > 0 && !alreadyReconciled
        ? [
            {
              aggregateType: 'PAYMENT',
              eventType: QueueJobType.REFUND_PROCESSING,
              payload: {
                orderId: order.id,
                orderNumber: order.orderNumber,
                paymentId: order.razorpayPaymentId,
                refundAmount: financials.refundAmount,
                reason: 'Try & Buy return reconciliation refund',
                isTryAndBuy: true,
              },
            },
          ]
        : [];

    if (!alreadyReconciled) {
      await this.prisma.$transaction(async (tx) => {
        for (const returnedItem of financials.returnedItems) {
          const itemRow = (order.items || []).find((i: any) => i.id === returnedItem.id);
          if (itemRow) {
            await tx.product.updateMany({
              where: { id: itemRow.productId },
              data: { stockQuantity: { increment: itemRow.quantity || 1 } },
            });
          }
        }
        await tx.tryAndBuySession.upsert({
          where: { orderId: order.id },
          update: {
            stage: 'COMPLETED',
            storeReconciliationStatus: 'RECONCILED',
            storeReconciledAt: new Date(),
            finalPayableTotal: financials.finalPayableTotal,
            refundAmount: financials.refundAmount,
            paymentStatus:
              order.paymentMethod === 'RAZORPAY' && financials.refundAmount > 0
                ? 'REFUND_PENDING'
                : 'COMPLETED',
          },
          create: {
            orderId: order.id,
            driverId: order.driverId || null,
            driverProfileId: order.driverProfileId || null,
            stage: 'COMPLETED',
            storeReconciliationStatus: 'RECONCILED',
            storeReconciledAt: new Date(),
            finalPayableTotal: financials.finalPayableTotal,
            refundAmount: financials.refundAmount,
            paymentStatus:
              order.paymentMethod === 'RAZORPAY' && financials.refundAmount > 0
                ? 'REFUND_PENDING'
                : 'COMPLETED',
          },
        });
        if (order.driverProfileId) {
          await tx.driverProfile.update({
            where: { id: order.driverProfileId },
            data: { completedDeliveries: { increment: 1 }, availableSince: new Date() },
          });
        }
      });
    }

    const updated = await this.orderTransition.executeTransition({
      orderId: order.id,
      nextStatus: 'RETURNED',
      actorRole: role === Role.ADMIN ? Role.ADMIN : Role.VENDOR,
      actorId: userId,
      note:
        note?.trim() ||
        `Store return reconciled (${financials.returnedItems.length} returned, ${financials.keptItems.length} kept).`,
      auditAction: 'VENDOR_RETURN_RECONCILED',
      netKeptSubtotalForLedger: financials.netKeptSubtotalForCommission,
      extraOrderUpdate: {
        ...(order.paymentMethod === 'RAZORPAY' && financials.refundAmount > 0
          ? { paymentStatus: 'REFUND_PENDING' }
          : {}),
        ...(note?.trim() ? { returnReason: note.trim() } : {}),
      },
      extraOutboxEvents,
    });

    return this.ordersService.formatOrderResponse(updated, role, userId);
  }

  async rejectOrder(
    userId: string,
    role: string,
    orderId: string,
    reason?: string,
    expectedVersion?: number,
  ) {
    const order = await this.getAuthorizedOrder(userId, role, orderId);
    const rejectNote = reason?.trim() || 'Rejected by vendor before acceptance';
    const updated = await this.orderTransition.executeTransition({
      orderId: order.id,
      nextStatus: 'CANCELLED',
      actorRole: role === Role.ADMIN ? Role.ADMIN : Role.VENDOR,
      actorId: userId,
      note: rejectNote,
      expectedVersion,
      auditAction: 'VENDOR_ORDER_REJECTED',
      extraOrderUpdate: {
        rejectedByVendor: true,
        cancellationReason: rejectNote,
      },
    });
    return this.ordersService.formatOrderResponse(updated, role, userId);
  }

  async getStoreStatus(userId: string) {
    this.ensureDbConnected();
    const vendor = await this.prisma.vendor.findFirst({
      where: { userId },
      include: {
        categoryCommissions: { include: { category: true } },
      },
    });
    if (!vendor) {
      throw new ForbiddenException('Vendor store not linked to user');
    }

    let isCurrentlyOpen = vendor.isOnline;
    if (vendor.isOnline && vendor.autoScheduleEnabled && vendor.operatingHours) {
      const hoursMap = vendor.operatingHours as Record<string, any>;
      const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const currentDay = days[new Date().getDay()];
      const todaySchedule = hoursMap[currentDay];
      if (todaySchedule && todaySchedule.isOpen === false) {
        isCurrentlyOpen = false;
      }
    }

    return {
      vendorId: vendor.id,
      storeName: vendor.storeName,
      isOnline: vendor.isOnline,
      isCurrentlyOpen,
      autoScheduleEnabled: vendor.autoScheduleEnabled,
      operatingHours: vendor.operatingHours,
      notificationEmail: vendor.notificationEmail,
      categoryCommissions: vendor.categoryCommissions.map((cc) => ({
        id: cc.id,
        categoryId: cc.categoryId,
        categoryName: cc.category?.name || cc.categoryId,
        commissionRate: cc.commissionRate,
      })),
    };
  }

  async toggleStoreStatus(userId: string, isOnline: boolean) {
    this.ensureDbConnected();
    const vendor = await this.prisma.vendor.findFirst({ where: { userId } });
    if (!vendor) {
      throw new ForbiddenException('Vendor store not linked to user');
    }

    const updated = await this.prisma.vendor.update({
      where: { id: vendor.id },
      data: { isOnline: Boolean(isOnline) },
    });

    await this.prisma.auditLog.create({
      data: {
        userId,
        userRole: Role.VENDOR,
        action: 'VENDOR_STORE_STATUS_TOGGLED',
        entityType: 'Vendor',
        entityId: vendor.id,
        details: JSON.stringify({ previousStatus: vendor.isOnline, newStatus: updated.isOnline }),
      },
    });

    return {
      success: true,
      isOnline: updated.isOnline,
      message: updated.isOnline
        ? 'Store is now online and accepting orders.'
        : 'Store is now offline. Products will appear unavailable.',
    };
  }

  async updateOperatingHours(userId: string, body: { operatingHours: any; autoScheduleEnabled?: boolean }) {
    this.ensureDbConnected();
    const vendor = await this.prisma.vendor.findFirst({ where: { userId } });
    if (!vendor) {
      throw new ForbiddenException('Vendor store not linked to user');
    }

    const updated = await this.prisma.vendor.update({
      where: { id: vendor.id },
      data: {
        operatingHours: body.operatingHours,
        autoScheduleEnabled: body.autoScheduleEnabled !== undefined ? Boolean(body.autoScheduleEnabled) : undefined,
      },
    });

    return {
      success: true,
      operatingHours: updated.operatingHours,
      autoScheduleEnabled: updated.autoScheduleEnabled,
      message: 'Store operating hours saved successfully.',
    };
  }

  async getFinanceOverview(userId: string) {
    this.ensureDbConnected();
    const vendor = await this.prisma.vendor.findFirst({
      where: { userId },
      include: {
        categoryCommissions: { include: { category: true } },
        ledgerEntries: { orderBy: { createdAt: 'desc' } },
        payouts: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!vendor) {
      throw new ForbiddenException('Vendor store not linked to user');
    }

    let grossRevenue = 0;
    let commissionClaimed = 0;
    let netPayoutPayable = 0;

    for (const e of vendor.ledgerEntries) {
      if (e.entryType === 'ORDER_REVENUE') {
        grossRevenue += Number(e.amount) || 0;
      } else if (e.entryType === 'COMMISSION_DEDUCTED') {
        commissionClaimed += Math.abs(Number(e.amount) || 0);
      } else if (e.entryType === 'VENDOR_PAYOUT') {
        netPayoutPayable += Number(e.amount) || 0;
      }
    }

    const settledPayouts = vendor.payouts
      .filter((p) => p.status === 'SETTLED' || p.status === 'COMPLETED')
      .reduce((sum, p) => sum + p.amount, 0);

    const pendingBalance = Math.max(0, netPayoutPayable - settledPayouts);

    return {
      vendorId: vendor.id,
      storeName: vendor.storeName,
      grossRevenue: Math.round(grossRevenue * 100) / 100,
      commissionClaimed: Math.round(commissionClaimed * 100) / 100,
      netEarnings: Math.round(netPayoutPayable * 100) / 100,
      settledPayouts: Math.round(settledPayouts * 100) / 100,
      pendingBalance: Math.round(pendingBalance * 100) / 100,
      bankDetails: vendor.bankDetails,
      categoryCommissions: vendor.categoryCommissions.map((cc) => ({
        categoryId: cc.categoryId,
        categoryName: cc.category?.name || cc.categoryId,
        commissionRate: cc.commissionRate,
      })),
      recentTransactions: vendor.ledgerEntries.slice(0, 20).map((e) => ({
        id: e.id,
        orderId: e.orderId,
        entryType: e.entryType,
        amount: e.amount,
        description: e.description,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  async getProducts(userId: string, role: string, query?: any) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);
    const where: any = {
      vendorId: vendor.id,
      fulfillmentType: 'VENDOR',
    };
    if (query?.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { brand: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query?.categoryId) {
      where.categoryId = query.categoryId;
    }

    const products = await this.prisma.product.findMany({
      where,
      include: {
        category: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return {
      vendorId: vendor?.id || null,
      storeName: vendor?.storeName || 'Affordz Vendor',
      total: products.length,
      products: products.map((p) => ({
        id: p.id,
        title: p.title,
        brand: p.brand,
        categoryId: p.categoryId,
        categoryName: p.category?.name || 'Category',
        price: p.price,
        originalPrice: p.originalPrice,
        discount: p.discount,
        stockQuantity: p.stockQuantity,
        stockStatus: p.stockQuantity <= 0 ? 'OUT_OF_STOCK' : p.stockQuantity <= 5 ? 'LOW_STOCK' : 'IN_STOCK',
        listingStatus: p.listingStatus,
        image: p.image,
        sizes: p.sizes,
        fulfillmentType: p.fulfillmentType,
        createdAt: p.createdAt.toISOString(),
      })),
    };
  }

  async createProduct(userId: string, role: string, body: any) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);

    const title = String(body.title || '').trim();
    const categoryId = String(body.categoryId || '').trim();
    const price = Number(body.price);
    const originalPrice = Number(body.originalPrice || body.price);
    const stockQuantity = Number(body.stockQuantity ?? 10);

    if (!title) {
      throw new BadRequestException('Product title is required.');
    }
    if (!categoryId) {
      throw new BadRequestException('Product category is required.');
    }
    if (!Number.isFinite(price) || price <= 0) {
      throw new BadRequestException('Selling price must be greater than 0.');
    }
    if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
      throw new BadRequestException('Stock quantity must be 0 or greater.');
    }

    const category = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) {
      throw new BadRequestException('Selected category does not exist.');
    }

    const discountPct =
      originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;

    const product = await this.prisma.product.create({
      data: {
        vendorId: vendor.id,
        darkStoreHubId: null,
        fulfillmentType: 'VENDOR',
        categoryId,
        title,
        brand: String(body.brand || '').trim() || vendor.storeName,
        description: String(body.description || '').trim(),
        price,
        originalPrice: originalPrice >= price ? originalPrice : price,
        discount: body.discount || (discountPct > 0 ? `${discountPct}% OFF` : '0% OFF'),
        stockQuantity,
        listingStatus: body.listingStatus === 'DRAFT' ? 'DRAFT' : 'ACTIVE',
        sizes: Array.isArray(body.sizes) && body.sizes.length > 0 ? body.sizes : ['Free Size'],
        image:
          String(body.image || '').trim() ||
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=600&q=80',
        altText: title,
        galleryImages: Array.isArray(body.galleryImages) ? body.galleryImages : [],
        tags: Array.isArray(body.tags) ? body.tags : [],
        readyToShip: true,
      },
      include: { category: true },
    });

    return {
      success: true,
      message: `Product "${product.title}" created successfully.`,
      product,
    };
  }

  async updateProductStatus(userId: string, role: string, productId: string, status: string) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');
    if (product.vendorId !== vendor.id) {
      throw new ForbiddenException('Product does not belong to your boutique');
    }

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: { listingStatus: status },
    });
    return { success: true, product: updated };
  }

  async updateProductStock(userId: string, role: string, productId: string, stock: number) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');
    if (product.vendorId !== vendor.id) {
      throw new ForbiddenException('Product does not belong to your boutique');
    }

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: { stockQuantity: Number(stock) },
    });
    return { success: true, product: updated };
  }

  // --- Promotional Banners ---

  async getBanners(userId: string, role: string) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);
    const where: any = { vendorId: vendor.id };

    const banners = await this.prisma.homeBanner.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        vendor: { select: { id: true, storeName: true } },
      },
    });

    return {
      vendorId: vendor?.id || null,
      storeName: vendor?.storeName || 'All Vendors',
      banners,
    };
  }

  async getBannerEligibleTargets(userId: string, role: string) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);

    const vendorProducts = await this.prisma.product.findMany({
      where: {
        vendorId: vendor.id,
        fulfillmentType: 'VENDOR',
      },
      include: { category: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });

    const categoryMap = new Map<string, { id: string; name: string; productCount: number }>();
    for (const p of vendorProducts) {
      if (p.categoryId) {
        const existing = categoryMap.get(p.categoryId);
        if (existing) {
          existing.productCount += 1;
        } else {
          categoryMap.set(p.categoryId, {
            id: p.categoryId,
            name: p.category?.name || p.categoryId,
            productCount: 1,
          });
        }
      }
    }

    const placementSettings = this.homeContentService
      ? await this.homeContentService.getBannerPlacementSettings()
      : {
          HERO_CAROUSEL: { label: 'Home Hero Carousel', customerVisible: true, vendorAllowed: true },
          EDITORIAL_STRIP: { label: 'Editorial Strip', customerVisible: true, vendorAllowed: true },
          MODERN_REDEFINED: { label: 'Modern Redefined', customerVisible: true, vendorAllowed: false },
        };

    const allowedPlacements = Object.entries(placementSettings)
      .filter(([, cfg]: [string, any]) => cfg.customerVisible !== false && cfg.vendorAllowed !== false)
      .map(([key, cfg]: [string, any]) => ({
        value: key,
        label: cfg.label || key,
      }));

    return {
      vendorId: vendor.id,
      storeName: vendor.storeName,
      categories: Array.from(categoryMap.values()),
      products: vendorProducts.map((p) => ({
        id: p.id,
        title: p.title,
        price: p.price,
        categoryId: p.categoryId,
        categoryName: p.category?.name || 'Category',
        image: p.image,
      })),
      allowedPlacements,
    };
  }

  async createBanner(
    userId: string,
    role: string,
    body: {
      title?: string;
      title1?: string;
      subtitle?: string;
      title2?: string;
      discountText?: string;
      imageUrl: string;
      placement?: string;
      targetGender?: string;
      tag?: string;
      actionType?: string;
      actionValue?: string;
      categoryId?: string;
      productId?: string;
    },
  ) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);

    const title1 = String(body.title || body.title1 || '').trim();
    const imageUrl = String(body.imageUrl || '').trim();
    if (!title1) {
      throw new BadRequestException('Banner title is required.');
    }
    if (!imageUrl) {
      throw new BadRequestException('Banner image URL is required.');
    }

    const placementSettings = this.homeContentService
      ? await this.homeContentService.getBannerPlacementSettings()
      : null;
    const requestedPlacement = String(body.placement || 'HERO_CAROUSEL');
    const validPlacements = new Set(['HERO_CAROUSEL', 'EDITORIAL_STRIP', 'MODERN_REDEFINED']);
    if (!validPlacements.has(requestedPlacement)) {
      throw new BadRequestException('Invalid banner placement selected.');
    }
    if (placementSettings) {
      const cfg = (placementSettings as Record<string, any>)[requestedPlacement];
      if (!cfg || cfg.customerVisible === false || cfg.vendorAllowed === false) {
        throw new BadRequestException(
          `Placement "${requestedPlacement}" is currently disabled for vendor promotional banners by Central Admin.`,
        );
      }
    }

    const requestedActionType = String(body.actionType || '').trim().toUpperCase();
    if (requestedActionType !== 'CATEGORY' && requestedActionType !== 'PRODUCT') {
      throw new BadRequestException(
        'Vendors can only create Category banners or Product banners for their own catalog.',
      );
    }

    let targetCategoryId: string | null = null;
    let targetProductId: string | null = null;
    let resolvedActionValue = '';

    if (requestedActionType === 'PRODUCT') {
      const prodId = String(body.productId || body.actionValue || '').trim();
      if (!prodId) {
        throw new BadRequestException('Please select one of your boutique products for this banner.');
      }
      const ownedProduct = await this.prisma.product.findFirst({
        where: { id: prodId, vendorId: vendor.id, fulfillmentType: 'VENDOR' },
      });
      if (!ownedProduct) {
        throw new ForbiddenException(
          'You can only create product banners for products belonging to your own boutique.',
        );
      }
      targetProductId = ownedProduct.id;
      resolvedActionValue = ownedProduct.id;
    } else {
      const catId = String(body.categoryId || body.actionValue || '').trim();
      if (!catId) {
        throw new BadRequestException('Please select a category where your boutique has products.');
      }
      const ownedInCategory = await this.prisma.product.count({
        where: { vendorId: vendor.id, fulfillmentType: 'VENDOR', categoryId: catId },
      });
      if (ownedInCategory === 0) {
        throw new ForbiddenException(
          'You can only create category banners for categories in which your boutique has active products.',
        );
      }
      targetCategoryId = catId;
      resolvedActionValue = catId;
    }

    const discountText = body.discountText ? String(body.discountText).trim() : null;
    const tag = body.tag ? String(body.tag).trim() : discountText || vendor.storeName.toUpperCase();

    const banner = await this.prisma.homeBanner.create({
      data: {
        vendorId: vendor.id,
        placement: requestedPlacement as any,
        tag,
        title1,
        title2: body.subtitle || body.title2 ? String(body.subtitle || body.title2).trim() : null,
        discountText,
        imageUrl,
        targetGender: body.targetGender || 'All',
        actionType: requestedActionType as any,
        actionValue: resolvedActionValue,
        categoryId: targetCategoryId,
        productId: targetProductId,
        status: 'PENDING',
        isActive: false,
        displayOrder: 100,
      },
      include: {
        vendor: { select: { id: true, storeName: true } },
        category: { select: { id: true, name: true } },
        product: { select: { id: true, title: true } },
      },
    });

    await this.prisma.recordAuditEvent({
      actorId: userId,
      actorName: vendor.storeName,
      actionType: 'VENDOR_BANNER_SUBMITTED',
      entityId: banner.id,
      entityType: 'HomeBanner',
      summary: `Vendor ${vendor.storeName} submitted banner "${banner.title1}" for admin approval`,
    });

    return {
      success: true,
      message: 'Banner submitted for admin approval.',
      banner,
    };
  }

  async deleteBanner(userId: string, role: string, bannerId: string) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);
    const existing = await this.prisma.homeBanner.findUnique({ where: { id: bannerId } });
    if (!existing) {
      throw new NotFoundException(`Banner '${bannerId}' not found.`);
    }
    if (existing.vendorId !== vendor.id) {
      throw new ForbiddenException('Banner does not belong to your store.');
    }

    await this.prisma.homeBanner.delete({ where: { id: bannerId } });
    if (existing.status === 'APPROVED' && this.homeContentService) {
      await this.homeContentService.invalidateLayoutCache().catch(() => {});
    }

    return { success: true, message: 'Banner deleted.' };
  }

  // --- Vendor-Scoped Reviews ---

  async getReviews(
    userId: string,
    role: string,
    query?: { search?: string; rating?: string },
  ) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);

    const where: any = {
      product: {
        vendorId: vendor.id,
        fulfillmentType: 'VENDOR',
      },
      status: { not: 'REMOVED' },
    };

    if (query?.rating && query.rating !== 'ALL') {
      const num = Number(query.rating);
      if (Number.isFinite(num) && num >= 1 && num <= 5) {
        where.rating = num;
      }
    }

    if (query?.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { comment: { contains: q, mode: 'insensitive' } },
        { user: { name: { contains: q, mode: 'insensitive' } } },
        { product: { title: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [rows, allVendorReviews] = await Promise.all([
      this.prisma.review.findMany({
        where,
        include: {
          user: { select: { id: true, name: true } },
          product: { select: { id: true, title: true, image: true } },
          order: { select: { id: true, orderNumber: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.review.findMany({
        where: {
          product: { vendorId: vendor.id, fulfillmentType: 'VENDOR' },
          status: { not: 'REMOVED' },
        },
        select: { rating: true },
      }),
    ]);

    const totalAll = allVendorReviews.length;
    const sumAll = allVendorReviews.reduce((acc, r) => acc + r.rating, 0);
    const averageRating = totalAll > 0 ? Math.round((sumAll / totalAll) * 10) / 10 : 0;

    return {
      vendorId: vendor.id,
      storeName: vendor.storeName,
      metrics: {
        total: totalAll,
        averageRating,
        fiveStarCount: allVendorReviews.filter((r) => r.rating === 5).length,
        fourStarCount: allVendorReviews.filter((r) => r.rating === 4).length,
        threeStarCount: allVendorReviews.filter((r) => r.rating === 3).length,
        lowStarCount: allVendorReviews.filter((r) => r.rating <= 2).length,
      },
      reviews: rows.map((r) => ({
        id: r.id,
        customerName: r.user?.name || 'Verified Customer',
        productId: r.productId,
        productName: r.product?.title || 'Boutique Item',
        productImage: r.product?.image || null,
        orderNumber: r.order?.orderNumber || '',
        rating: r.rating,
        comment: r.comment,
        status: r.status,
        verified: Boolean(r.orderId),
        date: r.createdAt.toISOString(),
      })),
    };
  }

  // --- Vendor-Scoped Reports & Settlements ---

  async getReports(userId: string, role: string) {
    this.ensureDbConnected();
    const vendor = await this.resolveVendor(userId, role);

    const [finance, orders] = await Promise.all([
      this.getFinanceOverview(userId),
      this.prisma.order.findMany({
        where: { vendorId: vendor.id, fulfillmentType: 'VENDOR' },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          grandTotal: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const deliveredOrders = orders.filter((o) => o.status === 'DELIVERED');
    const cancelledOrders = orders.filter((o) => o.status === 'CANCELLED' || o.status === 'FAILED');
    const returnedOrders = orders.filter((o) => o.status === 'RETURNED' || o.status === 'RETURNING');

    return {
      ...finance,
      orderSummary: {
        totalOrders: orders.length,
        deliveredCount: deliveredOrders.length,
        cancelledCount: cancelledOrders.length,
        returnedCount: returnedOrders.length,
        deliveredGmv:
          Math.round(
            deliveredOrders.reduce((sum, o) => sum + Number(o.grandTotal || 0), 0) * 100,
          ) / 100,
      },
      recentOrders: orders.slice(0, 20).map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalAmount: Number(o.grandTotal || 0),
        createdAt: o.createdAt.toISOString(),
      })),
    };
  }

  async exportReportsCsv(userId: string, role: string) {
    const report = await this.getReports(userId, role);
    const headers = ['Date', 'Type', 'Order ID', 'Description', 'Amount (INR)'];
    const escapeCell = (val: unknown) => {
      const s = String(val ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = (report.recentTransactions || []).map((tx: any) =>
      [
        escapeCell(tx.createdAt),
        escapeCell(tx.entryType),
        escapeCell(tx.orderId || ''),
        escapeCell(tx.description || ''),
        escapeCell(tx.amount),
      ].join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    return {
      vendorId: report.vendorId,
      storeName: report.storeName,
      filename: `${report.storeName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-settlements.csv`,
      csv,
    };
  }
}
