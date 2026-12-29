import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { foundationalApi, type SubmitPayload } from './api'

export const foundationalKeys = {
  all: ['foundational'] as const,
  overview: ['foundational', 'overview'] as const,
  activities: ['foundational', 'activities'] as const,
  activity: (activityId: string) => ['foundational', 'activity', activityId] as const,
  results: ['foundational', 'results'] as const,
  recommendations: ['foundational', 'recommendations'] as const,
  catalog: ['foundational', 'catalog'] as const,
  publicProgramme: (id: string) => ['foundational', 'public', id] as const,
}

export function useFoundationalOverview(enabled = true) {
  return useQuery({
    queryKey: foundationalKeys.overview,
    queryFn: () => foundationalApi.getMyEnrolment(),
    enabled,
    staleTime: 1000 * 15,
  })
}

export function useFoundationalActivities(enabled = true) {
  return useQuery({
    queryKey: foundationalKeys.activities,
    queryFn: () => foundationalApi.listMyActivities(),
    enabled,
    staleTime: 1000 * 15,
  })
}

export function useFoundationalActivity(activityId?: string) {
  return useQuery({
    queryKey: foundationalKeys.activity(activityId ?? ''),
    queryFn: () => foundationalApi.getActivityDetail(activityId!),
    enabled: !!activityId,
    staleTime: 1000 * 5,
  })
}

export function useFoundationalResults(enabled = true) {
  return useQuery({
    queryKey: foundationalKeys.results,
    queryFn: () => foundationalApi.getResults(),
    enabled,
    staleTime: 1000 * 30,
  })
}

export function useFoundationalRecommendations(enabled = true) {
  return useQuery({
    queryKey: foundationalKeys.recommendations,
    queryFn: () => foundationalApi.getRecommendations(),
    enabled,
    staleTime: 1000 * 30,
  })
}

export function useFoundationalCatalog() {
  return useQuery({
    queryKey: foundationalKeys.catalog,
    queryFn: () => foundationalApi.getCatalog(),
    staleTime: 1000 * 60 * 5,
  })
}

export function useFoundationalPublicProgramme(idOrSlug?: string) {
  return useQuery({
    queryKey: foundationalKeys.publicProgramme(idOrSlug ?? ''),
    queryFn: () => foundationalApi.getPublicProgramme(idOrSlug!),
    enabled: !!idOrSlug,
    staleTime: 1000 * 60 * 5,
  })
}

function useInvalidateProgramme() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['foundational'] }),
      queryClient.invalidateQueries({ queryKey: ['onboarding'] }),
      queryClient.invalidateQueries({ queryKey: ['profile'] }),
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    ])
}

export function useStartActivity() {
  const invalidate = useInvalidateProgramme()
  return useMutation({
    mutationFn: (activityId: string) => foundationalApi.startActivity(activityId),
    onSuccess: () => invalidate(),
  })
}

export function useSaveDraft(activityId?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (answers: Record<string, unknown>) =>
      foundationalApi.saveDraft(activityId!, answers),
    onSuccess: () => {
      if (activityId) {
        queryClient.invalidateQueries({ queryKey: foundationalKeys.activity(activityId) })
      }
    },
  })
}

export function useSubmitActivity(activityId?: string) {
  const invalidate = useInvalidateProgramme()
  return useMutation({
    mutationFn: (payload: SubmitPayload) => foundationalApi.submitActivity(activityId!, payload),
    onSuccess: () => invalidate(),
  })
}

export function useSubmitEvidence(activityId?: string) {
  const invalidate = useInvalidateProgramme()
  return useMutation({
    mutationFn: (payload: SubmitPayload) => foundationalApi.submitEvidence(activityId!, payload),
    onSuccess: () => invalidate(),
  })
}

export function useLaunchExternal(activityId?: string) {
  const invalidate = useInvalidateProgramme()
  return useMutation({
    mutationFn: () => foundationalApi.launchExternal(activityId!),
    onSuccess: () => invalidate(),
  })
}

export function usePauseProgramme() {
  const invalidate = useInvalidateProgramme()
  return useMutation({
    mutationFn: (reason?: string) => foundationalApi.pauseProgramme(reason),
    onSuccess: () => invalidate(),
  })
}

export function useResumeProgramme() {
  const invalidate = useInvalidateProgramme()
  return useMutation({
    mutationFn: (reason?: string) => foundationalApi.resumeProgramme(reason),
    onSuccess: () => invalidate(),
  })
}

export function useWithdrawProgramme() {
  const invalidate = useInvalidateProgramme()
  return useMutation({
    mutationFn: (reason?: string) => foundationalApi.withdrawProgramme(reason),
    onSuccess: () => invalidate(),
  })
}

export function useEnrolFree() {
  const invalidate = useInvalidateProgramme()
  return useMutation({
    mutationFn: ({ programmeId }: { programmeId: string }) =>
      foundationalApi.enrolFree(programmeId),
    onSuccess: () => invalidate(),
  })
}
