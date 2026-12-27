import { FoundationalEnrolmentStatus } from '@prisma/client';

/**
 * Enrolment statuses that still have a live participation record.
 * PENDING_PAYMENT participates in the one-live-enrolment partial unique index
 * but is NOT considered active access for dashboard/onboarding purposes.
 */
export const FOUNDATIONAL_ACTIVE_STATUSES: FoundationalEnrolmentStatus[] = [
  FoundationalEnrolmentStatus.ENROLLED,
  FoundationalEnrolmentStatus.ACTIVE,
  FoundationalEnrolmentStatus.PAUSED,
  FoundationalEnrolmentStatus.AWAITING_FINAL_REVIEW,
];

export const FOUNDATIONAL_LIVE_STATUSES: FoundationalEnrolmentStatus[] = [
  FoundationalEnrolmentStatus.PENDING_PAYMENT,
  ...FOUNDATIONAL_ACTIVE_STATUSES,
];

/** Configurable programme-version settings with safe defaults. */
export interface FoundationalVersionSettings {
  finalReviewRequired: boolean;
  allowParticipantPause: boolean;
  allowReEnrolment: boolean;
  allowRepeatAfterCompletion: boolean;
  allowEarlyCompletion: boolean;
  earlyCompletionPolicy: 'NONE' | 'MANUAL_REVIEW';
  requiresPayment: boolean;
  requiresApproval: boolean;
  invitationOnly: boolean;
  externalEnrolment: boolean;
  conflictPolicy: 'SHOW_ALL' | 'PRIMARY_ONLY' | 'REFER_REVIEW';
  progressMode: 'MANDATORY_COUNT' | 'ALL_ACTIVITIES' | 'WEIGHTED_POINTS';
  requireIndependentApproval: boolean;
  showUnapprovedRecommendations: boolean;
  generateRecommendationsOnCompletion: boolean;
  allowSelfWithdraw: boolean;
}

export const DEFAULT_VERSION_SETTINGS: FoundationalVersionSettings = {
  finalReviewRequired: true,
  allowParticipantPause: false,
  allowReEnrolment: true,
  allowRepeatAfterCompletion: false,
  allowEarlyCompletion: true,
  earlyCompletionPolicy: 'NONE',
  requiresPayment: true,
  requiresApproval: false,
  invitationOnly: false,
  externalEnrolment: false,
  conflictPolicy: 'SHOW_ALL',
  progressMode: 'MANDATORY_COUNT',
  requireIndependentApproval: true,
  showUnapprovedRecommendations: false,
  generateRecommendationsOnCompletion: true,
  allowSelfWithdraw: false,
};

export function mergeVersionSettings(raw: unknown): FoundationalVersionSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_VERSION_SETTINGS };
  }
  const input = raw as Record<string, unknown>;
  const merged = { ...DEFAULT_VERSION_SETTINGS };
  for (const key of Object.keys(DEFAULT_VERSION_SETTINGS) as (keyof FoundationalVersionSettings)[]) {
    if (typeof input[key] === typeof merged[key]) {
      // Narrow boolean/string union values safely via runtime allow-lists.
      if (typeof merged[key] === 'boolean' && typeof input[key] === 'boolean') {
        (merged as unknown as Record<string, unknown>)[key] = input[key];
      } else if (typeof merged[key] === 'string' && typeof input[key] === 'string') {
        (merged as unknown as Record<string, unknown>)[key] = input[key];
      }
    }
  }
  const conflictPolicies = ['SHOW_ALL', 'PRIMARY_ONLY', 'REFER_REVIEW'];
  if (!conflictPolicies.includes(merged.conflictPolicy)) {
    merged.conflictPolicy = DEFAULT_VERSION_SETTINGS.conflictPolicy;
  }
  const progressModes = ['MANDATORY_COUNT', 'ALL_ACTIVITIES', 'WEIGHTED_POINTS'];
  if (!progressModes.includes(merged.progressMode)) {
    merged.progressMode = DEFAULT_VERSION_SETTINGS.progressMode;
  }
  const earlyPolicies = ['NONE', 'MANUAL_REVIEW'];
  if (!earlyPolicies.includes(merged.earlyCompletionPolicy)) {
    merged.earlyCompletionPolicy = DEFAULT_VERSION_SETTINGS.earlyCompletionPolicy;
  }
  return merged;
}
