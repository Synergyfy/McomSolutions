import { apiClient } from '../api'

export type BusinessNominationStatus =
  | 'AWAITING_OWNER_VERIFICATION'
  | 'VERIFIED_CLAIMED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CANCELLED'

export interface PublicBusinessNomination {
  id: string
  claimToken: string
  status: BusinessNominationStatus
  businessName: string
  googlePlaceId?: string | null
  address?: string | null
  postcode?: string | null
  phone?: string | null
  website?: string | null
  category?: string | null
  contactEmailMasked?: string | null
  nominatedByName: string
  nominatedByRole: string
  expiresAt: string
  verifiedAt?: string | null
  createdAt: string
}

export interface BusinessNominationRecord {
  id: string
  claimToken: string
  claimUrl: string
  status: BusinessNominationStatus
  businessName: string
  googlePlaceId?: string | null
  address?: string | null
  postcode?: string | null
  phone?: string | null
  website?: string | null
  category?: string | null
  contactName?: string | null
  contactEmail?: string | null
  contactEmailPermitted: boolean
  notes?: string | null
  nominatedByUserId: string
  nominatedByRole: string
  nominatedByName: string
  nominatedByEmail?: string | null
  sourceChannel: string
  invitationSentAt?: string | null
  invitationSentCount: number
  invitationSent?: boolean
  expiresAt: string
  claimedByUserId?: string | null
  claimedBusinessId?: string | null
  claimedBusiness?: { id: string; businessName: string; membershipStatus?: string } | null
  verificationMethod?: string | null
  verifiedAt?: string | null
  rejectedReason?: string | null
  createdAt: string
}

export interface NominationSearchPlace {
  googlePlaceId: string | null
  name: string
  formattedAddress: string
  postcode: string
  phone: string
  website: string
  category: string
  alreadyClaimed: boolean
  alreadyNominated: boolean
}

export interface CreateNominationPayload {
  businessName: string
  googlePlaceId?: string
  address?: string
  postcode?: string
  phone?: string
  website?: string
  category?: string
  contactName?: string
  contactEmail?: string
  contactEmailPermitted?: boolean
  notes?: string
}

export const businessNominationApi = {
  async getPublicNomination(claimToken: string): Promise<PublicBusinessNomination> {
    const res = await apiClient.get(`/business-nominations/public/${encodeURIComponent(claimToken)}`)
    return res.data?.data ?? res.data
  },

  async searchPlaces(query: string): Promise<{
    places: NominationSearchPlace[]
    googlePlacesUnavailable: boolean
  }> {
    const res = await apiClient.get('/business-nominations/search', {
      params: { query },
    })
    return res.data?.data ?? { places: [], googlePlacesUnavailable: false }
  },

  async createNomination(payload: CreateNominationPayload): Promise<BusinessNominationRecord> {
    const res = await apiClient.post('/business-nominations', payload)
    return res.data?.data ?? res.data
  },

  async listMine(params?: { status?: string; search?: string }): Promise<BusinessNominationRecord[]> {
    const res = await apiClient.get('/business-nominations/mine', { params })
    return res.data?.data ?? []
  },

  async listPendingForMe(): Promise<BusinessNominationRecord[]> {
    const res = await apiClient.get('/business-nominations/pending-for-me')
    return res.data?.data ?? []
  },

  async claimNomination(
    claimToken: string,
    payload: {
      googleClaimGrant?: string
      confirmOwnership?: boolean
      phone?: string
      website?: string
      postcode?: string
    },
  ): Promise<{
    nomination: BusinessNominationRecord
    alreadyClaimedByYou?: boolean
    nextPath: string
  }> {
    const res = await apiClient.post(
      `/business-nominations/${encodeURIComponent(claimToken)}/claim`,
      payload,
    )
    return res.data?.data ?? res.data
  },

  async startGoogleClaim(placeId: string, returnUrl: string): Promise<{ authUrl: string }> {
    const res = await apiClient.post('/claim/start', { placeId, returnUrl })
    return res.data?.data ?? res.data
  },

  async resendInvitation(id: string): Promise<BusinessNominationRecord> {
    const res = await apiClient.post(`/business-nominations/${encodeURIComponent(id)}/resend`)
    return res.data?.data ?? res.data
  },

  async cancelNomination(id: string): Promise<BusinessNominationRecord> {
    const res = await apiClient.post(`/business-nominations/${encodeURIComponent(id)}/cancel`)
    return res.data?.data ?? res.data
  },

  async listAdmin(params?: { status?: string; search?: string }): Promise<BusinessNominationRecord[]> {
    const res = await apiClient.get('/business-nominations/admin', { params })
    return res.data?.data ?? []
  },

  async rejectNomination(id: string, reason?: string): Promise<BusinessNominationRecord> {
    const res = await apiClient.post(`/business-nominations/admin/${encodeURIComponent(id)}/reject`, {
      reason,
    })
    return res.data?.data ?? res.data
  },
}
