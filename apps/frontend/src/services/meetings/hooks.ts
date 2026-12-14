import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  meetingsApi,
  type CreateMeetingInput,
  type FindMeetingsParams,
  type ProposeRescheduleInput,
  type RespondRescheduleInput,
  type UpdateMeetingInput,
} from './index';

const tokenEnabled = () =>
  typeof window !== 'undefined' && Boolean(localStorage.getItem('auth_token'));

export const useMeetings = (params?: FindMeetingsParams, enabled = true) => {
  return useQuery({
    queryKey: ['meetings', 'list', params],
    queryFn: () => meetingsApi.list(params),
    enabled: enabled && tokenEnabled(),
    staleTime: 1000 * 15,
  });
};

export const useMeetingSummary = (enabled = true) => {
  return useQuery({
    queryKey: ['meetings', 'summary'],
    queryFn: () => meetingsApi.summary(),
    enabled: enabled && tokenEnabled(),
    staleTime: 1000 * 15,
  });
};

export const useMeeting = (id: string | null | undefined, enabled = true) => {
  return useQuery({
    queryKey: ['meetings', 'detail', id],
    queryFn: () => meetingsApi.get(id as string),
    enabled: Boolean(id) && enabled && tokenEnabled(),
    staleTime: 1000 * 10,
  });
};

export const useMeetingAvailability = (
  params: {
    from: string;
    to: string;
    counterpartyType?: 'ACCOUNT_MANAGER' | 'CONSULTANT' | 'BUSINESS';
    counterpartyUserId?: string;
    businessId?: string;
  },
  enabled = true,
) => {
  return useQuery({
    queryKey: ['meetings', 'availability', params],
    queryFn: () => meetingsApi.availability(params),
    enabled:
      enabled &&
      tokenEnabled() &&
      Boolean(params.from) &&
      Boolean(params.to) &&
      Boolean(params.counterpartyType),
    staleTime: 1000 * 10,
  });
};

function useInvalidateMeetings() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ['meetings'] });
  };
}

export const useCreateMeeting = () => {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: (input: CreateMeetingInput) => meetingsApi.create(input),
    onSuccess: () => invalidate(),
  });
};

export const useUpdateMeeting = () => {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateMeetingInput }) =>
      meetingsApi.update(id, input),
    onSuccess: () => invalidate(),
  });
};

export const useAcceptMeeting = () => {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: (id: string) => meetingsApi.accept(id),
    onSuccess: () => invalidate(),
  });
};

export const useRejectMeeting = () => {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      meetingsApi.reject(id, reason),
    onSuccess: () => invalidate(),
  });
};

export const useRescheduleMeeting = () => {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ProposeRescheduleInput }) =>
      meetingsApi.reschedule(id, input),
    onSuccess: () => invalidate(),
  });
};

export const useRespondReschedule = () => {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: ({
      id,
      proposalId,
      input,
    }: {
      id: string;
      proposalId: string;
      input: RespondRescheduleInput;
    }) => meetingsApi.respondReschedule(id, proposalId, input),
    onSuccess: () => invalidate(),
  });
};

export const useCancelMeeting = () => {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      meetingsApi.cancel(id, reason),
    onSuccess: () => invalidate(),
  });
};

export const useCompleteMeeting = () => {
  const invalidate = useInvalidateMeetings();
  return useMutation({
    mutationFn: (id: string) => meetingsApi.complete(id),
    onSuccess: () => invalidate(),
  });
};
