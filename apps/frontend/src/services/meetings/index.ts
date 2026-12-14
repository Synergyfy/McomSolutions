import { apiClient } from '../api';

export type MeetingType =
  | 'BUSINESS_ACCOUNT_MANAGER'
  | 'BUSINESS_CONSULTANT'
  | 'ACCOUNT_MANAGER_CONSULTANT';

export type MeetingStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'RESCHEDULE_PENDING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED';

export type MeetingParticipantRole =
  | 'BUSINESS_OWNER'
  | 'ACCOUNT_MANAGER'
  | 'CONSULTANT';

export type MeetingCounterpartyType =
  | 'ACCOUNT_MANAGER'
  | 'CONSULTANT'
  | 'BUSINESS';

export interface MeetingParticipant {
  userId: string;
  role: MeetingParticipantRole;
  name: string;
  email: string;
}

export interface MeetingRescheduleProposal {
  id: string;
  proposedByUserId: string;
  proposedBy: { userId: string; name: string; role: MeetingParticipantRole } | null;
  proposedStartAt: string;
  proposedEndAt: string;
  proposedMeetingUrl: string | null;
  reason: string | null;
  reserveSlot: boolean;
  previousStatus?: MeetingStatus;
  status?: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'SUPERSEDED';
  respondedByUserId?: string | null;
  responseReason?: string | null;
  respondedAt?: string | null;
  createdAt: string;
}

export interface MeetingEvent {
  id: string;
  type: string;
  actorUserId: string;
  actor: { userId: string; name?: string; role?: MeetingParticipantRole } | null;
  reason: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface Meeting {
  id: string;
  type: MeetingType;
  status: MeetingStatus;
  title: string;
  description: string | null;
  meetingUrl: string | null;
  startAt: string;
  endAt: string;
  timezone: string;
  reserveSlot: boolean;
  business: { id: string; businessName: string } | null;
  createdByUserId: string;
  participants: MeetingParticipant[];
  pendingReschedule: MeetingRescheduleProposal | null;
  acceptedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  cancelledAt: string | null;
  cancelledByUserId: string | null;
  cancellationReason: string | null;
  completedAt: string | null;
  completedByUserId: string | null;
  rescheduleHistory?: MeetingRescheduleProposal[];
  events?: MeetingEvent[];
  busyHolds?: Array<{
    id: string;
    userId: string;
    startAt: string;
    endAt: string;
    source: string;
    rescheduleProposalId: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingsPaginationMeta {
  total: number;
  page: number;
  limit: number;
  lastPage: number;
}

export interface MeetingsListResponse {
  items: Meeting[];
  meta: MeetingsPaginationMeta;
}

export interface MeetingsSummary {
  actorUserId: string;
  counts: Record<MeetingStatus, number>;
  needsResponse: number;
  upcoming: number;
}

export interface MeetingBusyRange {
  startAt: string;
  endAt: string;
}

export interface MeetingAvailabilityResponse {
  from: string;
  to: string;
  busy: MeetingBusyRange[];
}

export interface FindMeetingsParams {
  page?: number;
  limit?: number;
  status?: MeetingStatus;
  type?: MeetingType;
  from?: string;
  to?: string;
  upcoming?: boolean;
  search?: string;
}

export interface AdminMeetingsQuery extends FindMeetingsParams {
  userId?: string;
  businessId?: string;
}

export interface CreateMeetingInput {
  counterpartyType: MeetingCounterpartyType;
  counterpartyUserId?: string;
  businessId?: string;
  title: string;
  description?: string;
  meetingUrl?: string;
  startAt: string;
  endAt: string;
  reserveSlot?: boolean;
  timezone?: string;
}

export interface UpdateMeetingInput {
  title?: string;
  description?: string;
  meetingUrl?: string;
}

export interface ProposeRescheduleInput {
  startAt: string;
  endAt: string;
  meetingUrl?: string;
  reason?: string;
  reserveSlot?: boolean;
}

export interface RespondRescheduleInput {
  decision: 'ACCEPT' | 'REJECT';
  reason?: string;
}

export interface MeetingErrorInfo {
  message: string;
  code?: string;
  status?: number;
}

export function getMeetingErrorInfo(error: unknown): MeetingErrorInfo {
  const err = error as {
    response?: { status?: number; data?: Record<string, unknown> };
    message?: string;
  };
  const data = err?.response?.data;
  const rawMessage = data?.message;
  let message = 'The meeting request failed.';
  if (Array.isArray(rawMessage)) {
    message = rawMessage.map(String).join(', ');
  } else if (typeof rawMessage === 'string' && rawMessage.trim()) {
    message = rawMessage;
  } else if (Array.isArray(data?.errors)) {
    message = (data?.errors as unknown[]).map(String).join(', ');
  } else if (typeof err?.message === 'string' && err.message.trim()) {
    message = err.message;
  }
  if (data?.code === 'MEETING_SLOT_UNAVAILABLE') {
    message =
      'That time is already reserved for one of the participants. Choose another slot or turn off reservation.';
  }
  return {
    message,
    code: typeof data?.code === 'string' ? data.code : undefined,
    status: err?.response?.status,
  };
}

export const meetingsApi = {
  list: async (params?: FindMeetingsParams): Promise<MeetingsListResponse> => {
    const res = await apiClient.get('/meetings', { params });
    return res.data;
  },
  summary: async (): Promise<MeetingsSummary> => {
    const res = await apiClient.get('/meetings/summary');
    return res.data;
  },
  availability: async (params: {
    from: string;
    to: string;
    counterpartyType?: MeetingCounterpartyType;
    counterpartyUserId?: string;
    businessId?: string;
  }): Promise<MeetingAvailabilityResponse> => {
    const res = await apiClient.get('/meetings/availability', { params });
    return res.data;
  },
  create: async (input: CreateMeetingInput): Promise<Meeting> => {
    const res = await apiClient.post('/meetings', input);
    return res.data;
  },
  get: async (id: string): Promise<Meeting> => {
    const res = await apiClient.get(`/meetings/${id}`);
    return res.data;
  },
  update: async (id: string, input: UpdateMeetingInput): Promise<Meeting> => {
    const res = await apiClient.patch(`/meetings/${id}`, input);
    return res.data;
  },
  accept: async (id: string): Promise<Meeting> => {
    const res = await apiClient.post(`/meetings/${id}/accept`);
    return res.data;
  },
  reject: async (id: string, reason: string): Promise<Meeting> => {
    const res = await apiClient.post(`/meetings/${id}/reject`, { reason });
    return res.data;
  },
  reschedule: async (id: string, input: ProposeRescheduleInput): Promise<Meeting> => {
    const res = await apiClient.post(`/meetings/${id}/reschedule`, input);
    return res.data;
  },
  respondReschedule: async (
    id: string,
    proposalId: string,
    input: RespondRescheduleInput,
  ): Promise<Meeting> => {
    const res = await apiClient.post(`/meetings/${id}/reschedule/${proposalId}/respond`, input);
    return res.data;
  },
  cancel: async (id: string, reason?: string): Promise<Meeting> => {
    const res = await apiClient.post(`/meetings/${id}/cancel`, { reason });
    return res.data;
  },
  complete: async (id: string): Promise<Meeting> => {
    const res = await apiClient.post(`/meetings/${id}/complete`);
    return res.data;
  },
};
