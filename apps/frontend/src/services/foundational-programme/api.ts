import { apiClient } from '../api'
import type {
  FoundationalActivitiesResponse,
  FoundationalActivityDetail,
  FoundationalOverview,
  FoundationalRecommendation,
  FoundationalResults,
} from './types'

type ApiEnvelope<T> = { success: boolean; data: T; message?: string }

export interface SubmitPayload {
  answers?: Record<string, unknown>
  evidenceUrls?: string[]
  textResponse?: string
  externalReference?: string
  attachmentsMeta?: Array<Record<string, unknown>>
}

export const foundationalApi = {
  // Public catalog
  getCatalog: async () => {
    const res = await apiClient.get('/foundational-programme/catalog')
    return res.data as ApiEnvelope<
      Array<{
        id: string
        slug: string
        name: string
        shortDescription: string | null
        description: string
        imageUrl: string | null
        objectives: string[] | null
        deliveryMode: string
        requiresPayment?: boolean
        options: Array<{
          id: string
          name: string
          durationDays: number
          price: number
          currency: string
        }>
      }>
    >
  },
  getPublicProgramme: async (idOrSlug: string) => {
    const res = await apiClient.get(`/foundational-programme/catalog/${idOrSlug}`)
    return res.data as ApiEnvelope<any>
  },

  // Business programme
  getMyEnrolment: async () => {
    const res = await apiClient.get('/foundational-programme/me')
    return res.data as ApiEnvelope<FoundationalOverview | null>
  },
  listMyActivities: async () => {
    const res = await apiClient.get('/foundational-programme/me/activities')
    return res.data as ApiEnvelope<FoundationalActivitiesResponse | null>
  },
  getActivityDetail: async (activityId: string) => {
    const res = await apiClient.get(`/foundational-programme/me/activities/${activityId}`)
    return res.data as ApiEnvelope<FoundationalActivityDetail>
  },
  startActivity: async (activityId: string) => {
    const res = await apiClient.post(`/foundational-programme/me/activities/${activityId}/start`, {})
    return res.data
  },
  saveDraft: async (activityId: string, answers: Record<string, unknown>) => {
    const res = await apiClient.put(`/foundational-programme/me/activities/${activityId}/draft`, {
      answers,
    })
    return res.data
  },
  submitActivity: async (activityId: string, payload: SubmitPayload) => {
    const res = await apiClient.post(`/foundational-programme/me/activities/${activityId}/submit`, payload)
    return res.data
  },
  launchExternal: async (activityId: string) => {
    const res = await apiClient.post(
      `/foundational-programme/me/activities/${activityId}/external-launch`,
      {},
    )
    return res.data as ApiEnvelope<{ url: string; launchRef: string; activityStatus: string }>
  },
  submitEvidence: async (activityId: string, payload: SubmitPayload) => {
    const res = await apiClient.post(`/foundational-programme/me/activities/${activityId}/evidence`, payload)
    return res.data
  },
  getResults: async () => {
    const res = await apiClient.get('/foundational-programme/me/results')
    return res.data as ApiEnvelope<FoundationalResults | null>
  },
  getRecommendations: async () => {
    const res = await apiClient.get('/foundational-programme/me/recommendations')
    return res.data as ApiEnvelope<{
      enrolmentId: string | null
      enrolmentStatus?: string
      recommendations: FoundationalRecommendation[]
      canReEnrol: boolean
    }>
  },
  pauseProgramme: async (reason?: string) => {
    const res = await apiClient.post('/foundational-programme/me/pause', { reason })
    return res.data
  },
  resumeProgramme: async (reason?: string) => {
    const res = await apiClient.post('/foundational-programme/me/resume', { reason })
    return res.data
  },

  // Payments
  stripeInitiate: async (programmeId: string, optionId: string) => {
    const res = await apiClient.post('/payment/foundational/stripe/initiate', {
      programmeId,
      optionId,
    })
    return res.data
  },
  stripeConfirm: async (paymentIntentId: string) => {
    const res = await apiClient.post('/payment/foundational/stripe/confirm', { paymentIntentId })
    return res.data
  },
  paypalInitiate: async (programmeId: string, optionId: string, returnUrl?: string, cancelUrl?: string) => {
    const res = await apiClient.post('/payment/foundational/paypal/initiate', {
      programmeId,
      optionId,
      returnUrl,
      cancelUrl,
    })
    return res.data
  },
  paypalCapture: async (orderId: string) => {
    const res = await apiClient.post('/payment/foundational/paypal/capture', { orderId })
    return res.data
  },
  walletPay: async (programmeId: string, optionId: string, idempotencyKey: string) => {
    const res = await apiClient.post(
      '/payment/foundational/wallet',
      { programmeId, optionId },
      { headers: { 'x-idempotency-key': idempotencyKey } },
    )
    return res.data
  },
  enrolFree: async (programmeId: string, optionId: string) => {
    const res = await apiClient.post('/payment/foundational/enrol', {
      programmeId,
      optionId,
    })
    return res.data
  },
}
