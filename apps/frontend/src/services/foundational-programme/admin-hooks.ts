import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { foundationalAdminApi } from './admin-api'

export const foundationalAdminKeys = {
  all: ['foundational-admin'] as const,
  programmes: ['foundational-admin', 'programmes'] as const,
  programme: (id: string) => ['foundational-admin', 'programme', id] as const,
  version: (id: string) => ['foundational-admin', 'version', id] as const,
  analytics: (id: string) => ['foundational-admin', 'analytics', id] as const,
  enrolments: (params?: Record<string, unknown>) =>
    ['foundational-admin', 'enrolments', params ?? {}] as const,
  enrolment: (id: string) => ['foundational-admin', 'enrolment', id] as const,
  submissions: (params?: Record<string, unknown>) =>
    ['foundational-admin', 'submissions', params ?? {}] as const,
}

export function useAdminProgrammes() {
  return useQuery({
    queryKey: foundationalAdminKeys.programmes,
    queryFn: () => foundationalAdminApi.listProgrammes(),
    staleTime: 1000 * 30,
  })
}

export function useAdminProgramme(id?: string) {
  return useQuery({
    queryKey: foundationalAdminKeys.programme(id ?? ''),
    queryFn: () => foundationalAdminApi.getProgramme(id!),
    enabled: !!id,
    staleTime: 1000 * 15,
  })
}

export function useAdminVersion(id?: string) {
  return useQuery({
    queryKey: foundationalAdminKeys.version(id ?? ''),
    queryFn: () => foundationalAdminApi.getVersion(id!),
    enabled: !!id,
    staleTime: 1000 * 15,
  })
}

export function useAdminProgrammeAnalytics(id?: string) {
  return useQuery({
    queryKey: foundationalAdminKeys.analytics(id ?? ''),
    queryFn: () => foundationalAdminApi.getAnalytics(id!),
    enabled: !!id,
  })
}

export function useAdminEnrolments(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: foundationalAdminKeys.enrolments(params),
    queryFn: () => foundationalAdminApi.listEnrolments(params),
    staleTime: 1000 * 15,
  })
}

export function useAdminEnrolment(id?: string) {
  return useQuery({
    queryKey: foundationalAdminKeys.enrolment(id ?? ''),
    queryFn: () => foundationalAdminApi.getEnrolment(id!),
    enabled: !!id,
  })
}

export function useAdminSubmissions(params?: Record<string, unknown>) {
  return useQuery({
    queryKey: foundationalAdminKeys.submissions(params),
    queryFn: () => foundationalAdminApi.listSubmissions(params),
    staleTime: 1000 * 15,
  })
}

function useInvalidateFoundationalAdmin() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: foundationalAdminKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['foundational'] }),
    ])
}

export function useFoundationalAdminMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const invalidate = useInvalidateFoundationalAdmin()
  return useMutation({ mutationFn, onSuccess: () => invalidate() })
}
