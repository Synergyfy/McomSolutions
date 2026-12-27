import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type NotificationClient = {
  notification: {
    findFirst: (args: any) => Promise<unknown>;
    create: (args: any) => Promise<unknown>;
  };
  foundationalEnrolment: {
    findUnique: (args: any) => Promise<any>;
  };
  user: {
    findMany: (args: any) => Promise<Array<{ id: string }>>;
  };
  foundationalStaffAssignment: {
    findMany: (args: any) => Promise<Array<{ staffUserId: string }>>;
  };
};

export interface FoundationalNotificationInput {
  eventKey: string;
  title: string;
  message: string;
  businessId?: string | null;
  userId?: string | null;
  enrolmentId?: string | null;
  activityId?: string | null;
  link?: string | null;
}

/**
 * In-app notification helper for the Foundational Access Programme. Reuses the
 * existing Notification table with `type: 'foundational_programme'` and
 * idempotent `eventKey` stored in `data`. Failures never break a business
 * transaction.
 */
@Injectable()
export class FoundationalNotificationService {
  private readonly logger = new Logger(FoundationalNotificationService.name);

  constructor(private readonly prisma: PrismaService) {}

  async notify(
    client: Prisma.TransactionClient | PrismaService,
    input: FoundationalNotificationInput,
  ): Promise<void> {
    const db = client as unknown as NotificationClient;
    try {
      const where: Record<string, unknown> = {
        type: 'foundational_programme',
        data: { path: ['eventKey'], equals: input.eventKey },
      };
      if (input.businessId) where.businessId = input.businessId;
      if (input.userId) where.userId = input.userId;
      const existing = await db.notification.findFirst({ where, select: { id: true } });
      if (existing) return;

      await db.notification.create({
        data: {
          businessId: input.businessId ?? null,
          userId: input.userId ?? null,
          type: 'foundational_programme',
          title: input.title,
          message: input.message,
          data: {
            eventKey: input.eventKey,
            ...(input.enrolmentId ? { enrolmentId: input.enrolmentId } : {}),
            ...(input.activityId ? { activityId: input.activityId } : {}),
            ...(input.link ? { link: input.link } : {}),
          },
        },
      });
    } catch (err) {
      this.logger.warn(
        `Could not create foundational notification ${input.eventKey}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  /** Notify the business owner for an enrolment. Returns owner details. */
  async notifyEnrolmentOwner(
    client: Prisma.TransactionClient | PrismaService,
    enrolmentId: string,
    input: {
      eventKey: string;
      title: string;
      message: string;
      activityId?: string | null;
      link?: string | null;
    },
  ): Promise<void> {
    const db = client as unknown as NotificationClient;
    try {
      const enrolment = await db.foundationalEnrolment.findUnique({
        where: { id: enrolmentId },
        select: {
          id: true,
          businessId: true,
          business: { select: { userId: true } },
        },
      });
      if (!enrolment) return;
      await this.notify(client, {
        ...input,
        businessId: enrolment.businessId,
        userId: enrolment.business?.userId ?? null,
        enrolmentId,
      });
    } catch (err) {
      this.logger.warn(
        `Could not notify owner for enrolment ${enrolmentId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  /** Notify admins + assigned staff (with canView) for an enrolment. */
  async notifyStaffForEnrolment(
    client: Prisma.TransactionClient | PrismaService,
    enrolmentId: string,
    input: {
      eventKey: string;
      title: string;
      message: string;
      link?: string | null;
    },
  ): Promise<void> {
    const db = client as unknown as NotificationClient;
    try {
      const [admins, assignments, enrolment] = await Promise.all([
        db.user.findMany({
          where: { role: 'ADMIN', deletedAt: null },
          select: { id: true },
          take: 50,
        }),
        db.foundationalStaffAssignment.findMany({
          where: { enrolmentId, canView: true },
          select: { staffUserId: true },
        }),
        db.foundationalEnrolment.findUnique({
          where: { id: enrolmentId },
          select: { businessId: true },
        }),
      ]);
      const userIds = [
        ...new Set([
          ...admins.map((user) => user.id),
          ...assignments.map((assignment) => assignment.staffUserId),
        ]),
      ];
      for (const userId of userIds) {
        await this.notify(client, {
          eventKey: `${input.eventKey}:${userId}`,
          title: input.title,
          message: input.message,
          userId,
          // Keep staff review notifications strictly scoped to the staff
          // userId; setting businessId would leak them into the business
          // owner's inbox because NotificationService queries OR(userId, businessId).
          businessId: null,
          enrolmentId,
          link: input.link ?? null,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Could not notify staff for enrolment ${enrolmentId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }
}
