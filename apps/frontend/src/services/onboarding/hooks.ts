import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { onboardingApi } from './api'
import type { RouteSelectionPayload, UpdateSetupPayload } from './types'

export const onboardingKeys = {
  state: ['onboarding', 'state'] as const,
}

export function useOnboardingState(enabled = true) {
  return useQuery({
    queryKey: onboardingKeys.state,
    queryFn: () => onboardingApi.getState(),
    enabled,
    staleTime: 1000 * 30,
    retry: 1,
  })
}

export function useSelectRoute() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: RouteSelectionPayload) => onboardingApi.selectRoute(payload),
    onSuccess: (res) => {
      queryClient.setQueryData(onboardingKeys.state, res)
      queryClient.invalidateQueries({ queryKey: ['profile'] })
    },
  })
}

export function useUpdateSetup() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpdateSetupPayload) => onboardingApi.updateSetup(payload),
    onSuccess: (res) => {
      queryClient.setQueryData(onboardingKeys.state, res)
      queryClient.invalidateQueries({ queryKey: ['profile'] })
      queryClient.invalidateQueries({ queryKey: ['business'] })
    },
  })
}
