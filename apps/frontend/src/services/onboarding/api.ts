import { apiClient } from '../api'
import type { OnboardingState, RouteSelectionPayload, UpdateSetupPayload } from './types'

type ApiEnvelope<T> = { success: boolean; data: T; message?: string }

export const onboardingApi = {
  getState: async (): Promise<ApiEnvelope<OnboardingState>> => {
    const res = await apiClient.get('/onboarding/state')
    return res.data
  },
  selectRoute: async (payload: RouteSelectionPayload): Promise<ApiEnvelope<OnboardingState>> => {
    const res = await apiClient.put('/onboarding/route-selection', payload)
    return res.data
  },
  updateSetup: async (payload: UpdateSetupPayload): Promise<ApiEnvelope<OnboardingState>> => {
    const res = await apiClient.put('/onboarding/setup', payload)
    return res.data
  },
}
