import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MeetingParticipantRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';

export type MeetingNotificationEvent =
  | 'CREATED'
  | 'UPDATED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'RESCHEDULE_PROPOSED'
  | 'RESCHEDULE_ACCEPTED'
  | 'RESCHEDULE_REJECTED'
  | 'CANCELLED'
  | 'COMPLETED';

interface NotifiableParticipant {
  userId: string;
  role: MeetingParticipantRole;
  name: string;
  email: string;
}

export interface NotifiableMeeting {
  id: string;
  title: string;
  status: string;
  startAt: string;
  endAt: string;
  timezone: string;
  business: { id: string; businessName: string } | null;
  participants: NotifiableParticipant[];
  pendingReschedule?: {
    proposedStartAt: string;
    proposedEndAt: string;
  } | null;
}

export interface MeetingNotificationInput {
  event: MeetingNotificationEvent;
  meeting: NotifiableMeeting;
  actorUserId: string;
  reason?: string | null;
  at?: { startAt: string; endAt: string };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class MeetingNotificationsService {
  private readonly logger = new Logger(MeetingNotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  private chsUrl(): string {
    return (
      this.config.get<string>('FRONTEND_URL') ||
      process.env.FRONTEND_URL ||
      'http://localhost:3000'
    ).replace(/\/+$/, '');
  }

  private affiliateUrl(): string {
    return (
      this.config.get<string>('AFFILIATE_FRONTEND_URL') ||
      process.env.AFFILIATE_FRONTEND_URL ||
      'http://localhost:7089'
    ).replace(/\/+$/, '');
  }

  private linkFor(role: MeetingParticipantRole): string {
    if (role === MeetingParticipantRole.BUSINESS_OWNER) {
      return `${this.chsUrl()}/dashboard/meetings`;
    }
    if (role === MeetingParticipantRole.ACCOUNT_MANAGER) {
      return `${this.affiliateUrl()}/dashboard/account-manager/meetings`;
    }
    return `${this.affiliateUrl()}/dashboard/consultant/meetings`;
  }

  private formatWhen(iso: string, timezone: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    try {
      return new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'full',
        timeStyle: 'short',
        timeZone: timezone || 'Europe/London',
      }).format(date);
    } catch {
      return date.toUTCString();
    }
  }

  /**
   * Best-effort in-app + email fan-out. Never throws: meeting state changes
   * must not be rolled back because a notification/email transport failed.
   */
  async notify(input: MeetingNotificationInput): Promise<void> {
    const { event, meeting, actorUserId } = input;
    const actor = meeting.participants.find((p) => p.userId === actorUserId);
    const actorName = actor?.name || 'A participant';
    const other = meeting.participants.find((p) => p.userId !== actorUserId);
    const at = input.at ?? {
      startAt: meeting.pendingReschedule?.proposedStartAt ?? meeting.startAt,
      endAt: meeting.pendingReschedule?.proposedEndAt ?? meeting.endAt,
    };
    const when = this.formatWhen(at.startAt, meeting.timezone);
    const reason = input.reason?.trim() || null;

    const { title, message, subject } = this.buildCopy({
      event,
      meetingTitle: meeting.title,
      actorName,
      otherName: other?.name,
      when,
      reason,
    });

    const rows = meeting.participants.map((participant) => ({
      userId: participant.userId,
      // Only the business-owner row is scoped to the business inbox; adding
      // businessId to the AM/consultant row would leak it into the business
      // notification feed (which queries by userId OR businessId).
      businessId:
        participant.role === MeetingParticipantRole.BUSINESS_OWNER
          ? meeting.business?.id ?? null
          : null,
      type: 'meeting',
      title,
      message,
      data: {
        meetingId: meeting.id,
        event,
        status: meeting.status,
      },
    }));

    const tasks: Promise<unknown>[] = [
      this.prisma.notification.createMany({ data: rows }),
      ...meeting.participants.map((participant) =>
        this.mail.send({
          to: participant.email,
          subject,
          html: `
            <p>Hi ${escapeHtml(participant.name)},</p>
            <p>${escapeHtml(message)}</p>
            <p><strong>${escapeHtml(meeting.title)}</strong><br/>${escapeHtml(when)}</p>
            <p><a href="${this.linkFor(participant.role)}">Open your meetings</a></p>
          `,
        }),
      ),
    ];

    const results = await Promise.allSettled(tasks);
    for (const result of results) {
      if (result.status === 'rejected') {
        this.logger.warn(
          `Meeting notification step failed for meeting ${meeting.id}: ${
            result.reason instanceof Error ? result.reason.message : String(result.reason)
          }`,
        );
      }
    }
  }

  private buildCopy(input: {
    event: MeetingNotificationEvent;
    meetingTitle: string;
    actorName: string;
    otherName?: string;
    when: string;
    reason: string | null;
  }): { title: string; message: string; subject: string } {
    const { event, meetingTitle, actorName, when, reason } = input;
    const reasonSuffix = reason ? ` Reason: ${reason}` : '';
    switch (event) {
      case 'CREATED':
        return {
          title: 'New meeting invitation',
          subject: `Meeting invitation: ${meetingTitle}`,
          message: `${actorName} invited you to "${meetingTitle}" on ${when}. Accept or decline it from your meetings page.`,
        };
      case 'UPDATED':
        return {
          title: 'Meeting details updated',
          subject: `Meeting updated: ${meetingTitle}`,
          message: `${actorName} updated the details for "${meetingTitle}".`,
        };
      case 'ACCEPTED':
        return {
          title: 'Meeting accepted',
          subject: `Meeting accepted: ${meetingTitle}`,
          message: `${actorName} accepted the meeting "${meetingTitle}" on ${when}.`,
        };
      case 'REJECTED':
        return {
          title: 'Meeting declined',
          subject: `Meeting declined: ${meetingTitle}`,
          message: `${actorName} declined the meeting "${meetingTitle}".${reasonSuffix}`,
        };
      case 'RESCHEDULE_PROPOSED':
        return {
          title: 'Meeting postponed — response needed',
          subject: `New time proposed: ${meetingTitle}`,
          message: `${actorName} proposed a new time for "${meetingTitle}": ${when}. Accept or reject the new time from your meetings page.${reasonSuffix}`,
        };
      case 'RESCHEDULE_ACCEPTED':
        return {
          title: 'New meeting time accepted',
          subject: `Meeting rescheduled: ${meetingTitle}`,
          message: `${actorName} accepted the new time for "${meetingTitle}": ${when}.`,
        };
      case 'RESCHEDULE_REJECTED':
        return {
          title: 'New meeting time rejected',
          subject: `Meeting time rejected: ${meetingTitle}`,
          message: `${actorName} rejected the proposed new time for "${meetingTitle}". The original time remains in place.${reasonSuffix}`,
        };
      case 'CANCELLED':
        return {
          title: 'Meeting cancelled',
          subject: `Meeting cancelled: ${meetingTitle}`,
          message: `${actorName} cancelled the meeting "${meetingTitle}".${reasonSuffix}`,
        };
      case 'COMPLETED':
        return {
          title: 'Meeting marked as done',
          subject: `Meeting completed: ${meetingTitle}`,
          message: `${actorName} marked the meeting "${meetingTitle}" as done.`,
        };
      default:
        return {
          title: 'Meeting updated',
          subject: `Meeting updated: ${meetingTitle}`,
          message: `${actorName} updated "${meetingTitle}".`,
        };
    }
  }
}
