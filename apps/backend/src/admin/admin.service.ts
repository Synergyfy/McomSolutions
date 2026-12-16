import { Injectable, NotFoundException, BadRequestException, ConflictException, UnauthorizedException, OnModuleInit, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { LocationAggregationService } from '../geography/location-aggregation.service';
import { LocationAssignmentService } from '../geography/location-assignment.service';
import { UkReferenceDataService } from '../geography/uk-reference-data.service';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { Prisma, Role, MembershipPaymentPlan, PaymentPriceMode, PlanTier, MembershipTier } from '@prisma/client';
import { accessTtlSeconds, hashRefreshToken, refreshTtlSeconds } from '../auth/refresh-session.util';
import { rethrowAsConflictOnUniqueViolation } from '../common/prisma-errors.util';
import { generateUniqueReferralCode } from '../common/referral/referral.util';
import { ProfileSyncService } from '../profile-sync/profile-sync.service';
import { RedisService } from '../redis/redis.service';
import { invalidatePublicCatalogCache } from '../common/cache/public-catalog-cache';
import {
  allowedSplit,
  normalizePaymentPlan,
  normalizePlanTier,
  planTierDisplay,
  planTierLabel,
  resolveOptionPrice,
} from '../pricing/payment-option.util';
import type { MembershipWhitelabelPlatformInputDto, PlanTierInputDto, WhitelabelPlatformInputDto } from './dto/admin.dto';
import {
  CreateBusinessUserDto,
  CreateCustomerUserDto,
  CreateAgentUserDto,
  CreateConsultantUserDto,
  CreateAccountManagerDto,
  CreateMembershipPlanDto,
  CreateAccessPlanDto,
  UpdateAccessPlanDto,
  CreateSubscriptionDto,
  UpdateSubscriptionDto,
  UpdateEcosystemPlatformDto,
  CreatePlatformLaunchRuleDto,
  UpdatePermissionRoleDto,
  RecordPaymentDto,
  UpdatePaymentStatusDto,
  CreateBroadcastNotificationDto,
  UpdateSupportTicketDto,
  UpdateSystemSettingsDto,
  CreateBoroughDto,
  CreateHighStreetDto,
  CreateLocalMallDto,
  CreateCityDto,
  UpdateCityDto,
  AssignedUsersQueryDto,
  BackfillBusinessLocationsDto,
  ImportUkReferenceDataDto,
  AdminQueryDto,
  UpdateMembershipPlanDto,
  UpdateBoroughDto,
  UpdateHighStreetDto,
  UpdateLocalMallDto,
  UpdatePlatformLaunchRuleDto,
  UpdateBroadcastNotificationDto,
  ClearAuditLogsDto,
  UpdateWhitelabelAccessDto,
} from './dto/admin.dto';

export interface AdminStatsResult {
  success: boolean;
  data: {
    ecosystemStats: {
      totalBusinesses: number;
      totalCustomers: number;
      totalAgents: number;
      totalConsultants: number;
      totalAccountManagers: number;
      totalPlatformUsers: number;
    };
    membershipStats: {
      active: number;
      expired: number;
      pending: number;
      cancelled: number;
    };
    revenueStats: {
      todayRevenue: number;
      monthlyRevenue: number;
      totalCompleted: number;
      recurringRevenue: number;
    };
    platforms: { id: string; name: string; totalUsers: number }[];
  };
}

export interface AssignedUserRow {
  id: string;
  userType: 'BUSINESS' | 'AGENT' | 'CONSULTANT' | 'ACCOUNT_MANAGER';
  businessName: string;
  email: string;
  phone: string | null;
  postcode: string | null;
  category: string | null;
  createdAt: Date;
  user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  } | null;
}

/**
 * Recursively converts snake_case keys returned by raw SQL JSON into the
 * camelCase shape the frontend already consumes from Prisma models.
 */
function camelizeKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => camelizeKeys(item)) as unknown as T;
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      output[key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())] = camelizeKeys(nested);
    }
    return output as T;
  }
  return value;
}

function sortByDateDesc<T extends Record<string, unknown>>(
  rows: T[],
  field: 'createdAt' | 'assignedAt' | 'startedAt' = 'createdAt',
): T[] {
  return [...rows].sort((a, b) => {
    const aTime = a[field] ? new Date(String(a[field])).getTime() : 0;
    const bTime = b[field] ? new Date(String(b[field])).getTime() : 0;
    return bTime - aTime;
  });
}

/**
 * The admin user drill-down needs data from ~20 tables. Against the deployed
 * Supabase pooler each Prisma query costs a full network round-trip (~200ms),
 * so the previous 15-17 query fan-out took 6-9 seconds even though the actual
 * SQL runs in under a millisecond (tables hold < 200 rows).
 *
 * This single statement returns every section as JSON rows (`section`,
 * `payload`) so the whole page is one round-trip. Keys are camelized in code.
 * Soft-delete filters mirror the Prisma client extensions.
 */
const ADMIN_FULL_PROFILE_SQL = `
WITH me AS (
  SELECT id FROM "User" WHERE id = $1 AND deleted_at IS NULL
), b AS (
  SELECT * FROM "BusinessProfile" WHERE "userId" = $1 AND deleted_at IS NULL
)
SELECT 'account'::text AS section, to_jsonb(u) - 'password' AS payload
  FROM "User" u JOIN me ON me.id = u.id
UNION ALL
SELECT 'referredBy', to_jsonb(r) - 'password'
  FROM "User" r WHERE r.id = (SELECT referred_by_id FROM "User" WHERE id = $1)
UNION ALL
SELECT 'businessProfile', to_jsonb(b) || jsonb_build_object(
  'accountManager', (SELECT to_jsonb(am) - 'password' FROM "User" am WHERE am.id = b.account_manager_id),
  'city', (SELECT to_jsonb(x) FROM cities x WHERE x.id = b.city_id),
  'borough', (SELECT to_jsonb(x) FROM boroughs x WHERE x.id = b.borough_id),
  'highStreet', (SELECT to_jsonb(x) FROM high_streets x WHERE x.id = b.high_street_id),
  'localMall', (SELECT to_jsonb(x) FROM local_malls x WHERE x.id = b."localMallId"),
  'sector', (SELECT to_jsonb(x) FROM sectors x WHERE x.id = b.sector_id),
  'categoryRef', (SELECT to_jsonb(x) FROM categories x WHERE x.id = b.category_id),
  'subCategoryRef', (SELECT to_jsonb(x) FROM sub_categories x WHERE x.id = b.sub_category_id)
) FROM b
UNION ALL
SELECT 'customerProfile', to_jsonb(c) || jsonb_build_object(
  'city', (SELECT to_jsonb(x) FROM cities x WHERE x.id = c.city_id),
  'borough', (SELECT to_jsonb(x) FROM boroughs x WHERE x.id = c.borough_id),
  'highStreet', (SELECT to_jsonb(x) FROM high_streets x WHERE x.id = c.high_street_id),
  'localMall', (SELECT to_jsonb(x) FROM local_malls x WHERE x.id = c.local_mall_id)
) FROM customer_profiles c WHERE c.user_id = $1 AND c.deleted_at IS NULL
UNION ALL
SELECT 'agentProfile', to_jsonb(a) || jsonb_build_object(
  'city', (SELECT to_jsonb(x) FROM cities x WHERE x.id = a.city_id),
  'borough', (SELECT to_jsonb(x) FROM boroughs x WHERE x.id = a.borough_id),
  'highStreet', (SELECT to_jsonb(x) FROM high_streets x WHERE x.id = a.high_street_id),
  'localMall', (SELECT to_jsonb(x) FROM local_malls x WHERE x.id = a.local_mall_id)
) FROM agent_profiles a WHERE a.user_id = $1 AND a.deleted_at IS NULL
UNION ALL
SELECT 'consultantProfile', to_jsonb(a) || jsonb_build_object(
  'city', (SELECT to_jsonb(x) FROM cities x WHERE x.id = a.city_id),
  'borough', (SELECT to_jsonb(x) FROM boroughs x WHERE x.id = a.borough_id),
  'highStreet', (SELECT to_jsonb(x) FROM high_streets x WHERE x.id = a.high_street_id),
  'localMall', (SELECT to_jsonb(x) FROM local_malls x WHERE x.id = a.local_mall_id)
) FROM consultant_profiles a WHERE a.user_id = $1 AND a.deleted_at IS NULL
UNION ALL
SELECT 'accountManagerProfile', to_jsonb(a) || jsonb_build_object(
  'city', (SELECT to_jsonb(x) FROM cities x WHERE x.id = a.city_id),
  'borough', (SELECT to_jsonb(x) FROM boroughs x WHERE x.id = a.borough_id),
  'highStreet', (SELECT to_jsonb(x) FROM high_streets x WHERE x.id = a.high_street_id),
  'localMall', (SELECT to_jsonb(x) FROM local_malls x WHERE x.id = a.local_mall_id)
) FROM account_manager_profiles a WHERE a.user_id = $1 AND a.deleted_at IS NULL
UNION ALL
SELECT 'platformPackages', to_jsonb(p) FROM "PlatformPackage" p WHERE p."businessId" = (SELECT id FROM b)
UNION ALL
SELECT 'accessPurchases', to_jsonb(p) FROM access_purchases p WHERE p.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'whitelabelGrants', to_jsonb(w) || jsonb_build_object(
  'client', (SELECT to_jsonb(sc) FROM sso_clients sc WHERE sc.client_id = w.client_id)
) FROM whitelabel_accesses w WHERE w.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'ecosystemSubscriptions', to_jsonb(s) FROM ecosystem_subscriptions s WHERE s.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'recurringSubscriptions', to_jsonb(r) || jsonb_build_object(
  'charges', (SELECT coalesce(jsonb_agg(to_jsonb(rc)), '[]'::jsonb) FROM recurring_charges rc WHERE rc.subscription_id = r.id)
) FROM recurring_subscriptions r WHERE r.user_id = $1 OR r.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'installmentSubscriptions', to_jsonb(i) || jsonb_build_object(
  'paymentOption', (SELECT to_jsonb(po) FROM membership_payment_options po WHERE po.id = i.payment_option_id)
) FROM membership_installment_subscriptions i WHERE i.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'taskAssignments', to_jsonb(a) || jsonb_build_object(
  'task', (SELECT to_jsonb(t) FROM task_definitions t WHERE t.id = a.task_id),
  'rewardCoupon', (SELECT to_jsonb(c) FROM coupons c WHERE c.task_assignment_id = a.id LIMIT 1)
) FROM user_task_assignments a WHERE a.user_id = $1
UNION ALL
SELECT 'billingTransactions', to_jsonb(t) FROM "BillingTransaction" t WHERE t."businessId" = (SELECT id FROM b)
UNION ALL
SELECT 'couponRedemptions', to_jsonb(cr) || jsonb_build_object(
  'coupon', (SELECT to_jsonb(c) FROM coupons c WHERE c.id = cr.coupon_id)
) FROM coupon_redemptions cr WHERE cr.user_id = $1 OR cr.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'notifications', to_jsonb(n) FROM "Notification" n WHERE n.user_id = $1 OR n."businessId" = (SELECT id FROM b)
UNION ALL
SELECT 'supportTickets', to_jsonb(t) FROM support_tickets t WHERE t.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'programmes', to_jsonb(p) || jsonb_build_object(
  'phase', (SELECT to_jsonb(ph) FROM programme_phases ph WHERE ph.id = p.phase_id),
  'taskStatuses', (SELECT coalesce(jsonb_agg(to_jsonb(ts)), '[]'::jsonb) FROM programme_task_statuses ts WHERE ts.business_programme_id = p.id)
) FROM business_programmes p
WHERE (p.business_id = (SELECT id FROM b) OR p.agent_id = $1 OR p.consultant_id = $1 OR p.account_manager_id = $1)
  AND p.deleted_at IS NULL
UNION ALL
SELECT 'affiliateTasks', to_jsonb(t) || jsonb_build_object(
  'business', (SELECT to_jsonb(x) FROM "BusinessProfile" x WHERE x.id = t.business_id),
  'assignee', (SELECT to_jsonb(x) - 'password' FROM "User" x WHERE x.id = t.assignee_id),
  'settlement', (SELECT to_jsonb(s) FROM affiliate_task_settlements s WHERE s.task_id = t.id LIMIT 1)
) FROM affiliate_tasks t
WHERE t.assignee_id = $1 OR t.created_by_user_id = $1 OR t.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'reputationEvents', to_jsonb(e) FROM affiliate_reputation_events e WHERE e.affiliate_user_id = $1
UNION ALL
SELECT 'ratingsReceived', to_jsonb(r) || jsonb_build_object(
  'business', (SELECT to_jsonb(x) FROM "BusinessProfile" x WHERE x.id = r.business_id)
) FROM affiliate_ratings r WHERE r.affiliate_user_id = $1
UNION ALL
SELECT 'affiliateReports', to_jsonb(r) || jsonb_build_object(
  'business', (SELECT to_jsonb(x) FROM "BusinessProfile" x WHERE x.id = r.business_id)
) FROM affiliate_reports r WHERE r.affiliate_user_id = $1 OR r.business_id = (SELECT id FROM b)
UNION ALL
SELECT 'wallet', to_jsonb(w) FROM wallets w WHERE w.user_id = $1
UNION ALL
SELECT 'walletTransactions', to_jsonb(t) FROM wallet_transactions t WHERE t.wallet_id = (SELECT id FROM wallets WHERE user_id = $1)
UNION ALL
SELECT 'walletTopUpRequests', to_jsonb(t) FROM wallet_top_up_requests t WHERE t.wallet_id = (SELECT id FROM wallets WHERE user_id = $1)
`;

@Injectable()
export class AdminService implements OnModuleInit {


  /**
   * Short-lived in-memory cache for the admin user drill-down. The page is
   * read-only and admins often revisit the same user while triaging; a 60s TTL
   * removes the repeated round-trip without showing meaningfully stale data.
   * Entries are capped so a long-lived process cannot grow unbounded.
   */
  private readonly fullProfileCache = new Map<string, { expiresAt: number; value: any }>();
  private static readonly FULL_PROFILE_CACHE_TTL_MS = 60_000;
  private static readonly FULL_PROFILE_CACHE_MAX_ENTRIES = 100;

  private readFullProfileCache(userId: string): any | null {
    const entry = this.fullProfileCache.get(userId);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.fullProfileCache.delete(userId);
      return null;
    }
    return entry.value;
  }

  private writeFullProfileCache(userId: string, value: any) {
    if (this.fullProfileCache.size >= AdminService.FULL_PROFILE_CACHE_MAX_ENTRIES) {
      const oldest = this.fullProfileCache.keys().next().value;
      if (oldest) this.fullProfileCache.delete(oldest);
    }
    this.fullProfileCache.set(userId, {
      expiresAt: Date.now() + AdminService.FULL_PROFILE_CACHE_TTL_MS,
      value,
    });
  }

  private invalidateFullProfileCache(userId?: string) {
    if (userId) this.fullProfileCache.delete(userId);
    else this.fullProfileCache.clear();
  }


  async onModuleInit() {
    // No boot-time seeding: memberships-only model, tiers live as
    // Standard/Pro/Pro+ values (tier* columns + tier-duration utils).
  }



  /**
   * Generates a strong temporary password for admin-created users.
   * Uses crypto randomness (not Math.random) and meets the minimum password
   * requirements (uppercase, number, special character).
   */
  private generateTempPassword(): string {
    const chars = 'abcdefghjkmnpqrstuvwxyz';
    const uppers = 'ABCDEFGHJKMNPQRSTUVWXYZ';
    const digits = '23456789';
    const specials = '!@#$%^&*';
    const pick = (set: string) => set[crypto.randomInt(0, set.length)];
    const body = Array.from({ length: 12 }, () =>
      pick(chars + digits + uppers + specials),
    ).join('');
    // Guarantee one of each required class, then shuffle.
    const combined = (pick(uppers) + pick(digits) + pick(specials) + body).split('');
    for (let i = combined.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [combined[i], combined[j]] = [combined[j], combined[i]];
    }
    return combined.join('');
  }

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private locationAggregation: LocationAggregationService,
    private locationAssignment: LocationAssignmentService,
    private ukReferenceData: UkReferenceDataService,
    private profileSync: ProfileSyncService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  /**
   * Phase 5: soft-deleted rows still occupy unique emails (hidden from the
   * existence pre-check by the soft-delete extension). Translate the unique
   * violation into a 409 instead of leaking a 500.
   */
  private async wrapUniqueEmail<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      rethrowAsConflictOnUniqueViolation(e);
    }
  }

  // ─── Admin Auth ─────────────────────────────────────────
  async loginAdmin(email: string, password: string) {
    const normalizedEmail = email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.role !== Role.ADMIN) {
      throw new UnauthorizedException('Access denied. Admin privileges required.');
    }

    const payload = {
      jti: crypto.randomUUID(),
      sub: user.id,
      email: user.email,
      role: user.role,
      tv: (user as { tokenVersion?: number }).tokenVersion ?? 0,
      name: user.firstName || user.email.split('@')[0],
    };

    // Phase 3 (G4): spec access TTL (15m default) and a persisted, hashed
    // refresh session with rotation (via /auth/refresh).
    const accessTtl = accessTtlSeconds();
    const refreshTtl = refreshTtlSeconds();
    const refreshJti = crypto.randomUUID();
    const accessToken = this.jwtService.sign(payload, { expiresIn: accessTtl });
    const refreshToken = this.jwtService.sign(
      { jti: refreshJti, type: 'refresh', sub: user.id, tv: payload.tv },
      { expiresIn: refreshTtl },
    );
    await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        jti: refreshJti,
        hashedToken: hashRefreshToken(refreshToken),
        accessJti: payload.jti,
        expiresAt: new Date(Date.now() + refreshTtl * 1000),
      },
    });

    await this.logAudit('Admin Login', 'System', 'Admin Panel', `Admin login from ${email}`, payload.name);

    return {
      accessToken,
      refreshToken,
      admin: {
        id: user.id,
        email: user.email,
        name: payload.name,
        role: user.role,
      },
    };
  }

  // ─── Helpers: Audit Logger ──────────────────────────────
  async logAudit(
    action: string,
    targetType: string,
    targetName: string,
    details: string,
    adminName = 'System',
    category = 'General',
  ) {
    return this.logAuditTx(this.prisma, action, targetType, targetName, details, adminName, category);
  }

  async logAuditTx(
    tx: any,
    action: string,
    targetType: string,
    targetName: string,
    details: string,
    adminName = 'System',
    category = 'General',
  ) {
    // Every state-changing admin operation writes an audit row, so clearing
    // the cached dashboard stats here keeps GET /admin/stats fresh without
    // touching every write method. Reads never call this.
    this.invalidateStatsCache();
    this.invalidateFullProfileCache();
    return tx.auditLog.create({
      data: {
        action,
        adminName,
        targetType,
        targetName,
        details,
        category,
      },
    });
  }

  // ─── Dashboard Stats (cached, short TTL) ──────────
  // Revenue + counts are computed live from actual money/rows (admin_payments,
  // revenue_records, ecosystem_subscriptions, users) and cached in memory for
  // 60s. Any admin write clears the cache via logAuditTx, so the dashboard
  // never serves stale numbers after a mutation.
  private static readonly STATS_TTL_MS = 60_000;
  private statsCache: { at: number; payload: AdminStatsResult } | null = null;

  private invalidateStatsCache() {
    this.statsCache = null;
  }

  async getStats(): Promise<AdminStatsResult> {
    const now = Date.now();
    if (this.statsCache && now - this.statsCache.at < AdminService.STATS_TTL_MS) {
      return this.statsCache.payload;
    }

    const todayStr = new Date().toISOString().split('T')[0];

    const [
      businessesCount,
      customersCount,
      agentsCount,
      consultantsCount,
      managersCount,
      totalPlatformUsers,
      activeSubs,
      expiredSubs,
      pendingSubs,
      cancelledSubs,
      completedPaymentsAgg,
      todayRevenueAgg,
      monthlyRevenueAgg,
      recurringRevenueAgg,
      platforms,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: Role.BUSINESS } }),
      this.prisma.user.count({ where: { role: Role.CUSTOMER } }),
      this.prisma.user.count({ where: { role: Role.AGENT } }),
      this.prisma.user.count({ where: { role: Role.CONSULTANT } }),
      this.prisma.user.count({ where: { role: Role.ACCOUNT_MANAGER } }),
      // Real platform-user figure: every non-admin user on MCOM Solutions.
      // (EcosystemPlatform.totalUsers is a legacy manual column — not used.)
      this.prisma.user.count({ where: { role: { not: Role.ADMIN } } }),
      this.prisma.ecosystemSubscription.count({ where: { status: 'Active' } }),
      this.prisma.ecosystemSubscription.count({ where: { status: 'Expired' } }),
      this.prisma.ecosystemSubscription.count({ where: { status: 'Pending' } }),
      this.prisma.ecosystemSubscription.count({ where: { status: 'Cancelled' } }),
      this.prisma.adminPayment.aggregate({
        _sum: { amount: true },
        where: { status: 'Completed' },
      }),
      this.prisma.revenueRecord.aggregate({
        _sum: { amount: true },
        where: { date: todayStr },
      }),
      this.prisma.revenueRecord.aggregate({
        _sum: { amount: true },
      }),
      this.prisma.ecosystemSubscription.aggregate({
        _sum: { amount: true },
        where: { status: 'Active' },
      }),
      this.prisma.ecosystemPlatform.findMany(),
    ]);

    const todayRevenue = todayRevenueAgg._sum.amount || 0;
    const monthlyRevenue = monthlyRevenueAgg._sum.amount || 0;
    const completedPayments = completedPaymentsAgg._sum.amount || 0;
    const recurringRevenue = recurringRevenueAgg._sum.amount || 0;

    // Platforms list is real (DB rows). Per-platform user attribution does not
    // exist yet, so each entry reports totalUsers: 0 rather than the legacy
    // seeded demo numbers; the honest aggregate lives in totalPlatformUsers.
    const platformList = platforms.map(p => ({
      id: p.id,
      name: p.name,
      totalUsers: 0,
    }));

    const payload = {
      success: true,
      data: {
        ecosystemStats: {
          totalBusinesses: businessesCount,
          totalCustomers: customersCount,
          totalAgents: agentsCount,
          totalConsultants: consultantsCount,
          totalAccountManagers: managersCount,
          totalPlatformUsers,
        },
        membershipStats: {
          active: activeSubs,
          expired: expiredSubs,
          pending: pendingSubs,
          cancelled: cancelledSubs,
        },
        revenueStats: {
          todayRevenue,
          monthlyRevenue,
          totalCompleted: completedPayments,
          recurringRevenue,
        },
        platforms: platformList,
      },
    };

    this.statsCache = { at: Date.now(), payload };
    return payload;
  }

  // ─── Analytics (growth + revenue breakdown) ─────────────
  async getAnalytics() {
    const now = new Date();
    const startOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const [businessesThisMonth, businessesLastMonth, customersThisMonth, customersLastMonth] =
      await Promise.all([
        this.prisma.user.count({ where: { role: Role.BUSINESS, createdAt: { gte: startOfThisMonth } } }),
        this.prisma.user.count({ where: { role: Role.BUSINESS, createdAt: { gte: startOfLastMonth, lt: startOfThisMonth } } }),
        this.prisma.user.count({ where: { role: Role.CUSTOMER, createdAt: { gte: startOfThisMonth } } }),
        this.prisma.user.count({ where: { role: Role.CUSTOMER, createdAt: { gte: startOfLastMonth, lt: startOfThisMonth } } }),
      ]);

    const [revenueThisMonth, revenueLastMonth] = await Promise.all([
      this.prisma.adminPayment.aggregate({
        _sum: { amount: true },
        where: { status: 'Completed', date: { gte: startOfThisMonth } },
      }),
      this.prisma.adminPayment.aggregate({
        _sum: { amount: true },
        where: { status: 'Completed', date: { gte: startOfLastMonth, lt: startOfThisMonth } },
      }),
    ]);

    const growthPercent = (current: number, previous: number) => {
      if (previous <= 0) return current > 0 ? 100 : 0;
      return Math.round(((current - previous) / previous) * 100);
    };

    const revenueBreakdown = await this.prisma.adminPayment.groupBy({
      by: ['type'],
      where: { status: 'Completed' },
      _sum: { amount: true },
    });
    const totalRevenue = revenueBreakdown.reduce((sum, r) => sum + (r._sum.amount ?? 0), 0);
    const breakdown = revenueBreakdown.map((r) => ({
      type: r.type,
      amount: r._sum.amount ?? 0,
      percentage: totalRevenue > 0 ? Math.round(((r._sum.amount ?? 0) / totalRevenue) * 100) : 0,
    }));

    return {
      success: true,
      data: {
        growth: {
          businessGrowth: growthPercent(businessesThisMonth, businessesLastMonth),
          customerGrowth: growthPercent(customersThisMonth, customersLastMonth),
          revenueGrowth: growthPercent(revenueThisMonth._sum.amount ?? 0, revenueLastMonth._sum.amount ?? 0),
        },
        revenueBreakdown: breakdown,
        totalRevenue,
      },
    };
  }

  // ─── Dropdown Options (UserManagementPanel) ─────────────
  async getDropdowns() {
    const [plans, platforms, permissionRoles] = await Promise.all([
      this.prisma.membershipPlan.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.ecosystemPlatform.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.permissionRole.findMany(),
    ]);

    const permissionSet = new Set<string>();
    for (const pr of permissionRoles) {
      const perms = pr.permissions as Record<string, boolean>;
      if (perms && typeof perms === 'object') {
        for (const key of Object.keys(perms)) permissionSet.add(key);
      }
    }

    const humanize = (key: string) =>
      key
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

    const permissions = Array.from(permissionSet);

    // Registration sources are derived from the registered ecosystem platforms
    // (DB-backed) rather than a hardcoded list.
    const sourceOptions = platforms.map((p) => p.name);

    return {
      success: true,
      data: {
        membershipTiers: plans.map((p) => p.name),
        platforms: platforms.map((p) => p.name),
        permissions,
        permissionLabels: permissions.map(humanize),
        sources: sourceOptions,
        registrationSources: sourceOptions,
        permissionRoles: permissionRoles.map((pr) => ({ role: pr.role, permissions: pr.permissions })),
      },
    };
  }

  // ─── Business Users Management ────────────────────────
  async getBusinesses(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { businessName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.businessProfile.findMany({
        skip,
        take: limit,
        where,
        include: { user: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.businessProfile.count({ where }),
    ]);

    const businessIds = items.map((b) => b.id);

    // Per-business revenue (paid billing transactions) + active platform access.
    const [txnAggs, activePackages] = await Promise.all([
      this.prisma.billingTransaction.groupBy({
        by: ['businessId'],
        _sum: { amount: true },
        where: { businessId: { in: businessIds }, status: 'paid' },
      }),
      this.prisma.platformPackage.findMany({
        where: { businessId: { in: businessIds }, status: 'active' },
        select: { businessId: true, platform: true },
      }),
    ]);

    const revenueMap = new Map<string, number>(txnAggs.map((t) => [t.businessId, Number(t._sum.amount ?? 0)]));
    const platformMap = new Map<string, string[]>();
    for (const pkg of activePackages) {
      const arr = platformMap.get(pkg.businessId) ?? [];
      arr.push(pkg.platform);
      platformMap.set(pkg.businessId, arr);
    }

    const formatted = items.map(b => {
      const revenue = revenueMap.get(b.id) ?? 0;
      const platformAccess = platformMap.get(b.id) || (b.localMallName ? ['Mall'] : ['Loyalty']);
      return {
        id: b.id,
        userId: b.userId,
        name: b.businessName,
        email: b.email,
        phone: b.phone,
        membership: `${b.membershipLevel} ${b.membershipTier}`,
        platformAccess,
        status: b.membershipStatus === 'active' ? 'Active' : 'Suspended',
        revenue: `£${revenue.toLocaleString('en-GB')}`,
        source: b.user?.registrationSource || 'direct',
        joined: b.createdAt.toISOString().split('T')[0],
        googleVerified: b.isOnGoogle,
      };
    });

    return {
      success: true,
      data: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async createBusiness(dto: CreateBusinessUserDto, adminName?: string) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException('Email already registered');

    const tempPassword = this.generateTempPassword();
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(tempPassword, salt);

    const user = await this.wrapUniqueEmail(() =>
      this.prisma.$transaction(async (tx) => {
      const referralCode = await generateUniqueReferralCode(tx);
      const createdUser = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          password: passwordHash,
          role: Role.BUSINESS,
          referralCode,
          businessProfile: {
            create: {
              businessName: dto.name,
              businessType: 'retail',
              country: 'United Kingdom',
              phone: dto.phone || '',
              email: dto.email.toLowerCase(),
              isOnGoogle: dto.googleVerified || false,
            },
          },
        },
        include: { businessProfile: true },
      });

      await this.logAuditTx(tx, 'Business Created', 'Business', dto.name, `Created business account`, adminName);
      return createdUser;
      }),
    );

    return { success: true, data: { ...user.businessProfile, tempPassword } };
  }

  async updateBusiness(id: string, updates: Partial<CreateBusinessUserDto>, adminName?: string) {
    const profile = await this.prisma.businessProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Business profile not found');

    const data: any = {};
    if (updates.name) data.businessName = updates.name;
    if (updates.phone) data.phone = updates.phone;
    if (updates.googleVerified !== undefined) data.isOnGoogle = updates.googleVerified;

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.businessProfile.update({
        where: { id },
        data,
      });

      await this.logAuditTx(tx, 'Business Updated', 'Business', result.businessName, `Updated business fields`, adminName);
      return result;
    });

    return { success: true, data: updated };
  }

  // ─── White-label Access (business only) ───────────────
  /**
   * White-label platforms a business is entitled to through its active
   * membership variant or an active access pass. Manual admin grants live in
   * `whitelabel_accesses` and are returned separately.
   */
  private async resolveDerivedWhitelabelGrants(businessId: string | null | undefined) {
    if (!businessId) return [];
    const now = new Date();
    const business = await this.prisma.businessProfile.findFirst({
      where: { id: businessId, deletedAt: null },
      select: {
        membershipStatus: true,
        membershipPlanName: true,
        membershipLevel: true,
        membershipExpiresAt: true,
        membershipTier: true,
      },
    });
    if (!business) return [];

    const results: Array<{
      id: string;
      businessId: string;
      clientId: string;
      grantedBy: string | null;
      source: 'MEMBERSHIP' | 'ACCESS_PASS';
      planName: string;
      expiresAt: Date | null;
      createdAt: Date;
      client: { clientId: string; name: string; platformSlug: string | null; logoUrl: string | null } | null;
    }> = [];

    const status = String(business.membershipStatus || '').toLowerCase();
    const planName = business.membershipPlanName || business.membershipLevel;
    const expired =
      business.membershipExpiresAt != null &&
      new Date(business.membershipExpiresAt).getTime() <= now.getTime();
    if (['active', 'trial', 'past_due'].includes(status) && planName && !expired) {
      const planTier =
        business.membershipTier === MembershipTier.Pro
          ? PlanTier.Pro
          : business.membershipTier === MembershipTier.ProPlus
            ? PlanTier.ProPlus
            : PlanTier.Standard;
      const grants = await this.prisma.membershipPlanWhitelabelAccess.findMany({
        where: {
          tiers: { has: planTier },
          plan: {
            name: { equals: planName, mode: 'insensitive' },
            archived: false,
            deletedAt: null,
          },
        },
        include: {
          client: {
            select: { clientId: true, name: true, platformSlug: true, logoUrl: true },
          },
        },
      });
      for (const grant of grants) {
        results.push({
          id: `membership:${grant.id}`,
          businessId,
          clientId: grant.clientId,
          grantedBy: null,
          source: 'MEMBERSHIP',
          planName,
          expiresAt: business.membershipExpiresAt ?? null,
          createdAt: grant.createdAt,
          client: grant.client,
        });
      }
    }

    const passes = await this.prisma.accessPurchase.findMany({
      where: {
        businessId,
        status: 'ACTIVE',
        startsAt: { lte: now },
        expiresAt: { gt: now },
        accessPlan: { whitelabelAccess: { some: {} } },
      },
      select: {
        accessPlanName: true,
        expiresAt: true,
        accessPlan: {
          select: {
            whitelabelAccess: {
              include: {
                client: {
                  select: { clientId: true, name: true, platformSlug: true, logoUrl: true },
                },
              },
            },
          },
        },
      },
    });
    for (const purchase of passes) {
      for (const grant of purchase.accessPlan?.whitelabelAccess ?? []) {
        results.push({
          id: `access:${grant.id}:${purchase.expiresAt.toISOString()}`,
          businessId,
          clientId: grant.clientId,
          grantedBy: null,
          source: 'ACCESS_PASS',
          planName: purchase.accessPlanName,
          expiresAt: purchase.expiresAt,
          createdAt: grant.createdAt,
          client: grant.client,
        });
      }
    }

    // One row per platform, preferring manual > membership > access pass.
    const byClient = new Map<string, (typeof results)[number]>();
    for (const grant of results) {
      const existing = byClient.get(grant.clientId);
      if (!existing || (existing.source === 'ACCESS_PASS' && grant.source === 'MEMBERSHIP')) {
        byClient.set(grant.clientId, grant);
      }
    }
    return [...byClient.values()];
  }

  /**
   * Lists every white-label-enabled platform plus the grants this business
   * currently holds. Only BUSINESS profiles can own white-label grants.
   */
  async getBusinessWhitelabelAccess(businessId: string) {
    const business = await this.prisma.businessProfile.findUnique({
      where: { id: businessId },
      select: { id: true, userId: true, businessName: true },
    });
    if (!business) throw new NotFoundException('Business profile not found');

    const [platforms, grants, derivedGrants] = await Promise.all([
      this.prisma.ssoClient.findMany({
        where: { allowWhitelabel: true, isActive: true },
        select: {
          clientId: true,
          name: true,
          platformSlug: true,
          description: true,
          appUrl: true,
          logoUrl: true,
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.whitelabelAccess.findMany({
        where: { businessId },
        select: { clientId: true, createdAt: true },
      }),
      this.resolveDerivedWhitelabelGrants(businessId),
    ]);

    return {
      success: true,
      data: {
        business: { id: business.id, name: business.businessName },
        platforms,
        grantedClientIds: grants.map((g) => g.clientId),
        planGrantedClientIds: derivedGrants.map((g) => g.clientId),
        derivedGrants,
      },
    };
  }

  /**
   * Replaces a business's white-label grants with the supplied set. Grants are
   * business-only and bypass membership/access-pass entitlements entirely.
   * Removing a grant also revokes live SSO sessions for that platform so
   * access cannot be extended by refreshing tokens.
   */
  async setBusinessWhitelabelAccess(
    businessId: string,
    dto: UpdateWhitelabelAccessDto,
    adminName?: string,
  ) {
    const business = await this.prisma.businessProfile.findUnique({
      where: { id: businessId },
      select: { id: true, userId: true, businessName: true },
    });
    if (!business) throw new NotFoundException('Business profile not found');

    const requested = [...new Set((dto.clientIds ?? []).map((id) => id.trim()).filter(Boolean))];

    const platforms = requested.length
      ? await this.prisma.ssoClient.findMany({
          where: { clientId: { in: requested } },
          select: { id: true, clientId: true, name: true, allowWhitelabel: true, isActive: true },
        })
      : [];

    const invalid = requested.filter(
      (clientId) =>
        !platforms.some((p) => p.clientId === clientId && p.allowWhitelabel && p.isActive),
    );
    if (invalid.length > 0) {
      throw new BadRequestException(
        `These platforms are not active white-label platforms: ${invalid.join(', ')}`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.whitelabelAccess.findMany({
        where: { businessId },
        select: { clientId: true },
      });
      const existingIds = existing.map((g) => g.clientId);
      const toRemove = existingIds.filter((clientId) => !requested.includes(clientId));
      const toAdd = requested.filter((clientId) => !existingIds.includes(clientId));

      if (toRemove.length > 0) {
        await tx.whitelabelAccess.deleteMany({
          where: { businessId, clientId: { in: toRemove } },
        });

        // Kill live SSO sessions for revoked platforms (SsoSession.clientId is
        // the internal cuid, so resolve it from the natural key).
        const revokedClients = await tx.ssoClient.findMany({
          where: { clientId: { in: toRemove } },
          select: { id: true },
        });
        if (revokedClients.length > 0) {
          await tx.ssoSession.deleteMany({
            where: {
              userId: business.userId,
              clientId: { in: revokedClients.map((c) => c.id) },
            },
          });
        }
      }

      if (toAdd.length > 0) {
        await tx.whitelabelAccess.createMany({
          data: toAdd.map((clientId) => ({
            businessId,
            clientId,
            grantedBy: adminName ?? null,
          })),
          skipDuplicates: true,
        });
      }

      await this.logAuditTx(
        tx,
        'White-label Access Updated',
        'Business',
        business.businessName,
        `Granted platforms: [${requested.join(', ')}]${toRemove.length ? ` · Revoked: [${toRemove.join(', ')}]` : ''}`,
        adminName,
      );
    });

    return this.getBusinessWhitelabelAccess(businessId);
  }

  /**
   * Phase 5: soft-delete a user and their profile. Rows are preserved for the
   * audit trail; the soft-delete query extension hides them from all reads.
   * The linked profile table varies by role, so it is passed per caller.
   */
  private async softDeleteUserTx(
    tx: any,
    userId: string,
    profileModel: 'businessProfile' | 'customerProfile' | 'agentProfile' | 'consultantProfile' | 'accountManagerProfile',
    profileId: string,
    audit: { action: string; targetType: string; targetName: string; details: string },
    adminName?: string,
  ): Promise<{ userId: string; profileId: string; role: Role }> {
    const deletedAt = new Date();
    await (tx[profileModel] as any).update({
      where: { id: profileId },
      data: { deletedAt },
    });
    await tx.user.update({
      where: { id: userId },
      data: { deletedAt, tokenVersion: { increment: 1 } },
    });
    // Outstanding access dies with the tokenVersion bump (JwtStrategy rejects
    // tv mismatch); outstanding refresh dies here so /auth/refresh fails closed
    // instead of relying on the deleted-user check at use time.
    await tx.refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: deletedAt },
    });

    // The deleted account must no longer be an interaction target: clear any
    // account-manager assignment and remove it from conversations. History is
    // preserved for the audit trail, but direct conversations are hidden.
    await tx.businessProfile.updateMany({
      where: { accountManagerId: userId },
      data: { accountManagerId: null },
    });
    const directConversations = await tx.conversation.findMany({
      where: {
        type: 'DIRECT',
        deletedAt: null,
        participants: { some: { userId } },
      },
      select: { id: true },
    });
    if (directConversations.length > 0) {
      await tx.conversation.updateMany({
        where: { id: { in: directConversations.map((c: { id: string }) => c.id) } },
        data: { deletedAt },
      });
    }
    await tx.conversationParticipant.deleteMany({ where: { userId } });
    await tx.chatMessageRequest.updateMany({
      where: {
        status: 'PENDING',
        OR: [{ senderId: userId }, { receiverId: userId }],
      },
      data: { status: 'REJECTED', respondedAt: deletedAt },
    });

    await this.logAuditTx(tx, audit.action, audit.targetType, audit.targetName, audit.details, adminName);

    return { userId, profileId, role: this.roleForProfileModel(profileModel) };
  }

  private roleForProfileModel(
    profileModel: 'businessProfile' | 'customerProfile' | 'agentProfile' | 'consultantProfile' | 'accountManagerProfile',
  ): Role {
    switch (profileModel) {
      case 'businessProfile':
        return Role.BUSINESS;
      case 'customerProfile':
        return Role.CUSTOMER;
      case 'agentProfile':
        return Role.AGENT;
      case 'consultantProfile':
        return Role.CONSULTANT;
      case 'accountManagerProfile':
        return Role.ACCOUNT_MANAGER;
    }
  }

  /** Fire-and-forget `profile.deleted` fan-out for admin-initiated deletions. */
  private notifyProfileDeleted(user: { userId: string; profileId: string; role: Role }) {
    void this.profileSync.emitProfileDeleted({
      userId: user.userId,
      role: user.role,
      profileId: user.profileId,
    });
  }

  /**
   * Phase 3 (G3): admin-driven role change. The role update and the session
   * revocation happen in one transaction so outstanding access/refresh tokens
   * die atomically with the privilege change.
   */
  async updateUserRole(userId: string, role: Role, adminName?: string) {
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === role) return { success: true, data: user };

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.update({
        where: { id: userId },
        data: { role, tokenVersion: { increment: 1 } },
      });
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.logAuditTx(
        tx,
        'User Role Changed',
        'User',
        user.email,
        `Role ${user.role} → ${role}`,
        adminName,
      );
      return result;
    });

    return { success: true, data: { id: updated.id, email: updated.email, role: updated.role } };
  }

  async deleteBusiness(id: string, adminName?: string) {
    const profile = await this.prisma.businessProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Business profile not found');

    const deleted = await this.prisma.$transaction(async (tx) => {
      return this.softDeleteUserTx(
        tx,
        profile.userId,
        'businessProfile',
        id,
        { action: 'Business Deleted', targetType: 'Business', targetName: id, details: `Soft-deleted business profile and user` },
        adminName,
      );
    });

    this.notifyProfileDeleted(deleted);
    return { success: true };
  }

  // ─── Customer Users Management ────────────────────────
  async getCustomers(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = { role: Role.CUSTOMER };
    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        where,
        include: { customerProfile: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    const formatted = items.map(u => ({
      id: u.customerProfile?.id || u.id,
      userId: u.id,
      name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email.split('@')[0],
      email: u.email,
      phone: u.customerProfile?.phone || '',
      loyaltyPoints: u.customerProfile?.loyaltyPoints || 0,
      platformUsage: u.customerProfile?.platformUsage || [],
      membershipStatus: u.customerProfile?.membershipStatus || 'None',
      status: u.customerProfile?.status || 'Active',
    }));

    return {
      success: true,
      data: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async createCustomer(dto: CreateCustomerUserDto, adminName?: string) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException('Email already registered');

    const tempPassword = this.generateTempPassword();
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(tempPassword, salt);

    const parts = dto.name.split(' ');
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';

    const user = await this.wrapUniqueEmail(() =>
      this.prisma.$transaction(async (tx) => {
      const referralCode = await generateUniqueReferralCode(tx);
      const createdUser = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          password: passwordHash,
          role: Role.CUSTOMER,
          referralCode,
          firstName,
          lastName,
          customerProfile: {
            create: {
              loyaltyPoints: dto.loyaltyPoints || 0,
              platformUsage: dto.platformUsage || [],
              membershipStatus: dto.membershipStatus || 'None',
              status: dto.status || 'Active',
            },
          },
        },
        include: { customerProfile: true },
      });

      await this.logAuditTx(tx, 'Customer Created', 'Customer', dto.name, `Created customer profile`, adminName);
      return createdUser;
      }),
    );

    return { success: true, data: { ...user.customerProfile, tempPassword } };
  }

  async updateCustomer(id: string, updates: Partial<CreateCustomerUserDto>, adminName?: string) {
    const profile = await this.prisma.customerProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Customer profile not found');

    const data: any = {};
    if (updates.loyaltyPoints !== undefined) data.loyaltyPoints = updates.loyaltyPoints;
    if (updates.platformUsage) data.platformUsage = updates.platformUsage;
    if (updates.membershipStatus) data.membershipStatus = updates.membershipStatus;
    if (updates.status) data.status = updates.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.customerProfile.update({
        where: { id },
        data,
      });

      await this.logAuditTx(tx, 'Customer Updated', 'Customer', id, `Updated customer profile`, adminName);
      return result;
    });

    return { success: true, data: updated };
  }

  async deleteCustomer(id: string, adminName?: string) {
    const profile = await this.prisma.customerProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Customer profile not found');

    const deleted = await this.prisma.$transaction(async (tx) => {
      return this.softDeleteUserTx(
        tx,
        profile.userId,
        'customerProfile',
        id,
        { action: 'Customer Deleted', targetType: 'Customer', targetName: id, details: `Soft-deleted customer profile and user` },
        adminName,
      );
    });

    this.notifyProfileDeleted(deleted);
    return { success: true };
  }

  // ─── Agent Users Management ───────────────────────────
  async getAgents(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = { role: Role.AGENT };
    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        where,
        include: { agentProfile: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    const formatted = items.map(u => ({
      id: u.agentProfile?.id || u.id,
      userId: u.id,
      name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email.split('@')[0],
      email: u.email,
      phone: u.agentProfile?.phone || '',
      permissions: u.agentProfile?.permissions || [],
      status: u.agentProfile?.status || 'Active',
    }));

    return {
      success: true,
      data: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async createAgent(dto: CreateAgentUserDto, adminName?: string) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException('Email already registered');

    const tempPassword = this.generateTempPassword();
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(tempPassword, salt);

    const parts = dto.name.split(' ');
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';

    const user = await this.wrapUniqueEmail(() =>
      this.prisma.$transaction(async (tx) => {
      const referralCode = await generateUniqueReferralCode(tx);
      const createdUser = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          password: passwordHash,
          role: Role.AGENT,
          referralCode,
          firstName,
          lastName,
          agentProfile: {
            create: {
              permissions: dto.permissions || [],
              status: dto.status || 'Active',
            },
          },
        },
        include: { agentProfile: true },
      });

      await this.logAuditTx(tx, 'Agent Created', 'Agent', dto.name, `Created agent account`, adminName);
      return createdUser;
      }),
    );

    return { success: true, data: { ...user.agentProfile, tempPassword } };
  }

  async updateAgent(id: string, updates: Partial<CreateAgentUserDto>, adminName?: string) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Agent profile not found');

    const data: any = {};
    if (updates.permissions) data.permissions = updates.permissions;
    if (updates.status) data.status = updates.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.agentProfile.update({
        where: { id },
        data,
      });

      await this.logAuditTx(tx, 'Agent Updated', 'Agent', id, `Updated agent permissions/status`, adminName);
      return result;
    });

    return { success: true, data: updated };
  }

  async deleteAgent(id: string, adminName?: string) {
    const profile = await this.prisma.agentProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Agent profile not found');

    const deleted = await this.prisma.$transaction(async (tx) => {
      return this.softDeleteUserTx(
        tx,
        profile.userId,
        'agentProfile',
        id,
        { action: 'Agent Deleted', targetType: 'Agent', targetName: id, details: `Soft-deleted agent profile and user` },
        adminName,
      );
    });

    this.notifyProfileDeleted(deleted);
    return { success: true };
  }

  // ─── Consultant Users Management ──────────────────────
  async getConsultants(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = { role: Role.CONSULTANT };
    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        where,
        include: { consultantProfile: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    const formatted = items.map(u => ({
      id: u.consultantProfile?.id || u.id,
      userId: u.id,
      name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email.split('@')[0],
      email: u.email,
      phone: u.consultantProfile?.phone || '',
      specialisation: u.consultantProfile?.specialisation || '',
      status: u.consultantProfile?.status || 'Active',
    }));

    return {
      success: true,
      data: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async createConsultant(dto: CreateConsultantUserDto, adminName?: string) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException('Email already registered');

    const tempPassword = this.generateTempPassword();
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(tempPassword, salt);

    const parts = dto.name.split(' ');
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';

    const user = await this.wrapUniqueEmail(() =>
      this.prisma.$transaction(async (tx) => {
      const referralCode = await generateUniqueReferralCode(tx);
      const createdUser = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          password: passwordHash,
          role: Role.CONSULTANT,
          referralCode,
          firstName,
          lastName,
          consultantProfile: {
            create: {
              specialisation: dto.specialisation || '',
              status: dto.status || 'Active',
            },
          },
        },
        include: { consultantProfile: true },
      });

      await this.logAuditTx(tx, 'Consultant Created', 'Consultant', dto.name, `Created consultant profile`, adminName);
      return createdUser;
      }),
    );

    return { success: true, data: { ...user.consultantProfile, tempPassword } };
  }

  async updateConsultant(id: string, updates: Partial<CreateConsultantUserDto>, adminName?: string) {
    const profile = await this.prisma.consultantProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Consultant profile not found');

    const data: any = {};
    if (updates.specialisation) data.specialisation = updates.specialisation;
    if (updates.status) data.status = updates.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.consultantProfile.update({
        where: { id },
        data,
      });

      await this.logAuditTx(tx, 'Consultant Updated', 'Consultant', id, `Updated consultant specialisation/status`, adminName);
      return result;
    });

    return { success: true, data: updated };
  }

  async deleteConsultant(id: string, adminName?: string) {
    const profile = await this.prisma.consultantProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Consultant profile not found');

    const deleted = await this.prisma.$transaction(async (tx) => {
      return this.softDeleteUserTx(
        tx,
        profile.userId,
        'consultantProfile',
        id,
        { action: 'Consultant Deleted', targetType: 'Consultant', targetName: id, details: `Soft-deleted consultant profile and user` },
        adminName,
      );
    });

    this.notifyProfileDeleted(deleted);
    return { success: true };
  }

  // ─── Account Manager Management ──────────────────────
  async getAccountManagers(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = { role: Role.ACCOUNT_MANAGER };
    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        where,
        include: { accountManagerProfile: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    const formatted = items.map(u => ({
      id: u.accountManagerProfile?.id || u.id,
      userId: u.id,
      name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email.split('@')[0],
      email: u.email,
      phone: u.accountManagerProfile?.phone || '',
      assignedBusinesses: u.accountManagerProfile?.assignedBusinesses || 0,
      status: u.accountManagerProfile?.status || 'Active',
    }));

    return {
      success: true,
      data: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async createAccountManager(dto: CreateAccountManagerDto, adminName?: string) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException('Email already registered');

    const tempPassword = this.generateTempPassword();
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(tempPassword, salt);

    const parts = dto.name.split(' ');
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';

    const user = await this.wrapUniqueEmail(() =>
      this.prisma.$transaction(async (tx) => {
      const referralCode = await generateUniqueReferralCode(tx);
      const createdUser = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          password: passwordHash,
          role: Role.ACCOUNT_MANAGER,
          referralCode,
          firstName,
          lastName,
          accountManagerProfile: {
            create: {
              assignedBusinesses: dto.assignedBusinesses || 0,
              status: dto.status || 'Active',
            },
          },
        },
        include: { accountManagerProfile: true },
      });

      await this.logAuditTx(tx, 'Account Manager Created', 'Account Manager', dto.name, `Created account manager`, adminName);
      return createdUser;
      }),
    );

    return { success: true, data: { ...user.accountManagerProfile, tempPassword } };
  }

  async updateAccountManager(id: string, updates: Partial<CreateAccountManagerDto>, adminName?: string) {
    const profile = await this.prisma.accountManagerProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Account manager profile not found');

    const data: any = {};
    if (updates.assignedBusinesses !== undefined) data.assignedBusinesses = updates.assignedBusinesses;
    if (updates.status) data.status = updates.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.accountManagerProfile.update({
        where: { id },
        data,
      });

      await this.logAuditTx(tx, 'Account Manager Updated', 'Account Manager', id, `Updated account manager profile`, adminName);
      return result;
    });

    return { success: true, data: updated };
  }

  async deleteAccountManager(id: string, adminName?: string) {
    const profile = await this.prisma.accountManagerProfile.findUnique({ where: { id } });
    if (!profile) throw new NotFoundException('Account manager profile not found');

    const deleted = await this.prisma.$transaction(async (tx) => {
      return this.softDeleteUserTx(
        tx,
        profile.userId,
        'accountManagerProfile',
        id,
        { action: 'Account Manager Deleted', targetType: 'Account Manager', targetName: id, details: `Soft-deleted account manager profile and user` },
        adminName,
      );
    });

    this.notifyProfileDeleted(deleted);
    return { success: true };
  }

  // ─── Deleted users / restore ───────────────────────────
  /**
   * Trash view for soft-deleted accounts. The soft-delete extension hides
   * deleted rows unless the query explicitly asks for them, so this is the
   * only way an admin can find an account to restore.
   */
  async getDeletedUsers(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = { deletedAt: { not: null } };
    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        where,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          registrationSource: true,
          createdAt: true,
          deletedAt: true,
        },
        orderBy: { deletedAt: 'desc' },
      }),
      this.prisma.user.count({ where }),
    ]);

    const userIds = items.map((item) => item.id);
    const businessProfiles =
      userIds.length > 0
        ? await this.prisma.businessProfile.findMany({
            where: { userId: { in: userIds }, deletedAt: { not: null } },
            select: { userId: true, businessName: true },
          })
        : [];
    const businessNameByUser = new Map(
      businessProfiles.map((profile) => [profile.userId, profile.businessName]),
    );

    const formatted = items.map((user) => {
      const fallbackName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
      return {
        id: user.id,
        userId: user.id,
        name: businessNameByUser.get(user.id) || fallbackName || user.email.split('@')[0],
        email: user.email,
        role: user.role,
        registrationSource: user.registrationSource,
        createdAt: user.createdAt,
        deletedAt: user.deletedAt,
      };
    });

    return {
      success: true,
      data: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Admin-only restore of a soft-deleted account. The user's email was never
   * released, so the same identity resumes once the profile and user rows are
   * un-deleted. All previous sessions stay revoked; the user signs in again.
   */
  async restoreUser(userId: string, adminName?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: { not: null } },
      select: { id: true, email: true, role: true },
    });
    if (!user) {
      throw new NotFoundException('Deleted user not found');
    }

    const restored = await this.prisma.$transaction(async (tx) => {
      await tx.businessProfile.updateMany({
        where: { userId, deletedAt: { not: null } },
        data: { deletedAt: null },
      });
      await tx.customerProfile.updateMany({
        where: { userId, deletedAt: { not: null } },
        data: { deletedAt: null },
      });
      await tx.agentProfile.updateMany({
        where: { userId, deletedAt: { not: null } },
        data: { deletedAt: null },
      });
      await tx.consultantProfile.updateMany({
        where: { userId, deletedAt: { not: null } },
        data: { deletedAt: null },
      });
      await tx.accountManagerProfile.updateMany({
        where: { userId, deletedAt: { not: null } },
        data: { deletedAt: null },
      });

      const updated = await tx.user.update({
        where: { id: userId },
        data: { deletedAt: null, tokenVersion: { increment: 1 } },
        select: { id: true, email: true, role: true, deletedAt: true },
      });

      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.logAuditTx(
        tx,
        'User Restored',
        'User',
        user.email,
        'Restored a soft-deleted account',
        adminName,
      );

      return updated;
    });

    // Downstream apps pull the now-available profile and resume interactions.
    void this.profileSync.emitProfileUpdated({
      userId: restored.id,
      role: restored.role,
      changedFields: ['restored'],
    });

    return { success: true, data: restored };
  }

  // ─── Full user profile (admin drill-down) ──────────────
  /**
   * Aggregates everything an admin needs about a single user: the account
   * itself, the role-specific profile, memberships, subscriptions, payments,
   * programme/task journey, affiliate activity, support tickets and wallet.
   * Read-only. Never returns the password hash.
   *
   * QUERY STRATEGY:
   * - The user and ALL five role profiles were previously fetched with one
   *   giant `include`, which made Prisma issue a separate query per relation
   *   and took ~6s. All sections now come back from one SQL statement.
   * - Single statement = one round-trip to the Supabase pooler.
   * - Results are cached for 60s; every audited admin write clears the cache.
   */
  async getUserFullProfile(userId: string) {
    const cached = this.readFullProfileCache(userId);
    if (cached) return cached;

    const rows = await this.prisma.$queryRawUnsafe<Array<{ section: string; payload: any }>>(
      ADMIN_FULL_PROFILE_SQL,
      userId,
    );

    const grouped: Record<string, any[]> = {};
    for (const row of rows) {
      const key = row.section;
      (grouped[key] ||= []).push(camelizeKeys(row.payload));
    }

    const account = grouped.account?.[0];
    if (!account) throw new NotFoundException('User not found');

    const businessProfile = grouped.businessProfile?.[0] ?? null;
    const customerProfile = grouped.customerProfile?.[0] ?? null;
    const agentProfile = grouped.agentProfile?.[0] ?? null;
    const consultantProfile = grouped.consultantProfile?.[0] ?? null;
    const accountManagerProfile = grouped.accountManagerProfile?.[0] ?? null;
    const referredBy = grouped.referredBy?.[0] ?? null;

    const ecosystemSubscriptions = sortByDateDesc(grouped.ecosystemSubscriptions ?? []);
    const recurringSubscriptions = sortByDateDesc(grouped.recurringSubscriptions ?? []).map(
      (subscription: any) => ({
        ...subscription,
        charges: sortByDateDesc(subscription.charges ?? []),
      }),
    );
    const installmentSubscriptions = sortByDateDesc(grouped.installmentSubscriptions ?? []);
    const platformPackages = sortByDateDesc(grouped.platformPackages ?? []);
    const accessPurchases = sortByDateDesc(grouped.accessPurchases ?? []);
    const whitelabelGrants = sortByDateDesc(grouped.whitelabelGrants ?? []);
    const derivedWhitelabelGrants = businessProfile
      ? await this.resolveDerivedWhitelabelGrants(businessProfile.id)
      : [];
    const manualWhitelabelClientIds = new Set(
      whitelabelGrants.map((grant: any) => grant.clientId),
    );
    const allWhitelabelGrants = [
      ...whitelabelGrants.map((grant: any) => ({ ...grant, source: 'ADMIN' })),
      ...derivedWhitelabelGrants.filter(
        (grant) => !manualWhitelabelClientIds.has(grant.clientId),
      ),
    ];
    const billingTransactions = sortByDateDesc(grouped.billingTransactions ?? []);
    const couponRedemptions = sortByDateDesc(grouped.couponRedemptions ?? []);
    const taskAssignments = sortByDateDesc(grouped.taskAssignments ?? [], 'assignedAt');
    const notifications = sortByDateDesc(grouped.notifications ?? []);
    const supportTickets = sortByDateDesc(grouped.supportTickets ?? []);
    const programmes = sortByDateDesc(grouped.programmes ?? []);
    const affiliateTasksRaw = sortByDateDesc(grouped.affiliateTasks ?? []);
    const reputationEvents = sortByDateDesc(grouped.reputationEvents ?? []);
    const ratingsReceived = sortByDateDesc(grouped.ratingsReceived ?? []);
    const affiliateReports = sortByDateDesc(grouped.affiliateReports ?? []);

    const reputationByTask = new Map<string, number>();
    for (const event of reputationEvents as Array<{ delta?: number; sourceId?: string | null }>) {
      if (!event.sourceId) continue;
      reputationByTask.set(
        event.sourceId,
        (reputationByTask.get(event.sourceId) ?? 0) + Number(event.delta ?? 0),
      );
    }

    const affiliateTasks = affiliateTasksRaw.map((task: any) => {
      const settlement = task.settlement ?? null;
      const earnedPence =
        settlement?.compensationPence != null
          ? Number(settlement.compensationPence)
          : task.compensationPence != null
            ? Number(task.compensationPence)
            : null;
      const earnedGbp = earnedPence != null ? earnedPence / 100 : null;
      const earnedCredits =
        settlement?.affiliatePayoutCredits != null
          ? Number(settlement.affiliatePayoutCredits)
          : null;
      return {
        ...task,
        // The schema has no dedicated assignment timestamp; acceptance is the
        // closest event, otherwise the task creation date is the assignment date.
        assignedAt: task.acceptedAt ?? task.createdAt ?? null,
        reputationDelta: reputationByTask.get(task.id) ?? 0,
        earnedGbp,
        earnedCredits,
        spentGbp:
          task.businessChargePence != null ? Number(task.businessChargePence) / 100 : null,
      };
    });

    const walletRow = grouped.wallet?.[0] ?? null;
    const wallet = walletRow
      ? {
          ...walletRow,
          transactions: sortByDateDesc(grouped.walletTransactions ?? []),
          topUpRequests: sortByDateDesc(grouped.walletTopUpRequests ?? []),
        }
      : null;

    const now = new Date();

    const totalRevenue = billingTransactions.reduce(
      (sum: number, txn: any) => (txn.status === 'paid' ? sum + Number(txn.amount ?? 0) : sum),
      0,
    );

    const assignments = taskAssignments.map((a: any) => {
      const isOpen = a.status === 'PENDING' || a.status === 'IN_PROGRESS';
      const effectiveStatus = isOpen && new Date(a.deadlineAt) < now ? 'EXPIRED' : a.status;
      const daysRemaining = Math.max(
        0,
        Math.ceil((new Date(a.deadlineAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
      );
      return { ...a, effectiveStatus, daysRemaining };
    });

    const taskSummary = assignments.reduce(
      (acc: Record<string, number>, t: any) => {
        acc.total += 1;
        if (t.effectiveStatus === 'COMPLETED') acc.completed += 1;
        else if (t.effectiveStatus === 'EXPIRED') acc.expired += 1;
        else if (t.effectiveStatus === 'IN_PROGRESS') acc.inProgress += 1;
        else acc.pending += 1;
        return acc;
      },
      { total: 0, completed: 0, expired: 0, inProgress: 0, pending: 0 },
    );

    const { referredById: _referredById, ...accountFields } = account;
    const displayName =
      businessProfile?.businessName ||
      [account.firstName, account.lastName].filter(Boolean).join(' ') ||
      account.email.split('@')[0];

    const result = {
      success: true,
      data: {
        account: {
          ...accountFields,
          name: displayName,
          fullName: [account.firstName, account.lastName].filter(Boolean).join(' ') || null,
          referredBy,
        },
        businessProfile: businessProfile
          ? {
              ...businessProfile,
              apiKey: businessProfile.apiKey
                ? `${businessProfile.apiKey.slice(0, 6)}••••${businessProfile.apiKey.slice(-4)}`
                : null,
            }
          : null,
        customerProfile,
        agentProfile,
        consultantProfile,
        accountManagerProfile,
        membership: {
          level: businessProfile?.membershipLevel ?? null,
          tier: businessProfile?.membershipTier ?? null,
          status: businessProfile?.membershipStatus ?? customerProfile?.membershipStatus ?? null,
          planName: businessProfile?.membershipPlanName ?? null,
          expiresAt: businessProfile?.membershipExpiresAt ?? null,
          trialAccessDays: businessProfile?.trialAccessDays ?? null,
          trialAccessExpiresAt: businessProfile?.trialAccessExpiresAt ?? null,
          hasPaidVerificationFee: businessProfile?.hasPaidVerificationFee ?? null,
          verificationFeePaidAt: businessProfile?.verificationFeePaidAt ?? null,
          ecosystemSubscriptions,
          recurringSubscriptions,
          installmentSubscriptions,
          platformPackages,
          accessPurchases,
          whitelabelGrants: allWhitelabelGrants,
        },
        financials: {
          totalRevenue,
          transactions: billingTransactions,
          couponRedemptions,
          wallet,
        },
        programme: {
          programmes,
          taskAssignments: assignments,
          taskSummary: {
            ...taskSummary,
            outstanding: taskSummary.pending + taskSummary.inProgress,
            progress:
              taskSummary.total > 0
                ? Math.round((taskSummary.completed / taskSummary.total) * 100)
                : 0,
          },
        },
        affiliate: {
          tasks: affiliateTasks,
          reputationEvents,
          ratingsReceived,
          reports: affiliateReports,
          reputationScore: reputationEvents.reduce(
            (sum: number, e: { delta: number }) => sum + e.delta,
            0,
          ),
        },
        support: {
          tickets: supportTickets,
          notifications,
        },
        meta: {
          generatedAt: now.toISOString(),
        },
      },
    };

    this.writeFullProfileCache(userId, result);
    return result;
  }

  // ─── Membership Plans CRUD ─────────────────────────────
  async getPlans() {
    const items = await this.prisma.membershipPlan.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        tiers: {
          orderBy: { sortOrder: 'asc' },
          include: {
            paymentOptions: { orderBy: { sortOrder: 'asc' } },
            features: { orderBy: { sortOrder: 'asc' } },
            entitlements: true,
          },
        },
        appBundles: true,
        whitelabelAccess: {
          include: {
            client: {
              select: { clientId: true, name: true, platformSlug: true, logoUrl: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return { success: true, data: items };
  }

  /**
   * Normalises the admin-selected membership variants for a white-label
   * platform. "Normal" is the legacy name for Standard; "ProPlus" and "Pro+"
   * both map to the stored PlanTier.ProPlus value.
   */
  private normalizeWhitelabelTiers(tiers: string[] | undefined): PlanTier[] {
    const seen = new Set<PlanTier>();
    for (const raw of tiers ?? []) {
      const normalized = String(raw).toLowerCase().replace(/[^a-z+]/g, '');
      if (normalized === 'standard' || normalized === 'normal') seen.add(PlanTier.Standard);
      else if (normalized === 'pro') seen.add(PlanTier.Pro);
      else if (normalized === 'pro+' || normalized === 'proplus') seen.add(PlanTier.ProPlus);
      else throw new BadRequestException(`Unknown membership variant "${raw}".`);
    }
    if (seen.size === 0) {
      throw new BadRequestException(
        'Choose at least one membership variant for each white-label platform.',
      );
    }
    return [...seen];
  }

  /** Rejects client ids that are not active white-label platforms. */
  private async assertWhitelabelClientsTx(
    tx: Prisma.TransactionClient,
    clientIds: string[],
  ): Promise<void> {
    const unique = [...new Set(clientIds.map((id) => id.trim()).filter(Boolean))];
    if (unique.length === 0) return;
    const clients = await tx.ssoClient.findMany({
      where: { clientId: { in: unique } },
      select: { clientId: true, allowWhitelabel: true, isActive: true },
    });
    const invalid = unique.filter(
      (clientId) =>
        !clients.some(
          (c) => c.clientId === clientId && c.allowWhitelabel && c.isActive,
        ),
    );
    if (invalid.length > 0) {
      throw new BadRequestException(
        `These platforms are not active white-label platforms: ${invalid.join(', ')}`,
      );
    }
  }

  private async syncMembershipWhitelabelAccessTx(
    tx: Prisma.TransactionClient,
    planId: string,
    entries: MembershipWhitelabelPlatformInputDto[] | undefined,
  ): Promise<void> {
    if (entries === undefined) return;
    await this.assertWhitelabelClientsTx(
      tx,
      entries.map((entry) => entry.clientId),
    );
    const byClient = new Map<string, Set<PlanTier>>();
    for (const entry of entries) {
      const clientId = entry.clientId?.trim();
      if (!clientId) continue;
      const tiers = this.normalizeWhitelabelTiers(entry.tiers);
      const current = byClient.get(clientId) ?? new Set<PlanTier>();
      for (const tier of tiers) current.add(tier);
      byClient.set(clientId, current);
    }
    await tx.membershipPlanWhitelabelAccess.deleteMany({ where: { planId } });
    if (byClient.size === 0) return;
    await tx.membershipPlanWhitelabelAccess.createMany({
      data: [...byClient.entries()].map(([clientId, tiers]) => ({
        planId,
        clientId,
        tiers: [...tiers],
      })),
    });
  }

  private async syncAccessPlanWhitelabelAccessTx(
    tx: Prisma.TransactionClient,
    accessPlanId: string,
    entries: WhitelabelPlatformInputDto[] | undefined,
  ): Promise<void> {
    if (entries === undefined) return;
    await this.assertWhitelabelClientsTx(
      tx,
      entries.map((entry) => entry.clientId),
    );
    const clientIds = [
      ...new Set(entries.map((entry) => entry.clientId?.trim()).filter(Boolean)),
    ];
    await tx.accessPlanWhitelabelAccess.deleteMany({ where: { accessPlanId } });
    if (clientIds.length === 0) return;
    await tx.accessPlanWhitelabelAccess.createMany({
      data: clientIds.map((clientId) => ({ accessPlanId, clientId })),
    });
  }

  /**
   * Writes relational tier rows (+options/features/entitlements) inside the
   * caller's transaction and returns the legacy JSON mirror so old readers
   * keep working during the transition. Relational rows are the source of
   * truth; per-charge prices are always recomputed server-side here.
   */
  private async syncPlanTiersTx(
    tx: Prisma.TransactionClient,
    planId: string,
    tiers: PlanTierInputDto[],
    defaults: { freeDelegatedTasks?: number; unlimitedFreeDelegatedTasks?: boolean } = {},
  ) {
    const seen = new Set<string>();
    const tierPrices: Record<string, number> = {};
    const tierFeatures: Record<string, string[]> = {};
    const tierDurations: Record<string, number> = {};
    const entitlementMatrix = new Map<string, { resourceKey: string; standard?: string; pro?: string; proPlus?: string }>();

    for (const [index, t] of tiers.entries()) {
      const planTier = normalizePlanTier(t.tier);
      const key = planTierLabel(planTier);
      if (seen.has(key)) {
        throw new BadRequestException(
          `The ${planTierDisplay(planTier)} tier is listed twice. Please keep one row per tier.`,
        );
      }
      seen.add(key);
      if (!Number.isFinite(t.fullPrice) || t.fullPrice < 0) {
        throw new BadRequestException('The full-term price must be £0 or more.');
      }
      const durationDays =
        t.durationDays ?? (key === 'Pro' ? 180 : key === 'ProPlus' ? 365 : 90);

      const tierRow = await tx.membershipPlanTier.upsert({
        where: { planId_tier: { planId, tier: planTier } },
        update: {
          durationDays,
          fullPrice: t.fullPrice,
          sortOrder: index,
          ...(t.freeDelegatedTasks !== undefined
            ? { freeDelegatedTasks: Math.max(0, Math.round(t.freeDelegatedTasks)) }
            : {}),
          ...(t.unlimitedFreeDelegatedTasks !== undefined
            ? { unlimitedFreeDelegatedTasks: t.unlimitedFreeDelegatedTasks }
            : {}),
        },
        create: {
          planId,
          tier: planTier,
          durationDays,
          fullPrice: t.fullPrice,
          sortOrder: index,
          freeDelegatedTasks: Math.max(
            0,
            Math.round(t.freeDelegatedTasks ?? defaults.freeDelegatedTasks ?? 0),
          ),
          unlimitedFreeDelegatedTasks:
            t.unlimitedFreeDelegatedTasks ?? defaults.unlimitedFreeDelegatedTasks ?? false,
        },
      });

      // Payment options replace the tier's whole set; an outright (full)
      // option always exists so the tier can never become unbuyable.
      const provided = t.paymentOptions ?? [];
      const options = [...provided];
      if (!provided.some((o) => normalizePaymentPlan(o.paymentPlan) === MembershipPaymentPlan.full)) {
        options.push({ paymentPlan: 'full', mode: 'manual', manualPrice: t.fullPrice });
      }
      const optionSeen = new Set<string>();
      const optionRows: Array<{
        paymentPlan: MembershipPaymentPlan;
        installments: number;
        mode: PaymentPriceMode;
        manualPrice: number | null;
        surchargePct: number | null;
        perChargePrice: number;
        totalPrice: number;
        sliceDays: number;
        sortOrder: number;
      }> = [];
      for (const o of options) {
        const pp = normalizePaymentPlan(o.paymentPlan);
        const mode =
          o.mode === 'manual'
            ? PaymentPriceMode.manual
            : o.mode === 'auto'
              ? PaymentPriceMode.auto
              : null;
        if (!mode) {
          throw new BadRequestException('Pricing mode must be manual or auto.');
        }
        if (optionSeen.has(pp)) {
          throw new BadRequestException(
            `The ${o.paymentPlan} option is listed twice for ${planTierDisplay(planTier)}.`,
          );
        }
        optionSeen.add(pp);
        const split = allowedSplit(key, pp);
        if (!split) {
          throw new BadRequestException(
            `The ${o.paymentPlan} option is not available for the ${planTierDisplay(planTier)} tier.`,
          );
        }
        const { perChargePrice, totalPrice } = resolveOptionPrice(
          t.fullPrice,
          split.installments,
          mode,
          o.manualPrice ?? null,
          o.surchargePct ?? null,
        );
        optionRows.push({
          paymentPlan: pp,
          installments: split.installments,
          mode,
          manualPrice: mode === PaymentPriceMode.manual ? Number(o.manualPrice) : null,
          surchargePct: mode === PaymentPriceMode.auto ? Number(o.surchargePct ?? 0) : null,
          perChargePrice,
          totalPrice,
          sliceDays: split.sliceDays === 'duration' ? durationDays : split.sliceDays,
          sortOrder: split.sortOrder,
        });
      }
      await tx.membershipPaymentOption.deleteMany({ where: { tierId: tierRow.id } });
      if (optionRows.length > 0) {
        await tx.membershipPaymentOption.createMany({
          data: optionRows.map((r) => ({ ...r, tierId: tierRow.id })),
        });
      }

      const features = (t.features ?? []).filter(
        (f): f is string => typeof f === 'string' && f.trim().length > 0,
      );
      await tx.membershipTierFeature.deleteMany({ where: { tierId: tierRow.id } });
      if (features.length > 0) {
        await tx.membershipTierFeature.createMany({
          data: features.map((f, i) => ({ tierId: tierRow.id, feature: f.trim(), sortOrder: i })),
        });
      }

      const ents = (t.entitlements ?? []).filter((e) => e?.resourceKey?.trim());
      await tx.membershipTierEntitlement.deleteMany({ where: { tierId: tierRow.id } });
      if (ents.length > 0) {
        await tx.membershipTierEntitlement.createMany({
          data: ents.map((e) => ({
            tierId: tierRow.id,
            resourceKey: e.resourceKey.trim(),
            quotaValue: String(e.quotaValue),
          })),
        });
      }

      const display = planTierDisplay(planTier);
      tierPrices[display] = t.fullPrice;
      tierDurations[display] = durationDays;
      tierFeatures[display] = features.map((f) => f.trim());
      for (const e of ents) {
        const resourceKey = e.resourceKey.trim();
        const cell = entitlementMatrix.get(resourceKey) ?? { resourceKey };
        if (key === 'Standard') cell.standard = String(e.quotaValue);
        else if (key === 'Pro') cell.pro = String(e.quotaValue);
        else cell.proPlus = String(e.quotaValue);
        entitlementMatrix.set(resourceKey, cell);
      }
    }

    return {
      tierPrices,
      tierFeatures,
      tierDurations,
      tierEntitlements: [...entitlementMatrix.values()],
    };
  }

  private async syncPlanBundlesTx(tx: Prisma.TransactionClient, planId: string, includedApps: unknown) {
    if (!Array.isArray(includedApps)) return;
    await tx.membershipPlanAppBundle.deleteMany({ where: { planId } });
    const rows = (includedApps as Array<Record<string, unknown>>)
      .filter((a) => a && typeof a === 'object' && (a['platform'] || a['platformName']))
      .map((a) => ({
        planId,
        platform: String(a['platform'] ?? a['platformName']),
        externalPlanId:
          a['planId'] != null
            ? String(a['planId'])
            : a['externalPlanId'] != null
              ? String(a['externalPlanId'])
              : a['id'] != null
                ? String(a['id'])
                : null,
        packageName: String(a['planName'] ?? a['name'] ?? a['platform'] ?? a['platformName']),
      }));
    if (rows.length > 0) {
      await tx.membershipPlanAppBundle.createMany({ data: rows });
    }
  }

  async createPlan(dto: CreateMembershipPlanDto, adminName?: string) {
    const plan = await this.prisma.$transaction(async (tx) => {
      const platformAccess = dto.platformAccess && dto.platformAccess.length > 0
        ? dto.platformAccess
        : Array.isArray(dto.includedApps)
        ? Array.from(new Set(dto.includedApps.map((a: any) => a.platform).filter(Boolean)))
        : [];

      const created = await tx.membershipPlan.create({
        data: {
          name: dto.name,
          description: dto.description,
          price: dto.price,
          billingCycle: dto.billingCycle,
          monthlyPrice: dto.monthlyPrice ?? dto.price,
          quarterlyPrice: dto.quarterlyPrice,
          annualPrice: dto.annualPrice,
          platformAccess,
          usageLimits: dto.usageLimits || {},
          permissions: dto.permissions || [],
          freeDelegatedTasks: dto.freeDelegatedTasks ?? 0,
          // Backwards-compatible: omitting both fields keeps the previous
          // "membership includes delegated tasks" behaviour.
          unlimitedFreeDelegatedTasks:
            dto.unlimitedFreeDelegatedTasks ??
            (dto.freeDelegatedTasks === undefined),
          includedApps: (dto.includedApps as unknown as Prisma.InputJsonValue) || [],
          tierPrices: dto.tierPrices || undefined,
          tierFeatures: dto.tierFeatures || undefined,
          tierEntitlements: dto.tierEntitlements ?? undefined,
          tierDurations: dto.tierDurations ?? undefined,
          whoItIsFor: dto.whoItIsFor || undefined,
          badge: dto.badge || undefined,
          color: dto.color || undefined,
          features: dto.features || [],
          archived: false,
        },
      });

      let result = created;
      if (dto.tiers && dto.tiers.length > 0) {
        const mirror = await this.syncPlanTiersTx(tx, created.id, dto.tiers, {
          freeDelegatedTasks: dto.freeDelegatedTasks,
          unlimitedFreeDelegatedTasks: dto.unlimitedFreeDelegatedTasks,
        });
        result = await tx.membershipPlan.update({
          where: { id: created.id },
          data: {
            tierPrices: mirror.tierPrices as unknown as Prisma.InputJsonValue,
            tierFeatures: mirror.tierFeatures as unknown as Prisma.InputJsonValue,
            tierDurations: mirror.tierDurations as unknown as Prisma.InputJsonValue,
            tierEntitlements: mirror.tierEntitlements as unknown as Prisma.InputJsonValue,
          },
        });
      }
      if (Array.isArray(dto.includedApps)) {
        await this.syncPlanBundlesTx(tx, created.id, dto.includedApps);
      }
      if (dto.whitelabelAccess !== undefined) {
        await this.syncMembershipWhitelabelAccessTx(tx, created.id, dto.whitelabelAccess);
      }

      await this.logAuditTx(tx, 'Membership Created', 'Membership', dto.name, `Created ${dto.name} membership`, adminName);
      return result;
    }, { maxWait: 15000, timeout: 30000 });

    await invalidatePublicCatalogCache(this.redis, { plans: true });
    return { success: true, data: plan };
  }

  async updatePlan(id: string, updates: UpdateMembershipPlanDto, adminName?: string) {
    const planExists = await this.prisma.membershipPlan.findUnique({ where: { id } });
    if (!planExists) throw new NotFoundException('Plan not found');

    const plan = await this.prisma.$transaction(async (tx) => {
      let platformAccess = updates.platformAccess;
      if (!platformAccess && Array.isArray(updates.includedApps)) {
        platformAccess = Array.from(new Set(updates.includedApps.map((a: any) => a.platform).filter(Boolean)));
      }

      // `tiers` and `whitelabelAccess` are relational-only inputs — never pass
      // them to the plan update.
      const { tiers, whitelabelAccess: _whitelabelAccess, ...planUpdates } = updates;
      const result = await tx.membershipPlan.update({
        where: { id },
        data: {
          ...planUpdates,
          ...(updates.includedApps ? { includedApps: updates.includedApps as unknown as Prisma.InputJsonValue } : {}),
          ...(platformAccess ? { platformAccess } : {}),
        },
      });

      if (tiers && tiers.length > 0) {
        const mirror = await this.syncPlanTiersTx(tx, id, tiers, {
          freeDelegatedTasks: updates.freeDelegatedTasks,
          unlimitedFreeDelegatedTasks: updates.unlimitedFreeDelegatedTasks,
        });
        const prevPrices = (planExists.tierPrices as Record<string, number> | null) ?? {};
        const prevFeatures = (planExists.tierFeatures as Record<string, string[]> | null) ?? {};
        const prevDurations = (planExists.tierDurations as Record<string, number> | null) ?? {};
        const prevEnts = Array.isArray(planExists.tierEntitlements)
          ? (planExists.tierEntitlements as Array<Record<string, string>>)
          : [];
        const mergedEnts = new Map<string, Record<string, string>>();
        for (const e of prevEnts) {
          const k = e.resourceKey ?? e['name'];
          if (k) mergedEnts.set(k, { ...e });
        }
        for (const cell of mirror.tierEntitlements) {
          mergedEnts.set(cell.resourceKey, { ...(mergedEnts.get(cell.resourceKey) ?? { resourceKey: cell.resourceKey }), ...cell });
        }
        await tx.membershipPlan.update({
          where: { id },
          data: {
            tierPrices: { ...prevPrices, ...mirror.tierPrices } as unknown as Prisma.InputJsonValue,
            tierFeatures: { ...prevFeatures, ...mirror.tierFeatures } as unknown as Prisma.InputJsonValue,
            tierDurations: { ...prevDurations, ...mirror.tierDurations } as unknown as Prisma.InputJsonValue,
            tierEntitlements: [...mergedEnts.values()] as unknown as Prisma.InputJsonValue,
          },
        });
      }
      if (Array.isArray(updates.includedApps)) {
        await this.syncPlanBundlesTx(tx, id, updates.includedApps);
      }
      if (updates.whitelabelAccess !== undefined) {
        await this.syncMembershipWhitelabelAccessTx(tx, id, updates.whitelabelAccess);
      }

      await this.logAuditTx(tx, 'Membership Updated', 'Membership', id, `Updated membership plan settings`, adminName);
      return result;
    }, { maxWait: 15000, timeout: 30000 });

    await invalidatePublicCatalogCache(this.redis, { plans: true });
    return { success: true, data: plan };
  }

  async deletePlan(id: string, adminName?: string) {
    const planExists = await this.prisma.membershipPlan.findUnique({ where: { id } });
    if (!planExists) throw new NotFoundException('Plan not found');

    await this.prisma.$transaction(async (tx) => {
      // G5: soft-delete — the row stays for the audit trail, hidden by the
      // soft-delete extension. Repeat delete → 404 via the pre-check above.
      await tx.membershipPlan.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.logAuditTx(tx, 'Membership Deleted', 'Membership', id, `Soft-deleted membership plan`, adminName);
    });

    await invalidatePublicCatalogCache(this.redis, { plans: true });
    return { success: true };
  }

  // ─── Access Plans CRUD ─────────────────────────────────
  private normalizeAccessVariantTier(value?: string | null): PlanTier | null {
    if (!value) return PlanTier.Standard;
    const normalized = value.toLowerCase().replace(/[^a-z+]/g, '');
    if (normalized === 'pro') return PlanTier.Pro;
    if (normalized === 'pro+' || normalized === 'proplus') return PlanTier.ProPlus;
    if (normalized === 'standard' || normalized === 'normal') return PlanTier.Standard;
    return null;
  }

  private normalizeAccessBundles(includedApps: unknown) {
    if (!Array.isArray(includedApps) || includedApps.length === 0) {
      throw new BadRequestException('Add at least one platform plan to the access pass.');
    }
    const seenPlatforms = new Set<string>();
    const rows = includedApps.map((raw) => {
      const app = raw as Record<string, unknown>;
      const platform = String(app['platform'] ?? app['platformName'] ?? '').trim();
      const externalPlanId = String(
        app['externalPlanId'] ?? app['planId'] ?? app['id'] ?? '',
      ).trim();
      const packageName = String(app['planName'] ?? app['name'] ?? platform).trim();
      if (!platform || !externalPlanId) {
        throw new BadRequestException('Each bundled platform needs a platform and a plan.');
      }
      const durationRaw = app['durationDays'];
      const durationDays =
        durationRaw != null && Number.isFinite(Number(durationRaw)) && Number(durationRaw) > 0
          ? Math.round(Number(durationRaw))
          : null;
      const key = platform.toLowerCase();
      if (seenPlatforms.has(key)) {
        throw new BadRequestException(
          `Only one plan per platform is allowed. Remove the duplicate ${platform} bundle.`,
        );
      }
      seenPlatforms.add(key);
      return {
        platform,
        externalPlanId,
        packageName,
        durationDays,
        variantTier: this.normalizeAccessVariantTier(
          typeof app['variantTier'] === 'string' ? app['variantTier'] : null,
        ),
        limits:
          app['limits'] && typeof app['limits'] === 'object'
            ? (app['limits'] as Prisma.InputJsonValue)
            : app['quotas'] && typeof app['quotas'] === 'object'
              ? (app['quotas'] as Prisma.InputJsonValue)
              : undefined,
      };
    });
    return { rows, platformAccess: Array.from(new Set(rows.map((r) => r.platform))) };
  }

  /**
   * The central pass duration is derived from the bundled platform access pass
   * plans. The longest bundled plan defines how long the purchase stays active,
   * while each bundle keeps its own duration for provisioning.
   */
  private resolveAccessPlanDuration(
    rows: Array<{ durationDays: number | null }>,
    fallback?: number | null,
  ): number {
    const durations = rows
      .map((row) => row.durationDays)
      .filter((days): days is number => typeof days === 'number' && days > 0);

    if (durations.length > 0) {
      return Math.max(...durations);
    }
    if (fallback != null && Number.isFinite(fallback) && fallback > 0) {
      return Math.round(fallback);
    }

    throw new BadRequestException(
      'Could not determine the access duration. The selected platform access pass plans must publish a duration.',
    );
  }

  private async syncAccessPlanBundlesTx(
    tx: Prisma.TransactionClient,
    accessPlanId: string,
    includedApps: unknown,
  ) {
    const { rows } = this.normalizeAccessBundles(includedApps);
    await tx.accessPlanAppBundle.deleteMany({ where: { accessPlanId } });
    await tx.accessPlanAppBundle.createMany({
      data: rows.map((row) => ({ ...row, accessPlanId })),
    });
    return rows;
  }

  async getAccessPlans() {
    const items = await this.prisma.accessPlan.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        appBundles: { orderBy: { createdAt: 'asc' } },
        whitelabelAccess: {
          include: {
            client: {
              select: { clientId: true, name: true, platformSlug: true, logoUrl: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return { success: true, data: items };
  }

  async getAccessPlan(id: string) {
    const plan = await this.prisma.accessPlan.findFirst({
      where: { id },
      include: {
        appBundles: { orderBy: { createdAt: 'asc' } },
        whitelabelAccess: {
          include: {
            client: {
              select: { clientId: true, name: true, platformSlug: true, logoUrl: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!plan) throw new NotFoundException('Access plan not found');
    return { success: true, data: plan };
  }

  async createAccessPlan(dto: CreateAccessPlanDto, adminName?: string) {
    const { rows, platformAccess } = this.normalizeAccessBundles(dto.includedApps);
    const durationDays = this.resolveAccessPlanDuration(rows, dto.durationDays);

    const plan = await this.prisma.$transaction(async (tx) => {
      const created = await tx.accessPlan.create({
        data: {
          name: dto.name.trim(),
          description: dto.description.trim(),
          price: dto.price,
          durationDays,
          platformAccess,
          features: (dto.features ?? []).map((f) => f.trim()).filter(Boolean),
          freeDelegatedTasks: dto.freeDelegatedTasks ?? 0,
          unlimitedFreeDelegatedTasks: dto.unlimitedFreeDelegatedTasks ?? false,
          whoItIsFor: dto.whoItIsFor?.trim() || undefined,
          badge: dto.badge?.trim() || undefined,
          color: dto.color?.trim() || undefined,
          archived: false,
        },
      });
      await tx.accessPlanAppBundle.createMany({
        data: rows.map((row) => ({ ...row, accessPlanId: created.id })),
      });
      if (dto.whitelabelAccess !== undefined) {
        await this.syncAccessPlanWhitelabelAccessTx(tx, created.id, dto.whitelabelAccess);
      }
      await this.logAuditTx(
        tx,
        'Access Plan Created',
        'AccessPlan',
        created.name,
        `Created ${created.name} access pass (${durationDays} days)`,
        adminName,
      );
      return created;
    }, { maxWait: 15000, timeout: 30000 });

    return { success: true, data: plan };
  }

  async updateAccessPlan(id: string, updates: UpdateAccessPlanDto, adminName?: string) {
    const existing = await this.prisma.accessPlan.findFirst({ where: { id } });
    if (!existing) throw new NotFoundException('Access plan not found');

    const bundleData = updates.includedApps
      ? this.normalizeAccessBundles(updates.includedApps)
      : null;
    const derivedDuration = bundleData
      ? this.resolveAccessPlanDuration(bundleData.rows, updates.durationDays ?? existing.durationDays)
      : updates.durationDays;

    const plan = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.accessPlan.update({
        where: { id },
        data: {
          ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
          ...(updates.description !== undefined
            ? { description: updates.description.trim() }
            : {}),
          ...(updates.price !== undefined ? { price: updates.price } : {}),
          ...(derivedDuration !== undefined ? { durationDays: derivedDuration } : {}),
          ...(updates.whoItIsFor !== undefined
            ? { whoItIsFor: updates.whoItIsFor.trim() || null }
            : {}),
          ...(updates.badge !== undefined ? { badge: updates.badge.trim() || null } : {}),
          ...(updates.color !== undefined ? { color: updates.color.trim() || null } : {}),
          ...(updates.features !== undefined
            ? { features: updates.features.map((f) => f.trim()).filter(Boolean) }
            : {}),
          ...(updates.freeDelegatedTasks !== undefined
            ? { freeDelegatedTasks: updates.freeDelegatedTasks }
            : {}),
          ...(updates.unlimitedFreeDelegatedTasks !== undefined
            ? { unlimitedFreeDelegatedTasks: updates.unlimitedFreeDelegatedTasks }
            : {}),
          ...(updates.archived !== undefined ? { archived: updates.archived } : {}),
          ...(bundleData ? { platformAccess: bundleData.platformAccess } : {}),
        },
      });
      if (bundleData) {
        await tx.accessPlanAppBundle.deleteMany({ where: { accessPlanId: id } });
        await tx.accessPlanAppBundle.createMany({
          data: bundleData.rows.map((row) => ({ ...row, accessPlanId: id })),
        });
      }
      if (updates.whitelabelAccess !== undefined) {
        await this.syncAccessPlanWhitelabelAccessTx(tx, id, updates.whitelabelAccess);
      }
      await this.logAuditTx(
        tx,
        'Access Plan Updated',
        'AccessPlan',
        id,
        'Updated access plan settings',
        adminName,
      );
      return updated;
    }, { maxWait: 15000, timeout: 30000 });

    return { success: true, data: plan };
  }

  async deleteAccessPlan(id: string, adminName?: string) {
    const existing = await this.prisma.accessPlan.findFirst({ where: { id } });
    if (!existing) throw new NotFoundException('Access plan not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.accessPlan.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.logAuditTx(
        tx,
        'Access Plan Deleted',
        'AccessPlan',
        id,
        'Soft-deleted access plan',
        adminName,
      );
    });

    return { success: true };
  }

  // ─── Packages CRUD — REMOVED ───────────────────────────────
  // MCOM holds no plans of its own (memberships-only model). Standalone plans
  // live on console-registered external platforms (external_plans mirror).

  // ─── Subscriptions ─────────────────────────────────────
  async getSubscriptions(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { businessName: { contains: search, mode: 'insensitive' } },
        { itemName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.ecosystemSubscription.findMany({
        skip,
        take: limit,
        where,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.ecosystemSubscription.count({ where }),
    ]);

    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async createSubscription(dto: CreateSubscriptionDto, adminName?: string) {
    let businessId = dto.businessId;
    if (!businessId) {
      const biz = await this.prisma.businessProfile.findFirst({ where: { businessName: dto.businessName } });
      if (!biz) throw new BadRequestException(`Business with name "${dto.businessName}" not found`);
      businessId = biz.id;
    }

    const sub = await this.prisma.$transaction(async (tx) => {
      const result = await tx.ecosystemSubscription.create({
        data: {
          businessId,
          businessName: dto.businessName,
          type: dto.type,
          itemName: dto.itemName,
          status: dto.status || 'Active',
          startDate: new Date(dto.startDate),
          endDate: new Date(dto.endDate),
          amount: dto.amount,
          billingCycle: dto.billingCycle,
        },
      });

      await this.logAuditTx(tx, 'Subscription Created', 'Subscription', dto.businessName, `Created ${dto.type} subscription`, adminName);
      return result;
    });

    return { success: true, data: sub };
  }

  async updateSubscription(id: string, dto: UpdateSubscriptionDto, adminName?: string) {
    const subExists = await this.prisma.ecosystemSubscription.findUnique({ where: { id } });
    if (!subExists) throw new NotFoundException('Subscription not found');

    const sub = await this.prisma.$transaction(async (tx) => {
      const result = await tx.ecosystemSubscription.update({
        where: { id },
        data: {
          ...(dto.status && { status: dto.status }),
          ...(dto.endDate && { endDate: new Date(dto.endDate) }),
        },
      });
      await this.logAuditTx(tx, 'Subscription Updated', 'Subscription', result.businessName, `Updated subscription status/endDate`, adminName);
      return result;
    });

    return { success: true, data: sub };
  }

  // ─── Platforms Access Control ──────────────────────────
  async getPlatforms() {
    const platforms = await this.prisma.ecosystemPlatform.findMany({ orderBy: { name: 'asc' } });
    const rules = await this.prisma.platformLaunchRule.findMany();
    return {
      success: true,
      data: {
        platforms,
        launchRules: rules,
      },
    };
  }

  async updatePlatform(id: string, dto: UpdateEcosystemPlatformDto, adminName?: string) {
    const plat = await this.prisma.ecosystemPlatform.findUnique({ where: { id } });
    if (!plat) throw new NotFoundException('Platform not found');

    const platform = await this.prisma.$transaction(async (tx) => {
      const result = await tx.ecosystemPlatform.update({
        where: { id },
        data: dto,
      });

      await this.logAuditTx(tx, 'Platform Updated', 'Platform', id, `Updated platform settings`, adminName);
      return result;
    });

    return { success: true, data: platform };
  }

  async createLaunchRule(dto: CreatePlatformLaunchRuleDto, adminName?: string) {
    const rule = await this.prisma.$transaction(async (tx) => {
      const result = await tx.platformLaunchRule.create({
        data: dto,
      });

      await this.logAuditTx(tx, 'Launch Rule Created', 'Launch Rule', dto.platformId, `Created launch rule for ${dto.platformId}`, adminName);
      return result;
    });

    return { success: true, data: rule };
  }

  async updateLaunchRule(id: string, updates: UpdatePlatformLaunchRuleDto, adminName?: string) {
    const ruleExists = await this.prisma.platformLaunchRule.findUnique({ where: { id } });
    if (!ruleExists) throw new NotFoundException('Platform launch rule not found');

    const rule = await this.prisma.$transaction(async (tx) => {
      const result = await tx.platformLaunchRule.update({
        where: { id },
        data: updates,
      });
      await this.logAuditTx(tx, 'Launch Rule Updated', 'Launch Rule', id, `Updated platform launch rule`, adminName);
      return result;
    });

    return { success: true, data: rule };
  }

  async deleteLaunchRule(id: string, adminName?: string) {
    const ruleExists = await this.prisma.platformLaunchRule.findUnique({ where: { id } });
    if (!ruleExists) throw new NotFoundException('Platform launch rule not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.platformLaunchRule.delete({ where: { id } });
      await this.logAuditTx(tx, 'Launch Rule Deleted', 'Launch Rule', id, `Deleted launch rule`, adminName);
    });

    return { success: true };
  }

  // ─── Permission Matrix ─────────────────────────────────
  async getPermissions() {
    const items = await this.prisma.permissionRole.findMany();
    return { success: true, data: items };
  }

  async updatePermissionRole(role: string, dto: UpdatePermissionRoleDto, adminName?: string) {
    const item = await this.prisma.$transaction(async (tx) => {
      const result = await tx.permissionRole.upsert({
        where: { role },
        create: {
          role,
          permissions: dto.permissions,
        },
        update: {
          permissions: dto.permissions,
        },
      });
      await this.logAuditTx(tx, 'Permissions Updated', 'Permissions', role, `Updated permissions matrix for role: ${role}`, adminName);
      return result;
    });

    return { success: true, data: item };
  }

  // ─── Finance & Revenue ─────────────────────────────────
  async getPayments(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { businessName: { contains: search, mode: 'insensitive' } },
        { invoice: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.adminPayment.findMany({
        skip,
        take: limit,
        where,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.adminPayment.count({ where }),
    ]);

    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async recordPayment(dto: RecordPaymentDto, adminName?: string) {
    const payment = await this.prisma.$transaction(async (tx) => {
      const createdPayment = await tx.adminPayment.create({
        data: {
          businessId: dto.businessId,
          businessName: dto.businessName,
          amount: dto.amount,
          currency: dto.currency || 'GBP',
          method: dto.method,
          status: dto.status,
          invoice: dto.invoice,
          type: dto.type,
        },
      });

      // Record dynamic revenue log
      await tx.revenueRecord.create({
        data: {
          date: new Date().toISOString().split('T')[0],
          amount: dto.amount,
          type: dto.type,
          source: dto.method,
        },
      });

      await this.logAuditTx(tx, 'Payment Recorded', 'Payment', dto.businessName, `Payment of £${dto.amount}`, adminName);
      return createdPayment;
    });

    return { success: true, data: payment };
  }

  async updatePaymentStatus(id: string, dto: UpdatePaymentStatusDto, adminName?: string) {
    const paymentExists = await this.prisma.adminPayment.findUnique({ where: { id } });
    if (!paymentExists) throw new NotFoundException('Payment not found');

    const payment = await this.prisma.$transaction(async (tx) => {
      const result = await tx.adminPayment.update({
        where: { id },
        data: { status: dto.status },
      });

      if (dto.status === 'Refunded') {
        await this.logAuditTx(tx, 'Payment Refunded', 'Payment', result.businessName, `Refunded £${result.amount}`, adminName);
      } else {
        await this.logAuditTx(tx, 'Payment Status Updated', 'Payment', result.businessName, `Updated payment status to ${dto.status}`, adminName);
      }
      return result;
    });

    return { success: true, data: payment };
  }

  async getRevenue(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { type: { contains: search, mode: 'insensitive' } },
        { source: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.revenueRecord.findMany({
        skip,
        take: limit,
        where,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.revenueRecord.count({ where }),
    ]);

    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  // ─── Communication ─────────────────────────────────────
  async getNotifications(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { message: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.broadcastNotification.findMany({
        skip,
        take: limit,
        where,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.broadcastNotification.count({ where }),
    ]);

    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async createNotification(dto: CreateBroadcastNotificationDto, adminName?: string) {
    const notif = await this.prisma.$transaction(async (tx) => {
      const result = await tx.broadcastNotification.create({
        data: {
          title: dto.title,
          message: dto.message,
          audience: dto.audience,
          scheduledDate: dto.scheduledDate ? new Date(dto.scheduledDate) : null,
          status: dto.status || 'Sent',
          sentCount: 0,
        },
      });

      await this.logAuditTx(tx, 'Notification Created', 'Notification', dto.title, `Created broadcast notification: ${dto.title}`, adminName);
      return result;
    });

    return { success: true, data: notif };
  }

  async updateNotification(id: string, updates: UpdateBroadcastNotificationDto, adminName?: string) {
    const notifExists = await this.prisma.broadcastNotification.findUnique({ where: { id } });
    if (!notifExists) throw new NotFoundException('Notification not found');

    const notif = await this.prisma.$transaction(async (tx) => {
      const result = await tx.broadcastNotification.update({
        where: { id },
        data: {
          ...updates,
          ...(updates.scheduledDate && { scheduledDate: new Date(updates.scheduledDate) }),
        },
      });
      await this.logAuditTx(tx, 'Notification Updated', 'Notification', result.title, `Updated broadcast notification settings`, adminName);
      return result;
    });

    return { success: true, data: notif };
  }

  async deleteNotification(id: string, adminName?: string) {
    const notifExists = await this.prisma.broadcastNotification.findUnique({ where: { id } });
    if (!notifExists) throw new NotFoundException('Notification not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.broadcastNotification.delete({ where: { id } });
      await this.logAuditTx(tx, 'Notification Deleted', 'Notification', id, `Deleted broadcast notification`, adminName);
    });

    return { success: true };
  }

  async getTickets(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { subject: { contains: search, mode: 'insensitive' } },
        { message: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.supportTicket.findMany({
        skip,
        take: limit,
        where,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.supportTicket.count({ where }),
    ]);

    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async updateTicket(id: string, dto: UpdateSupportTicketDto, adminName?: string) {
    const ticketExists = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!ticketExists) throw new NotFoundException('Support ticket not found');

    const ticket = await this.prisma.$transaction(async (tx) => {
      const result = await tx.supportTicket.update({
        where: { id },
        data: dto,
      });
      await this.logAuditTx(tx, 'Ticket Updated', 'Ticket', id, `Updated support ticket status/assignee`, adminName);
      return result;
    });

    return { success: true, data: ticket };
  }

  // ─── System Audit & Settings ──────────────────────────
  async getAuditLogs(query: AdminQueryDto) {
    const { search, page, limit } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { action: { contains: search, mode: 'insensitive' } },
        { adminName: { contains: search, mode: 'insensitive' } },
        { targetName: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        skip,
        take: limit,
        where,
        orderBy: { timestamp: 'desc' },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async clearAuditLogs(body: ClearAuditLogsDto, adminName?: string) {
    if (body.confirm !== 'CONFIRM') {
      throw new BadRequestException('Action rejected: Please confirm by sending "CONFIRM" in the body.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.auditLog.deleteMany();
      await this.logAuditTx(tx, 'Logs Cleared', 'System', 'AuditLogs', `Cleared all system audit logs`, adminName);
    });

    return { success: true };
  }

  async getSettings() {
    let settings = await this.prisma.systemSettings.findFirst();
    if (!settings) {
      // Create defaults — scalar fields come from schema-level @defaults; only
      // the JSON config blobs (which cannot be defaulted in the schema) are set here.
      settings = await this.prisma.systemSettings.create({
        data: {
          id: 'global',
          authConfig: {
            loginEnabled: true,
            registrationEnabled: true,
            ssoEnabled: false,
            passwordMinLength: 8,
            passwordRequireSpecial: true,
            passwordRequireNumber: true,
            sessionDuration: 24,
            maxSessionsPerUser: 3,
          },
          registrationFlow: {
            businessFields: ['Business Name', 'Email', 'Phone', 'Address'],
            customerFields: ['Full Name', 'Email', 'Phone'],
            requireBusinessVerification: true,
            requireEmailVerification: true,
            autoApproveBusinesses: false,
            autoApproveCustomers: true,
          },
          businessProfileConfig: {
            fields: ['Business Name', 'Description', 'Logo'],
            storefrontEnabled: true,
            googleFieldsEnabled: true,
            locationFields: ['Address', 'City', 'Postcode'],
            mediaFields: ['Logo', 'Cover Image'],
          },
        },
      });
    }
    return { success: true, data: settings };
  }

  async updateSettings(dto: UpdateSystemSettingsDto) {
    const settings = await this.prisma.systemSettings.findFirst();
    const id = settings?.id || 'global';

    const updated = await this.prisma.systemSettings.upsert({
      where: { id },
      create: {
        id,
        ...dto,
      },
      update: dto,
    });

    return { success: true, data: updated };
  }

  // ─── Localities (Boroughs, High Streets, Local Malls) ─
  async getBoroughs() {
    const items = await this.prisma.borough.findMany({ orderBy: { name: 'asc' } });
    return { success: true, data: items };
  }

  async createBorough(dto: CreateBoroughDto, adminName?: string) {
    const borough = await this.prisma.$transaction(async (tx) => {
      const result = await tx.borough.create({
        data: dto,
      });
      await this.logAuditTx(tx, 'Borough Created', 'Borough', dto.name, `Onboarded borough ${dto.name}`, adminName);
      return result;
    });

    return { success: true, data: borough };
  }

  async updateBorough(id: string, updates: UpdateBoroughDto, adminName?: string) {
    const boroughExists = await this.prisma.borough.findUnique({ where: { id } });
    if (!boroughExists) throw new NotFoundException('Borough not found');

    const borough = await this.prisma.$transaction(async (tx) => {
      const result = await tx.borough.update({
        where: { id },
        data: updates,
      });
      await this.logAuditTx(tx, 'Borough Updated', 'Borough', id, `Updated borough settings`, adminName);
      return result;
    });

    return { success: true, data: borough };
  }

  async deleteBorough(id: string, adminName?: string) {
    const boroughExists = await this.prisma.borough.findUnique({ where: { id } });
    if (!boroughExists) throw new NotFoundException('Borough not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.borough.delete({ where: { id } });
      await this.logAuditTx(tx, 'Borough Deleted', 'Borough', id, `Deleted borough`, adminName);
    });

    return { success: true };
  }

  async getHighStreets() {
    const items = await this.prisma.highStreet.findMany({ orderBy: { name: 'asc' } });
    return { success: true, data: items };
  }

  async createHighStreet(dto: CreateHighStreetDto, adminName?: string) {
    const hs = await this.prisma.$transaction(async (tx) => {
      const result = await tx.highStreet.create({
        data: dto,
      });
      await this.logAuditTx(tx, 'HighStreet Created', 'HighStreet', dto.name, `Created high street: ${dto.name}`, adminName);
      return result;
    });

    return { success: true, data: hs };
  }

  async updateHighStreet(id: string, updates: UpdateHighStreetDto, adminName?: string) {
    const hsExists = await this.prisma.highStreet.findUnique({ where: { id } });
    if (!hsExists) throw new NotFoundException('High street not found');

    const hs = await this.prisma.$transaction(async (tx) => {
      const result = await tx.highStreet.update({
        where: { id },
        data: updates,
      });
      await this.logAuditTx(tx, 'HighStreet Updated', 'HighStreet', id, `Updated high street settings`, adminName);
      return result;
    });

    return { success: true, data: hs };
  }

  async deleteHighStreet(id: string, adminName?: string) {
    const hsExists = await this.prisma.highStreet.findUnique({ where: { id } });
    if (!hsExists) throw new NotFoundException('High street not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.highStreet.delete({ where: { id } });
      await this.logAuditTx(tx, 'HighStreet Deleted', 'HighStreet', id, `Deleted high street`, adminName);
    });

    return { success: true };
  }

  async getLocalMalls() {
    const items = await this.prisma.localMall.findMany({ orderBy: { name: 'asc' } });
    return { success: true, data: items };
  }

  async createLocalMall(dto: CreateLocalMallDto, adminName?: string) {
    const existing = await this.prisma.localMall.findUnique({ where: { slug: dto.slug } });
    if (existing) throw new ConflictException('Slug already exists');

    const mall = await this.prisma.$transaction(async (tx) => {
      const result = await tx.localMall.create({
        data: {
          name: dto.name,
          postcodes: dto.postcodes,
          borough: dto.borough,
          cityId: dto.cityId,
          boroughId: dto.boroughId,
          highStreetId: dto.highStreetId,
          primaryHighStreet: dto.primaryHighStreet,
          additionalHighStreets: dto.additionalHighStreets,
          businesses: dto.businesses ?? 0,
          customers: dto.customers ?? 0,
          campaigns: dto.campaigns ?? 0,
          events: dto.events ?? 0,
          status: dto.status || 'Active',
          createdDate: dto.createdDate ? new Date(dto.createdDate) : new Date(),
          description: dto.description,
          longDescription: dto.longDescription,
          slug: dto.slug,
          logo: dto.logo,
          coverBanner: dto.coverBanner,
          mobileBanner: dto.mobileBanner,
          primaryColour: dto.primaryColour,
          secondaryColour: dto.secondaryColour,
          welcomeMessage: dto.welcomeMessage,
          tagline: dto.tagline,
          radiusCoverage: dto.radiusCoverage,
          allowBusinessesOutsidePostcode: dto.allowBusinessesOutsidePostcode ?? false,
          allowVirtualBusinesses: dto.allowVirtualBusinesses ?? true,
          allowHomeBusinesses: dto.allowHomeBusinesses ?? true,
          requireVerification: dto.requireVerification ?? true,
          requireAuditCompletion: dto.requireAuditCompletion ?? false,
          requireMembershipApproval: dto.requireMembershipApproval ?? true,
          leadConsultant: dto.leadConsultant,
          leadConsultantId: dto.leadConsultantId,
          assignedAccountManagers: dto.assignedAccountManagers || [],
          assignedAccountManagerIds: dto.assignedAccountManagerIds || [],
          assignedAgents: dto.assignedAgents || [],
          assignedAgentIds: dto.assignedAgentIds || [],
          supportTeam: dto.supportTeam || [],
          enableAudit: dto.enableAudit ?? true,
          enableRewards: dto.enableRewards ?? true,
          enableLoyalty: dto.enableLoyalty ?? true,
          enableQLinks: dto.enableQLinks ?? true,
          enableSpin: dto.enableSpin ?? true,
          enableEvents: dto.enableEvents ?? true,
          enableCampaigns: dto.enableCampaigns ?? true,
          enablePushNotifications: dto.enablePushNotifications ?? true,
          enableMarketplace: dto.enableMarketplace ?? false,
          allowGuestBrowsing: dto.allowGuestBrowsing ?? true,
          requireRegistrationForRewards: dto.requireRegistrationForRewards ?? true,
          requireRegistrationForSpin: dto.requireRegistrationForSpin ?? true,
          enableAutoLocationDetection: dto.enableAutoLocationDetection ?? true,
          allowManualLocalMallSwitching: dto.allowManualLocalMallSwitching ?? true,
          autoApproveBusinesses: dto.autoApproveBusinesses ?? false,
          manualApprovalRequired: dto.manualApprovalRequired ?? true,
          requireDocumentVerification: dto.requireDocumentVerification ?? true,
          requireGoogleBusinessMatch: dto.requireGoogleBusinessMatch ?? false,
          requireAuditCompletionForBusiness: dto.requireAuditCompletionForBusiness ?? true,
          defaultMembershipPackage: dto.defaultMembershipPackage,
          featuredBusinesses: dto.featuredBusinesses || [],
          featuredCategories: dto.featuredCategories || [],
          featuredCampaigns: dto.featuredCampaigns || [],
          featuredEvents: dto.featuredEvents || [],
          featuredRewards: dto.featuredRewards || [],
          featuredSpinCampaigns: dto.featuredSpinCampaigns || [],
          featuredHighStreets: dto.featuredHighStreets || [],
          categoryPriorities: dto.categoryPriorities || {},
          allowBoroughCampaigns: dto.allowBoroughCampaigns ?? true,
          allowHighStreetCampaigns: dto.allowHighStreetCampaigns ?? true,
          allowJointCampaigns: dto.allowJointCampaigns ?? false,
          allowSeasonalCampaigns: dto.allowSeasonalCampaigns ?? true,
          campaignApprovalRequired: dto.campaignApprovalRequired ?? true,
          enableEventsModule: dto.enableEventsModule ?? true,
          requireEventApproval: dto.requireEventApproval ?? true,
          maxEventsPerBusiness: dto.maxEventsPerBusiness ?? 5,
          allowCommunityEvents: dto.allowCommunityEvents ?? true,
          allowBusinessEvents: dto.allowBusinessEvents ?? true,
          enableRewardsModule: dto.enableRewardsModule ?? true,
          enableLoyaltyModule: dto.enableLoyaltyModule ?? true,
          enableBonusCampaigns: dto.enableBonusCampaigns ?? false,
          enableDoublePointDays: dto.enableDoublePointDays ?? true,
          enableSeasonalRewards: dto.enableSeasonalRewards ?? true,
          enableSpinModule: dto.enableSpinModule ?? true,
          allowBusinessSponsoredSpins: dto.allowBusinessSponsoredSpins ?? true,
          allowBoroughSpins: dto.allowBoroughSpins ?? false,
          allowSeasonalSpins: dto.allowSeasonalSpins ?? true,
          maxSpinsPerCustomer: dto.maxSpinsPerCustomer ?? 3,
          enableRotator: dto.enableRotator ?? true,
          enableLocalFeedDistribution: dto.enableLocalFeedDistribution ?? true,
          enableBoroughFeedDistribution: dto.enableBoroughFeedDistribution ?? false,
          enableFeaturedPlacement: dto.enableFeaturedPlacement ?? true,
        },
      });

      await this.logAuditTx(tx, 'LocalMall Created', 'LocalMall', dto.name, `Created LocalMall postcode territory`, adminName);
      return result;
    });

    return { success: true, data: mall };
  }

  async updateLocalMall(id: string, updates: UpdateLocalMallDto, adminName?: string) {
    const mallExists = await this.prisma.localMall.findUnique({ where: { id } });
    if (!mallExists) throw new NotFoundException('Local mall not found');

    try {
      const mall = await this.prisma.$transaction(async (tx) => {
        const result = await tx.localMall.update({
          where: { id },
          data: updates,
        });
        await this.logAuditTx(tx, 'LocalMall Updated', 'LocalMall', id, `Updated LocalMall settings`, adminName);
        return result;
      });

      return { success: true, data: mall };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A local mall with this slug already exists');
      }
      throw error;
    }
  }

  async deleteLocalMall(id: string, adminName?: string) {
    const mallExists = await this.prisma.localMall.findUnique({ where: { id } });
    if (!mallExists) throw new NotFoundException('Local mall not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.localMall.delete({ where: { id } });
      await this.logAuditTx(tx, 'LocalMall Deleted', 'LocalMall', id, `Deleted LocalMall`, adminName);
    });

    return { success: true };
  }

  // ─── Cities ───────────────────────────────────────────────
  async getCities() {
    const items = await this.prisma.city.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { boroughs: true, highStreets: true, localMalls: true },
        },
      },
    });
    return { success: true, data: items };
  }

  async createCity(dto: CreateCityDto, adminName?: string) {
    const existing = await this.prisma.city.findUnique({ where: { name: dto.name } });
    if (existing) throw new ConflictException('A city with this name already exists');

    const city = await this.prisma.$transaction(async (tx) => {
      const result = await tx.city.create({
        data: {
          name: dto.name,
          region: dto.region,
          country: dto.country || 'United Kingdom',
        },
      });
      await this.logAuditTx(tx, 'City Created', 'City', dto.name, `Created city ${dto.name}`, adminName);
      return result;
    });

    return { success: true, data: city };
  }

  async updateCity(id: string, dto: UpdateCityDto, adminName?: string) {
    const existing = await this.prisma.city.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('City not found');

    if (dto.name && dto.name !== existing.name) {
      const nameMatch = await this.prisma.city.findUnique({ where: { name: dto.name } });
      if (nameMatch) throw new ConflictException('A city with this name already exists');
    }

    const city = await this.prisma.$transaction(async (tx) => {
      const result = await tx.city.update({ where: { id }, data: dto });
      await this.logAuditTx(tx, 'City Updated', 'City', result.name, `Updated city ${result.name}`, adminName);
      return result;
    });

    return { success: true, data: city };
  }

  async deleteCity(id: string, adminName?: string) {
    const existing = await this.prisma.city.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('City not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.city.delete({ where: { id } });
      await this.logAuditTx(tx, 'City Deleted', 'City', existing.name, `Deleted city ${existing.name}`, adminName);
    });

    return { success: true };
  }

  // ─── Assigned users per entity (businesses + affiliates) ───
  private paginateAssignedUsers(rows: AssignedUserRow[], query?: AssignedUsersQueryDto) {
    const search = (query?.search || '').trim().toLowerCase();
    const filtered = search
      ? rows.filter((row) =>
          [
            row.businessName,
            row.email,
            row.phone,
            row.postcode,
            row.category,
            row.user?.firstName,
            row.user?.lastName,
          ]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(search)),
        )
      : rows;

    filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query?.limit) || 10));
    const total = filtered.length;
    const data = filtered.slice((page - 1) * limit, page * limit);

    return {
      success: true,
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  private async getAssignedBusinesses(
    where: Prisma.BusinessProfileWhereInput,
    query?: AssignedUsersQueryDto,
  ) {
    const data = await this.prisma.businessProfile.findMany({
      where: { ...where, deletedAt: null },
      select: {
        id: true,
        businessName: true,
        businessType: true,
        email: true,
        phone: true,
        address: true,
        postcode: true,
        industry: true,
        category: true,
        subCategory: true,
        membershipLevel: true,
        membershipStatus: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    const rows: AssignedUserRow[] = data.map((business) => ({
      id: business.id,
      userType: 'BUSINESS',
      businessName: business.businessName,
      email: business.email,
      phone: business.phone,
      postcode: business.postcode,
      category: business.category || business.industry || business.businessType,
      createdAt: business.createdAt,
      user: business.user,
    }));
    return this.paginateAssignedUsers(rows, query);
  }

  /**
   * Combined business + affiliate listing for a geographic scope.
   * Affiliates only participate in geographic scopes (not sector/category).
   */
  private async getAssignedUsers(
    field: 'cityId' | 'boroughId' | 'highStreetId' | 'localMallId',
    id: string,
    query?: AssignedUsersQueryDto,
  ) {
    const role = query?.role || 'ALL';

    const businessPromise =
      role === 'ALL' || role === 'BUSINESS'
        ? this.prisma.businessProfile.findMany({
            where: { [field]: id, deletedAt: null },
            select: {
              id: true,
              businessName: true,
              businessType: true,
              email: true,
              phone: true,
              postcode: true,
              industry: true,
              category: true,
              createdAt: true,
              user: {
                select: { id: true, email: true, firstName: true, lastName: true },
              },
            },
          })
        : Promise.resolve([]);

    const affiliateSelect = {
      id: true,
      phone: true,
      postcode: true,
      createdAt: true,
      user: {
        select: { id: true, email: true, firstName: true, lastName: true },
      },
    } as const;

    const agentPromise =
      role === 'ALL' || role === 'AGENT'
        ? this.prisma.agentProfile.findMany({
            where: { [field]: id, deletedAt: null },
            select: affiliateSelect,
          })
        : Promise.resolve([]);

    const consultantPromise =
      role === 'ALL' || role === 'CONSULTANT'
        ? this.prisma.consultantProfile.findMany({
            where: { [field]: id, deletedAt: null },
            select: affiliateSelect,
          })
        : Promise.resolve([]);

    const managerPromise =
      role === 'ALL' || role === 'ACCOUNT_MANAGER'
        ? this.prisma.accountManagerProfile.findMany({
            where: { [field]: id, deletedAt: null },
            select: affiliateSelect,
          })
        : Promise.resolve([]);

    const [businesses, agents, consultants, managers] = await Promise.all([
      businessPromise,
      agentPromise,
      consultantPromise,
      managerPromise,
    ]);

    const businessRows: AssignedUserRow[] = businesses.map((business) => ({
      id: business.id,
      userType: 'BUSINESS',
      businessName: business.businessName,
      email: business.email,
      phone: business.phone,
      postcode: business.postcode,
      category: business.category || business.industry || business.businessType,
      createdAt: business.createdAt,
      user: business.user,
    }));

    const mapAffiliate = (
      rows: typeof agents,
      userType: AssignedUserRow['userType'],
      label: string,
    ): AssignedUserRow[] =>
      rows.map((profile) => {
        const fullName = [profile.user?.firstName, profile.user?.lastName]
          .filter(Boolean)
          .join(' ')
          .trim();
        return {
          id: profile.id,
          userType,
          businessName: fullName || profile.user?.email || label,
          email: profile.user?.email || '',
          phone: profile.phone,
          postcode: profile.postcode,
          category: label,
          createdAt: profile.createdAt,
          user: profile.user,
        };
      });

    const rows = [
      ...businessRows,
      ...mapAffiliate(agents, 'AGENT', 'Agent'),
      ...mapAffiliate(consultants, 'CONSULTANT', 'Consultant'),
      ...mapAffiliate(managers, 'ACCOUNT_MANAGER', 'Account Manager'),
    ];

    return this.paginateAssignedUsers(rows, query);
  }

  getCityBusinesses(id: string, query?: AssignedUsersQueryDto) {
    return this.getAssignedUsers('cityId', id, query);
  }

  getBoroughBusinesses(id: string, query?: AssignedUsersQueryDto) {
    return this.getAssignedUsers('boroughId', id, query);
  }

  getHighStreetBusinesses(id: string, query?: AssignedUsersQueryDto) {
    return this.getAssignedUsers('highStreetId', id, query);
  }

  getLocalMallBusinesses(id: string, query?: AssignedUsersQueryDto) {
    return this.getAssignedUsers('localMallId', id, query);
  }

  getSectorBusinesses(id: string, query?: AssignedUsersQueryDto) {
    return this.getAssignedBusinesses({ sectorId: id }, query);
  }

  getCategoryBusinesses(id: string, query?: AssignedUsersQueryDto) {
    return this.getAssignedBusinesses({ categoryId: id }, query);
  }

  getSubCategoryBusinesses(id: string, query?: AssignedUsersQueryDto) {
    return this.getAssignedBusinesses({ subCategoryId: id }, query);
  }

  /** Manual trigger for the same delta-checked aggregation the cron runs. */
  runLocationAggregation() {
    return this.locationAggregation.aggregateAll();
  }

  /**
   * Backfills location assignments for existing businesses that already have a
   * postcode but predate auto-assignment. Runs the delta-checked aggregation
   * afterwards so the admin counts update immediately.
   */
  async backfillBusinessLocations(dto: BackfillBusinessLocationsDto = {}) {
    const summary = await this.locationAssignment.backfillBusinesses({
      limit: dto.limit,
      dryRun: dto.dryRun,
    });
    const customers = await this.locationAssignment.backfillCustomers({
      limit: dto.limit,
      dryRun: dto.dryRun,
    });

    const aggregation =
      summary.dryRun || (summary.assigned === 0 && customers.assigned === 0)
        ? null
        : await this.locationAggregation.aggregateAll();

    return { success: true, data: { ...summary, customers, aggregation } };
  }

  /**
   * One-time UK reference data import. Administrative areas come from the ONS
   * Open Geography Portal; malls are a best-effort OSM import.
   */
  async importUkReferenceData(dto: ImportUkReferenceDataDto = {}) {
    const administrative =
      dto.includeAdministrative === false
        ? null
        : await this.ukReferenceData.importAdministrativeAreas();

    const malls =
      dto.includeMalls === false ? null : await this.ukReferenceData.importMalls(dto.mallLimit);

    const aggregation = dto.includeAdministrative === false ? null : await this.locationAggregation.aggregateAll();

    return { success: true, data: { administrative, malls, aggregation } };
  }
}
