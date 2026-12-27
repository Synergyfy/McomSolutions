import { apiClient } from '../api'

type Envelope<T> = { success: boolean; data: T; message?: string }
export interface AdminFoundationalProgramme {
  id: string
  slug: string
  name: string
  shortDescription: string | null
  description: string
  imageUrl: string | null
  objectives: string[] | null
  status: 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'ARCHIVED'
  deliveryMode: 'CHS' | 'EXTERNAL' | 'HYBRID'
  availableFrom: string | null
  availableUntil: string | null
  currentVersion?: { id: string; versionNumber: number; status: string; publishedAt: string | null } | null
  options?: Array<{
    id: string
    name: string
    durationDays: number
    price: number
    currency: string
    isActive: boolean
    sortOrder: number
    _count?: { enrolments?: number; activities?: number }
  }>
  versions?: Array<{
    id: string
    versionNumber: number
    status: string
    publishedAt: string | null
    _count?: { sections?: number; activities?: number; enrolments?: number }
  }>
  _count?: { versions?: number; enrolments?: number }
}

export const foundationalAdminApi = {
  // Programmes
  listProgrammes: async () => {
    const res = await apiClient.get('/admin/foundational-programmes')
    return res.data as Envelope<AdminFoundationalProgramme[]>
  },
  createProgramme: async (data: Record<string, unknown>) => {
    const res = await apiClient.post('/admin/foundational-programmes', data)
    return res.data as Envelope<AdminFoundationalProgramme>
  },
  getProgramme: async (id: string) => {
    const res = await apiClient.get(`/admin/foundational-programmes/${id}`)
    return res.data as Envelope<AdminFoundationalProgramme>
  },
  updateProgramme: async (id: string, data: Record<string, unknown>) => {
    const res = await apiClient.patch(`/admin/foundational-programmes/${id}`, data)
    return res.data as Envelope<AdminFoundationalProgramme>
  },
  deleteProgramme: async (id: string) => {
    const res = await apiClient.delete(`/admin/foundational-programmes/${id}`)
    return res.data
  },
  getAnalytics: async (id: string) => {
    const res = await apiClient.get(`/admin/foundational-programmes/${id}/analytics`)
    return res.data as Envelope<any>
  },
  // Versions
  listVersions: async (programmeId: string) => {
    const res = await apiClient.get(`/admin/foundational-programmes/${programmeId}/versions`)
    return res.data as Envelope<any[]>
  },
  createVersion: async (programmeId: string) => {
    const res = await apiClient.post(`/admin/foundational-programmes/${programmeId}/versions`, {})
    return res.data as Envelope<any>
  },
  getVersion: async (versionId: string) => {
    const res = await apiClient.get(`/admin/foundational-programme-versions/${versionId}`)
    return res.data as Envelope<any>
  },
  updateVersion: async (versionId: string, settings: Record<string, unknown>) => {
    const res = await apiClient.patch(`/admin/foundational-programme-versions/${versionId}`, {
      settings,
    })
    return res.data as Envelope<any>
  },
  previewVersion: async (versionId: string) => {
    const res = await apiClient.get(`/admin/foundational-programme-versions/${versionId}/preview`)
    return res.data as Envelope<{ valid: boolean; errors: string[]; version: any }>
  },
  publishVersion: async (versionId: string) => {
    const res = await apiClient.post(`/admin/foundational-programme-versions/${versionId}/publish`, {})
    return res.data as Envelope<any>
  },
  // Options
  createOption: async (programmeId: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-programmes/${programmeId}/options`, data)
    return res.data
  },
  updateOption: async (optionId: string, data: Record<string, unknown>) => {
    const res = await apiClient.patch(`/admin/foundational-programme-options/${optionId}`, data)
    return res.data
  },
  deleteOption: async (optionId: string) => {
    const res = await apiClient.delete(`/admin/foundational-programme-options/${optionId}`)
    return res.data
  },
  // Content
  createSection: async (versionId: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-programme-versions/${versionId}/sections`, data)
    return res.data
  },
  updateSection: async (sectionId: string, data: Record<string, unknown>) => {
    const res = await apiClient.patch(`/admin/foundational-sections/${sectionId}`, data)
    return res.data
  },
  deleteSection: async (sectionId: string) => {
    const res = await apiClient.delete(`/admin/foundational-sections/${sectionId}`)
    return res.data
  },
  createActivity: async (versionId: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-programme-versions/${versionId}/activities`, data)
    return res.data
  },
  updateActivity: async (activityId: string, data: Record<string, unknown>) => {
    const res = await apiClient.patch(`/admin/foundational-activities/${activityId}`, data)
    return res.data
  },
  deleteActivity: async (activityId: string) => {
    const res = await apiClient.delete(`/admin/foundational-activities/${activityId}`)
    return res.data
  },
  createQuestion: async (activityId: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-activities/${activityId}/questions`, data)
    return res.data
  },
  updateQuestion: async (questionId: string, data: Record<string, unknown>) => {
    const res = await apiClient.patch(`/admin/foundational-questions/${questionId}`, data)
    return res.data
  },
  deleteQuestion: async (questionId: string) => {
    const res = await apiClient.delete(`/admin/foundational-questions/${questionId}`)
    return res.data
  },
  createRule: async (versionId: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(
      `/admin/foundational-programme-versions/${versionId}/progression-rules`,
      data,
    )
    return res.data
  },
  updateRule: async (ruleId: string, data: Record<string, unknown>) => {
    const res = await apiClient.patch(`/admin/foundational-progression-rules/${ruleId}`, data)
    return res.data
  },
  deleteRule: async (ruleId: string) => {
    const res = await apiClient.delete(`/admin/foundational-progression-rules/${ruleId}`)
    return res.data
  },
  // Participation
  listEnrolments: async (params?: Record<string, unknown>) => {
    const res = await apiClient.get('/admin/foundational-enrolments', { params })
    return res.data
  },
  getEnrolment: async (id: string) => {
    const res = await apiClient.get(`/admin/foundational-enrolments/${id}`)
    return res.data as Envelope<any>
  },
  grantEnrolment: async (data: Record<string, unknown>) => {
    const res = await apiClient.post('/admin/foundational-enrolments', data)
    return res.data
  },
  enrolmentAction: async (id: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-enrolments/${id}/actions`, data)
    return res.data
  },
  exemptActivity: async (id: string, data: { activityId: string; reason: string }) => {
    const res = await apiClient.post(`/admin/foundational-enrolments/${id}/exempt`, data)
    return res.data
  },
  verifyActivity: async (
    enrolmentId: string,
    activityId: string,
    data: { notes?: string } = {},
  ) => {
    const res = await apiClient.post(
      `/admin/foundational-enrolments/${enrolmentId}/activities/${activityId}/verify`,
      data,
    )
    return res.data
  },
  submitStaffEvidence: async (
    enrolmentId: string,
    activityId: string,
    data: Record<string, unknown>,
  ) => {
    const res = await apiClient.post(
      `/admin/foundational-enrolments/${enrolmentId}/activities/${activityId}/evidence`,
      data,
    )
    return res.data
  },
  assignStaff: async (id: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-enrolments/${id}/staff`, data)
    return res.data
  },
  removeStaff: async (id: string, staffUserId: string) => {
    const res = await apiClient.delete(`/admin/foundational-enrolments/${id}/staff/${staffUserId}`)
    return res.data
  },
  finalReview: async (id: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-enrolments/${id}/final-review`, data)
    return res.data
  },
  notifyEnrolment: async (id: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-enrolments/${id}/notify`, data)
    return res.data
  },
  decideRecommendation: async (id: string, resultId: string, data: { decision: 'APPROVED' | 'DISMISSED' }) => {
    const res = await apiClient.post(
      `/admin/foundational-enrolments/${id}/progression/${resultId}/decision`,
      data,
    )
    return res.data
  },
  listSubmissions: async (params?: Record<string, unknown>) => {
    const res = await apiClient.get('/admin/foundational-submissions', { params })
    return res.data
  },
  reviewSubmission: async (submissionId: string, data: Record<string, unknown>) => {
    const res = await apiClient.post(`/admin/foundational-submissions/${submissionId}/review`, data)
    return res.data
  },
}
