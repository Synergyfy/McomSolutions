export type FoundationalActivityStatus =
  | 'LOCKED'
  | 'AVAILABLE'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'AWAITING_VERIFICATION'
  | 'CHANGES_REQUESTED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'OVERDUE'
  | 'EXEMPTED'
  | 'CANCELLED'

export type FoundationalQuestionType =
  | 'SHORT_TEXT'
  | 'LONG_TEXT'
  | 'SINGLE_CHOICE'
  | 'MULTI_CHOICE'
  | 'YES_NO'
  | 'DROPDOWN'
  | 'DATE'
  | 'NUMBER'
  | 'FILE_UPLOAD'
  | 'URL'
  | 'RATING'
  | 'CONDITIONAL_CHOICE'

export interface FoundationalSectionProgress {
  sectionId: string
  sectionKey: string
  title?: string
  sortOrder: number
  isMandatory: boolean
  status: 'LOCKED' | 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'
  mandatoryTotal: number
  mandatoryCompleted: number
  totalActivities: number
  completedActivities: number
  progressPercent: number
}

export interface FoundationalOverview {
  id: string
  status: string
  paymentStatus: string
  programmeId: string
  programmeName: string
  programmeVersionNumber: number
  programmeSlug: string | null
  optionId: string
  optionName: string
  durationDays: number
  price: number
  currency: string
  startsAt: string | null
  endsAt: string | null
  completedAt: string | null
  earlyCompletion: boolean
  earlyCompletionAt: string | null
  pausedAt: string | null
  extendedByDays: number
  finalReviewRequired: boolean
  finalReviewStatus: string | null
  progressPercent: number
  mandatoryTotal: number
  mandatoryCompleted: number
  activitiesCompleted: number
  totalActivities: number
  optionalTotal: number
  optionalCompleted: number
  sections: FoundationalSectionProgress[]
  nextActivity: {
    enrolmentActivityId: string
    activityId: string
    title: string | null
    status: FoundationalActivityStatus
    activityType: string | null
  } | null
  daysRemaining: number | null
  isEditable: boolean
  readOnly: boolean
  allowParticipantPause: boolean
  recommendationsReady: boolean
  recommendationsCount: number
  canReEnrol: boolean
}

export interface FoundationalActivityRow {
  activityId: string
  enrolmentActivityId: string
  activityKey: string
  title: string
  description: string | null
  activityType: string
  deliveryLocation: 'CHS' | 'EXTERNAL' | 'HYBRID'
  isMandatory: boolean
  dueOffsetDays: number | null
  estimatedMinutes: number | null
  sortOrder: number
  status: FoundationalActivityStatus
  dueAt: string | null
  startedAt: string | null
  submittedAt: string | null
  completedAt: string | null
  score: number | null
  maxScore: number | null
  attemptCount: number
  exemptReason: string | null
}

export interface FoundationalActivitiesResponse {
  enrolmentId: string
  enrolmentStatus: string
  programmeName: string
  isEditable: boolean
  progressPercent: number
  sections: Array<{
    id: string
    sectionKey: string
    title: string
    description: string | null
    sortOrder: number
    isMandatory: boolean
    progressStatus: string
    progressPercent: number
    mandatoryTotal: number
    mandatoryCompleted: number
    activities: FoundationalActivityRow[]
  }>
}

export interface FoundationalQuestion {
  id: string
  questionKey: string
  label: string
  helpText: string | null
  placeholder: string | null
  questionType: FoundationalQuestionType
  isRequired: boolean
  visible: boolean
  requiredEffective: boolean
  validation: Record<string, unknown> | null
  scoring?: Record<string, unknown> | null
  sortOrder: number
  options: Array<{ id: string; label: string; value: string; sortOrder: number }>
}

export interface FoundationalSubmissionSummary {
  id: string
  attemptNumber: number
  status: string
  answers: Record<string, unknown> | null
  evidenceUrls: string[]
  attachmentsMeta: unknown
  textResponse: string | null
  externalReference: string | null
  submittedAt: string
  reviewedAt: string | null
  reviewerNotes: string | null
  score: number | null
}

export interface FoundationalActivityDetail {
  enrolment: {
    id: string
    status: string
    programmeName: string
    endsAt: string | null
    pausedAt: string | null
    finalReviewStatus: string | null
  }
  activity: {
    id: string
    activityKey: string
    title: string
    description: string | null
    instructions: string | null
    activityType: string
    deliveryLocation: 'CHS' | 'EXTERNAL' | 'HYBRID'
    isMandatory: boolean
    dueOffsetDays: number | null
    estimatedMinutes: number | null
    allowLateSubmission: boolean
    points: number
    completionMethod: string
    verificationMethod: string
    requiresReview: boolean
    config: Record<string, unknown> | null
    assessmentConfig: Record<string, unknown> | null
    section: {
      id: string
      sectionKey: string
      title: string
      description: string | null
      sortOrder: number
      isMandatory: boolean
    }
  }
  progress: {
    status: FoundationalActivityStatus
    dueAt: string | null
    startedAt: string | null
    submittedAt: string | null
    completedAt: string | null
    verifiedAt: string | null
    attemptCount: number
    score: number | null
    maxScore: number | null
    exemptReason: string | null
    draftSavedAt: string | null
  }
  questions: FoundationalQuestion[]
  draftAnswers: Record<string, unknown>
  latestSubmission: FoundationalSubmissionSummary | null
  allowedActions: {
    canStart: boolean
    canSaveDraft: boolean
    canSubmit: boolean
    canLaunchExternal: boolean
    canUploadEvidence: boolean
  }
  isLocked: boolean
}

export interface FoundationalRecommendation {
  id: string
  outcomeType: string
  isPrimary: boolean
  priority: number
  message: string | null
  status: string
  requiresApproval: boolean
  targetAccessPlan: {
    id: string
    name: string
    description: string
    price: number
    currency: string
    durationDays: number
    archived: boolean
  } | null
  targetMembershipPlan: {
    id: string
    name: string
    description: string
    price: number
    billingCycle: string
    tier: string | null
    durationDays: number | null
    archived: boolean
  } | null
}

export interface FoundationalResults {
  enrolment: {
    id: string
    status: string
    programmeName: string
    optionName: string
    progressPercent: number
    startsAt: string | null
    endsAt: string | null
    completedAt: string | null
    earlyCompletion: boolean
    earlyCompletionAt: string | null
    finalReviewStatus: string | null
  }
  assessmentResults: Array<{
    id: string
    activityId: string
    activityTitle: string | null
    activityType: string | null
    totalScore: number | null
    maxScore: number | null
    percent: number | null
    categories: Record<string, { score: number; max: number; percent: number; band: string | null }> | null
    resultCategory: string | null
    computedAt: string
  }>
}
