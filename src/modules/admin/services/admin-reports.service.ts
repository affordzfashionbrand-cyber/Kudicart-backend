import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { AdminQueryDto } from '../dto/admin-query.dto';

export interface DateWindowResult {
  rangeKey: string;
  startDate: Date | null;
  endDate: Date | null;
}

const VALID_REPORT_CATEGORIES = ['ORDERS', 'VENDORS', 'DRIVERS', 'REVIEWS', 'CATALOG', 'STOCKS'];

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class AdminReportsService {
  constructor(private readonly prisma: PrismaService) {}

  resolveDateWindow(query: AdminQueryDto): DateWindowResult {
    const rawRange = (query.period || query.dateRange || 'THIS_MONTH').trim().toUpperCase();
    const now = new Date();

    if (rawRange === 'ALL') {
      return { rangeKey: 'ALL', startDate: null, endDate: null };
    }

    if (rawRange === 'TODAY') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      return { rangeKey: 'TODAY', startDate: start, endDate: end };
    }

    if (rawRange === 'WEEK' || rawRange === 'THIS_WEEK') {
      const start = new Date(now);
      start.setDate(start.getDate() - 7);
      start.setHours(0, 0, 0, 0);
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      return { rangeKey: 'WEEK', startDate: start, endDate: end };
    }

    if (rawRange === 'CUSTOM') {
      const startRaw = query.startDate || query.start || query.from;
      const endRaw = query.endDate || query.end || query.to;
      if (!startRaw || !endRaw) {
        throw new BadRequestException('Both startDate and endDate are required for CUSTOM range.');
      }
      const start = new Date(startRaw);
      const end = new Date(endRaw);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        throw new BadRequestException('Invalid startDate or endDate provided for CUSTOM range.');
      }
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      if (start > end) {
        throw new BadRequestException('startDate must be before or equal to endDate.');
      }
      return { rangeKey: 'CUSTOM', startDate: start, endDate: end };
    }

    // Default: MONTH / THIS_MONTH
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return { rangeKey: 'MONTH', startDate: start, endDate: end };
  }

  private buildCreatedAtWhere(window: DateWindowResult) {
    if (!window.startDate && !window.endDate) return {};
    return {
      createdAt: {
        ...(window.startDate ? { gte: window.startDate } : {}),
        ...(window.endDate ? { lte: window.endDate } : {}),
      },
    };
  }

  async generateReport(category: string, query: AdminQueryDto) {
    if (!this.prisma.isConnectedToDb) {
      throw new ServiceUnavailableException('Database connection unavailable');
    }

    const rawCat = (category || 'ORDERS').trim().toUpperCase();
    const cat = rawCat === 'STOCKS' ? 'CATALOG' : rawCat;
    if (!VALID_REPORT_CATEGORIES.includes(rawCat)) {
      throw new BadRequestException(
        `Unknown report category '${category}'. Valid categories: ORDERS, VENDORS, DRIVERS, REVIEWS, CATALOG.`,
      );
    }

    const window = this.resolveDateWindow(query);
    const createdWhere = this.buildCreatedAtWhere(window);

    if (cat === 'ORDERS') {
      const orders = await this.prisma.order.findMany({
        where: createdWhere,
        include: {
          customer: true,
          vendor: { include: { categoryCommissions: true } },
          driver: true,
          driverProfile: true,
          items: { include: { product: { select: { categoryId: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      });

      const rows = orders.map((o) => {
        const computedItemCommission = o.items.reduce((sum, it: any) => {
          if (typeof it.commissionAmount === 'number') {
            return sum + it.commissionAmount;
          }
          const catMatch = o.vendor?.categoryCommissions?.find(
            (cc: any) => cc.categoryId === it.product?.categoryId,
          );
          const itemRate =
            typeof it.appliedCommissionRate === 'number'
              ? it.appliedCommissionRate
              : (catMatch?.commissionRate ?? o.vendor?.commissionRate ?? 12.5);
          return sum + (Number(it.price) || 0) * (it.quantity || 1) * (itemRate / 100);
        }, 0);
        const rate = o.vendor?.commissionRate ?? 12.5;
        const commission = Number(
          (o.items.length > 0
            ? computedItemCommission
            : (o.grandTotal || 0) * (rate / 100)
          ).toFixed(2),
        );
        return {
          orderId: o.orderNumber,
          dateTime: o.createdAt.toISOString(),
          customerName: o.customer?.name || 'Customer',
          vendorName: o.vendor?.storeName || 'Affordz Official Store',
          itemsCount: o.items.length,
          paymentMethod: o.paymentMethod,
          grossGmv: Number((o.grandTotal || 0).toFixed(2)),
          commission,
          deliveryPartner:
            o.driverProfile?.fullName || o.driver?.name || 'Unassigned',
          status: o.status,
        };
      });

      const grossGmv = Number(rows.reduce((s, r) => s + r.grossGmv, 0).toFixed(2));
      const totalCommission = Number(rows.reduce((s, r) => s + r.commission, 0).toFixed(2));
      const deliveredOrders = rows.filter((r) => r.status === 'DELIVERED').length;

      return {
        category: 'ORDERS',
        dateRange: window.rangeKey,
        startDate: window.startDate?.toISOString() || null,
        endDate: window.endDate?.toISOString() || null,
        total: rows.length,
        summary: {
          totalOrders: rows.length,
          deliveredOrders,
          grossGmv,
          totalCommission,
          averageOrderValue: rows.length > 0 ? Number((grossGmv / rows.length).toFixed(2)) : 0,
        },
        data: rows,
      };
    }

    if (cat === 'VENDORS') {
      const vendors = await this.prisma.vendor.findMany({
        include: {
          orders: {
            where: createdWhere,
            include: { items: true },
          },
          payouts: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: { storeName: 'asc' },
      });

      const rows = vendors.map((v) => {
        const deliveredOrders = v.orders.filter((o) => o.status === 'DELIVERED');
        const grossSales = Number(
          deliveredOrders.reduce((sum, o) => sum + (o.grandTotal || 0), 0).toFixed(2),
        );
        const commissionRate = v.commissionRate ?? 12.5;
        const trackedCommission = deliveredOrders.reduce(
          (sum, o) =>
            sum +
            o.items.reduce(
              (s, it: any) =>
                s +
                (typeof it.commissionAmount === 'number'
                  ? it.commissionAmount
                  : (Number(it.price) || 0) *
                    (it.quantity || 1) *
                    ((it.appliedCommissionRate ?? commissionRate) / 100)),
              0,
            ),
          0,
        );
        const commissionRetained = Number(
          (trackedCommission > 0
            ? trackedCommission
            : grossSales * (commissionRate / 100)
          ).toFixed(2),
        );
        const netPayable = Number((grossSales - commissionRetained).toFixed(2));
        return {
          vendorId: v.id,
          boutiqueName: v.storeName,
          operatingHub: v.operatingHub || 'Affordz Official Dark Store',
          totalOrders: v.orders.length,
          deliveredOrders: deliveredOrders.length,
          grossSales,
          commissionRate,
          commissionRetained,
          netPayable,
          settlementStatus: v.payouts[0]?.status || 'CYCLE_ACCRUING',
        };
      });

      return {
        category: 'VENDORS',
        dateRange: window.rangeKey,
        startDate: window.startDate?.toISOString() || null,
        endDate: window.endDate?.toISOString() || null,
        total: rows.length,
        summary: {
          totalVendors: rows.length,
          grossSales: Number(rows.reduce((s, r) => s + r.grossSales, 0).toFixed(2)),
          commissionRetained: Number(
            rows.reduce((s, r) => s + r.commissionRetained, 0).toFixed(2),
          ),
          netPayable: Number(rows.reduce((s, r) => s + r.netPayable, 0).toFixed(2)),
        },
        data: rows,
      };
    }

    if (cat === 'DRIVERS') {
      const defaultPayout = Number(process.env.DRIVER_BASE_PAYOUT_RUPEES) || 55;
      const [drivers, driverPayoutEntries, periodDeliveredOrders] = await Promise.all([
        this.prisma.driverProfile.findMany({
          include: { user: { select: { phone: true, status: true } } },
          orderBy: { fullName: 'asc' },
        }),
        this.prisma.ledgerEntry.findMany({
          where: {
            entryType: { in: ['DRIVER_PAYOUT', 'DRIVER_BONUS', 'SURGE_BONUS'] },
            ...createdWhere,
          },
          select: { driverId: true, amount: true },
        }),
        this.prisma.order.findMany({
          where: {
            status: 'DELIVERED',
            ...createdWhere,
          },
          select: { driverId: true, driverProfileId: true },
        }),
      ]);

      const payoutByDriver = new Map<string, number>();
      for (const entry of driverPayoutEntries) {
        if (!entry.driverId) continue;
        payoutByDriver.set(
          entry.driverId,
          (payoutByDriver.get(entry.driverId) || 0) + (Number(entry.amount) || 0),
        );
      }

      const runsInPeriod = new Map<string, number>();
      for (const ord of periodDeliveredOrders) {
        if (ord.driverProfileId) {
          runsInPeriod.set(
            ord.driverProfileId,
            (runsInPeriod.get(ord.driverProfileId) || 0) + 1,
          );
        } else if (ord.driverId) {
          runsInPeriod.set(ord.driverId, (runsInPeriod.get(ord.driverId) || 0) + 1);
        }
      }

      const rows = drivers.map((d) => {
        const completedRuns =
          window.rangeKey === 'ALL'
            ? d.completedDeliveries || 0
            : (runsInPeriod.get(d.id) ?? runsInPeriod.get(d.userId) ?? 0);
        const payoutTotal = Number(
          (
            payoutByDriver.get(d.id) ??
            payoutByDriver.get(d.userId) ??
            completedRuns * defaultPayout
          ).toFixed(2),
        );
        return {
          partnerId: d.id,
          name: d.fullName,
          phone: d.phone || d.user?.phone || '—',
          vehicleType: d.vehicleType || 'Two-Wheeler',
          kycStatus: d.kycStatus,
          completedRuns,
          payoutTotal,
          status:
            d.user?.status === 'SUSPENDED'
              ? 'Suspended'
              : d.isOnline
                ? 'Active'
                : 'Standby',
        };
      });

      return {
        category: 'DRIVERS',
        dateRange: window.rangeKey,
        startDate: window.startDate?.toISOString() || null,
        endDate: window.endDate?.toISOString() || null,
        total: rows.length,
        summary: {
          totalPartners: rows.length,
          activeOnline: rows.filter((r) => r.status === 'Active').length,
          completedRuns: rows.reduce((s, r) => s + r.completedRuns, 0),
          totalPayouts: Number(rows.reduce((s, r) => s + r.payoutTotal, 0).toFixed(2)),
        },
        data: rows,
      };
    }

    if (cat === 'REVIEWS') {
      const reviews = await this.prisma.review.findMany({
        where: createdWhere,
        include: {
          user: { select: { name: true, email: true } },
          product: { select: { title: true, sku: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      const rows = reviews.map((rev) => ({
        reviewId: rev.id,
        dateTime: rev.createdAt.toISOString(),
        productTitle: rev.product?.title || 'Product',
        sku: rev.product?.sku || '—',
        customerName: rev.user?.name || 'Customer',
        rating: rev.rating,
        comment: rev.comment || '',
        status: rev.status,
        flagReason: rev.flagReason || '',
      }));

      const totalRating = rows.reduce((s, r) => s + (Number(r.rating) || 0), 0);
      return {
        category: 'REVIEWS',
        dateRange: window.rangeKey,
        startDate: window.startDate?.toISOString() || null,
        endDate: window.endDate?.toISOString() || null,
        total: rows.length,
        summary: {
          totalReviews: rows.length,
          averageRating: rows.length > 0 ? Number((totalRating / rows.length).toFixed(2)) : 0,
          publishedCount: rows.filter((r) => r.status === 'PUBLISHED').length,
          flaggedCount: rows.filter((r) => r.status === 'FLAGGED').length,
        },
        data: rows,
      };
    }

    // CATALOG / STOCKS
    const [products, soldOrderItems] = await Promise.all([
      this.prisma.product.findMany({
        include: {
          vendor: true,
          darkStoreHub: true,
        },
        orderBy: { stockQuantity: 'asc' },
      }),
      this.prisma.orderItem.findMany({
        where: {
          order: {
            ...createdWhere,
            status: { notIn: ['CANCELLED', 'FAILED'] },
          },
        },
        select: { productId: true, quantity: true },
      }),
    ]);

    const soldByProduct = new Map<string, number>();
    for (const item of soldOrderItems) {
      if (!item.productId) continue;
      soldByProduct.set(
        item.productId,
        (soldByProduct.get(item.productId) || 0) + (item.quantity || 1),
      );
    }

    const rows = products.map((p) => ({
      sku: p.sku || `SKU-${p.id.toUpperCase()}`,
      title: p.title,
      brand: p.brand,
      vendor: p.vendor?.storeName || 'Affordz Official Store',
      nodeHub: p.darkStoreHub?.name || 'Unassigned',
      stockQty: p.stockQuantity,
      unitsSold: soldByProduct.get(p.id) || 0,
      lowStockAlert: p.stockQuantity <= 5,
      mrp: p.originalPrice || p.price,
      sellingPrice: p.price,
      status: p.listingStatus || 'ACTIVE',
    }));

    return {
      category: 'CATALOG',
      dateRange: window.rangeKey,
      startDate: window.startDate?.toISOString() || null,
      endDate: window.endDate?.toISOString() || null,
      total: rows.length,
      summary: {
        totalSkus: rows.length,
        totalUnitsInStock: rows.reduce((s, r) => s + (r.stockQty || 0), 0),
        lowStockSkus: rows.filter((r) => r.stockQty > 0 && r.stockQty <= 5).length,
        outOfStockSkus: rows.filter((r) => (r.stockQty || 0) <= 0).length,
        unitsSoldInPeriod: rows.reduce((s, r) => s + r.unitsSold, 0),
      },
      data: rows,
    };
  }

  async exportReportCsv(category: string, query: AdminQueryDto) {
    const report = await this.generateReport(category, query);
    const rows: Record<string, any>[] = Array.isArray(report.data) ? report.data : [];

    const headerKeys =
      rows.length > 0
        ? Object.keys(rows[0])
        : report.category === 'ORDERS'
          ? ['orderId', 'dateTime', 'customerName', 'vendorName', 'grossGmv', 'commission', 'status']
          : report.category === 'VENDORS'
            ? ['vendorId', 'boutiqueName', 'deliveredOrders', 'grossSales', 'commissionRetained', 'netPayable']
            : report.category === 'DRIVERS'
              ? ['partnerId', 'name', 'vehicleType', 'completedRuns', 'payoutTotal', 'status']
              : report.category === 'REVIEWS'
                ? ['reviewId', 'dateTime', 'productTitle', 'customerName', 'rating', 'comment', 'status', 'flagReason']
                : ['sku', 'title', 'vendor', 'nodeHub', 'stockQty', 'unitsSold', 'sellingPrice', 'status'];

    const lines = [
      headerKeys.map((h) => csvCell(h)).join(','),
      ...rows.map((r) => headerKeys.map((k) => csvCell(r[k])).join(',')),
    ];

    const dateStamp = new Date().toISOString().split('T')[0];
    return {
      filename: `kudicart_${report.category.toLowerCase()}_${report.dateRange.toLowerCase()}_${dateStamp}.csv`,
      csv: lines.join('\n'),
    };
  }
}
