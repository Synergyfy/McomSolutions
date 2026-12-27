import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from './index'
import { PUBLIC_CACHE_KEYS, clearPublicCache } from '../../lib/publicCache'
import type { AdminMeetingsQuery } from '../meetings'
import type {
  BusinessUser,
  CustomerUser,
  AgentUser,
  ConsultantUser,
  AccountManager,
  DeletedUser,
  MembershipPlan,
  Platform,
  Subscription,
  LaunchRule,
  BroadcastNotification,
  SupportTicket,
  SystemSettings,
  Borough,
  HighStreet,
  LocalMall,
  City,
  AssignedBusiness,
  CreateBusinessInput,
  CreateCustomerInput,
  CreateAgentInput,
  CreateConsultantInput,
  CreateAccountManagerInput,
  CreatePlanInput,
  UpdatePlanInput,
  CreateAccessPlanInput,
  UpdateAccessPlanInput,
  AccessPlan,
  CreateSubscriptionInput,
  CreateLaunchRuleInput,
  RecordPaymentInput,
  CreateNotificationInput,
  UpdateTicketInput,
  ExternalPlan,
  CreateExternalPlanInput,
  AccessPassCataloguePlan,
  CreateCampaignInput,
  CreateSectorInput,
  UpdateSectorInput,
  CreateCategoryInput,
  UpdateCategoryInput,
  CreateSubCategoryInput,
  UpdateSubCategoryInput,
  AdminCouponInput,
  AdminCouponQuery,
  AdminCouponRedemptionQuery,
  PartnerAccessCodeQuery,
  AdminAffiliateTask,
  AdminAffiliateTaskQuery,
  AdminAffiliateProject,
  AdminAffiliateProjectQuery,
  CloseAdminAffiliateProjectInput,
  AdminAffiliateReport,
  AdminAffiliateReputation,
  AdminAffiliateSettlementQuery,
  AdminFullUserProfile,
  AdminReferralReferrersResponse,
  AdminReferralConfig,
  PublishReferralConfigInput,
  AdminReferralDetail,
  ApiResponse,
} from './types'

// ─── Admin Auth ────────────────────────────────────────
export const useAdminLogin = () => {
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      adminApi.login({ email, password }),
  })
}

// ─── Dashboard ─────────────────────────────────────────
export const useAdminStats = () => {
  return useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: () => adminApi.getStats(),
    staleTime: 1000 * 60 * 2,
  })
}

// ─── Businesses ────────────────────────────────────────
export const useAdminBusinesses = (
  params?: { page?: number; limit?: number; search?: string },
  options?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: ['admin', 'businesses', params],
    queryFn: () => adminApi.getBusinesses(params),
    staleTime: 1000 * 60 * 2,
    enabled: options?.enabled ?? true,
  })
}

export const useCreateBusiness = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateBusinessInput) => adminApi.createBusiness(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'businesses'] }),
  })
}

export const useUpdateBusiness = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateBusinessInput> }) =>
      adminApi.updateBusiness(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'businesses'] }),
  })
}

export const useDeleteBusiness = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteBusiness(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'businesses'] }),
  })
}

// ─── Deleted accounts (restore) ───────────────────────
export const useAdminDeletedUsers = (
  params?: { page?: number; limit?: number; search?: string },
  options?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: ['admin', 'deletedUsers', params],
    queryFn: () => adminApi.getDeletedUsers(params),
    staleTime: 1000 * 30,
    enabled: options?.enabled ?? true,
  })
}

export const useRestoreUser = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => adminApi.restoreUser(userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'deletedUsers'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'businesses'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'customers'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'agents'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'consultants'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'accountManagers'] })
    },
  })
}

// ─── Full User Profile (drill-down) ───────────────────
export const useAdminUserFullProfile = (userId?: string) => {
  return useQuery({
    queryKey: ['admin', 'userProfile', userId],
    queryFn: async (): Promise<ApiResponse<AdminFullUserProfile>> =>
      adminApi.getUserFullProfile(userId as string),
    enabled: !!userId,
    staleTime: 1000 * 30,
  })
}

export const useAdminMeetings = (params?: AdminMeetingsQuery, enabled = true) => {
  return useQuery({
    queryKey: ['admin', 'meetings', params],
    queryFn: () => adminApi.getMeetings(params),
    enabled,
    staleTime: 1000 * 15,
  })
}

export const useAdminMeeting = (id?: string | null) => {
  return useQuery({
    queryKey: ['admin', 'meeting', id],
    queryFn: () => adminApi.getMeeting(id as string),
    enabled: !!id,
    staleTime: 1000 * 15,
  })
}

// ─── White-label access (business only) ────────────────
export const useBusinessWhitelabelAccess = (businessId: string | null) => {
  return useQuery({
    queryKey: ['admin', 'businesses', businessId, 'whitelabel'],
    queryFn: () => adminApi.getBusinessWhitelabelAccess(businessId as string),
    enabled: !!businessId,
    staleTime: 1000 * 30,
  })
}

export const useSetBusinessWhitelabelAccess = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ businessId, clientIds }: { businessId: string; clientIds: string[] }) =>
      adminApi.setBusinessWhitelabelAccess(businessId, clientIds),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'businesses', vars.businessId, 'whitelabel'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'businesses'] })
    },
  })
}

// ─── Customers ─────────────────────────────────────────
export const useAdminCustomers = (
  params?: { page?: number; limit?: number; search?: string },
  options?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: ['admin', 'customers', params],
    queryFn: () => adminApi.getCustomers(params),
    staleTime: 1000 * 60 * 2,
    enabled: options?.enabled ?? true,
  })
}

export const useCreateCustomer = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateCustomerInput) => adminApi.createCustomer(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'customers'] }),
  })
}

export const useUpdateCustomer = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateCustomerInput> }) =>
      adminApi.updateCustomer(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'customers'] }),
  })
}

export const useDeleteCustomer = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteCustomer(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'customers'] }),
  })
}

// ─── Agents ────────────────────────────────────────────
export const useAdminAgents = (
  params?: { page?: number; limit?: number; search?: string },
  options?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: ['admin', 'agents', params],
    queryFn: () => adminApi.getAgents(params),
    staleTime: 1000 * 60 * 5,
    enabled: options?.enabled ?? true,
  })
}

export const useCreateAgent = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateAgentInput) => adminApi.createAgent(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'agents'] }),
  })
}

export const useUpdateAgent = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateAgentInput> }) =>
      adminApi.updateAgent(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'agents'] }),
  })
}

export const useDeleteAgent = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteAgent(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'agents'] }),
  })
}

// ─── Consultants ───────────────────────────────────────
export const useAdminConsultants = (
  params?: { page?: number; limit?: number; search?: string },
  options?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: ['admin', 'consultants', params],
    queryFn: () => adminApi.getConsultants(params),
    staleTime: 1000 * 60 * 5,
    enabled: options?.enabled ?? true,
  })
}

export const useCreateConsultant = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateConsultantInput) => adminApi.createConsultant(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'consultants'] }),
  })
}

export const useUpdateConsultant = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateConsultantInput> }) =>
      adminApi.updateConsultant(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'consultants'] }),
  })
}

export const useDeleteConsultant = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteConsultant(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'consultants'] }),
  })
}

// ─── Account Managers ──────────────────────────────────
export const useAdminAccountManagers = (
  params?: { page?: number; limit?: number; search?: string },
  options?: { enabled?: boolean },
) => {
  return useQuery({
    queryKey: ['admin', 'accountManagers', params],
    queryFn: () => adminApi.getAccountManagers(params),
    staleTime: 1000 * 60 * 5,
    enabled: options?.enabled ?? true,
  })
}

export const useCreateAccountManager = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateAccountManagerInput) => adminApi.createAccountManager(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'accountManagers'] }),
  })
}

export const useUpdateAccountManager = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateAccountManagerInput> }) =>
      adminApi.updateAccountManager(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'accountManagers'] }),
  })
}

export const useDeleteAccountManager = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteAccountManager(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'accountManagers'] }),
  })
}

// ─── Membership Plans ──────────────────────────────────
export const useAdminPlans = () => {
  return useQuery({
    queryKey: ['admin', 'plans'],
    queryFn: () => adminApi.getPlans(),
    staleTime: 1000 * 60 * 10,
  })
}

export const useCreatePlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreatePlanInput) => adminApi.createPlan(data),
    onSuccess: () => {
      clearPublicCache(PUBLIC_CACHE_KEYS.pricingPlans)
      queryClient.invalidateQueries({ queryKey: ['admin', 'plans'] })
      queryClient.invalidateQueries({ queryKey: ['plans'] })
    },
  })
}

export const useUpdatePlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdatePlanInput }) =>
      adminApi.updatePlan(id, data),
    onSuccess: () => {
      clearPublicCache(PUBLIC_CACHE_KEYS.pricingPlans)
      queryClient.invalidateQueries({ queryKey: ['admin', 'plans'] })
      queryClient.invalidateQueries({ queryKey: ['plans'] })
    },
  })
}

export const useDeletePlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deletePlan(id),
    onSuccess: () => {
      clearPublicCache(PUBLIC_CACHE_KEYS.pricingPlans)
      queryClient.invalidateQueries({ queryKey: ['admin', 'plans'] })
      queryClient.invalidateQueries({ queryKey: ['plans'] })
    },
  })
}

// ─── Access Plans ──────────────────────────────────────
export const useAdminAccessPlans = () => {
  return useQuery({
    queryKey: ['admin', 'accessPlans'],
    queryFn: () => adminApi.getAccessPlans(),
    staleTime: 1000 * 60 * 10,
  })
}

export const useCreateAccessPlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateAccessPlanInput) => adminApi.createAccessPlan(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'accessPlans'] })
      queryClient.invalidateQueries({ queryKey: ['accessPlans'] })
    },
  })
}

export const useUpdateAccessPlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateAccessPlanInput }) =>
      adminApi.updateAccessPlan(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'accessPlans'] })
      queryClient.invalidateQueries({ queryKey: ['accessPlans'] })
    },
  })
}

export const useDeleteAccessPlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteAccessPlan(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'accessPlans'] })
      queryClient.invalidateQueries({ queryKey: ['accessPlans'] })
    },
  })
}

// ─── Packages — REMOVED ──────────────────────────────────
// MCOM holds no plans of its own (memberships-only model).

// ─── Subscriptions ─────────────────────────────────────
export const useAdminSubscriptions = (params?: { page?: number; limit?: number; search?: string }) => {
  return useQuery({
    queryKey: ['admin', 'subscriptions', params],
    queryFn: () => adminApi.getSubscriptions(params),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateSubscription = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateSubscriptionInput) => adminApi.createSubscription(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'subscriptions'] }),
  })
}

export const useUpdateSubscription = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateSubscriptionInput> }) =>
      adminApi.updateSubscription(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'subscriptions'] }),
  })
}

// ─── Platforms & Launch Rules ──────────────────────────
export const useAdminPlatforms = () => {
  return useQuery({
    queryKey: ['admin', 'platforms'],
    queryFn: () => adminApi.getPlatforms(),
    staleTime: 1000 * 60 * 10,
  })
}

export const useUpdatePlatform = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Platform> }) =>
      adminApi.updatePlatform(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'platforms'] }),
  })
}

export const useCreateLaunchRule = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateLaunchRuleInput) => adminApi.createLaunchRule(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'platforms'] }),
  })
}

export const useUpdateLaunchRule = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<LaunchRule> }) =>
      adminApi.updateLaunchRule(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'platforms'] }),
  })
}

export const useDeleteLaunchRule = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteLaunchRule(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'platforms'] }),
  })
}

// ─── Permissions ───────────────────────────────────────
export const useAdminPermissions = () => {
  return useQuery({
    queryKey: ['admin', 'permissions'],
    queryFn: () => adminApi.getPermissions(),
    staleTime: 1000 * 60 * 10,
  })
}

// ─── Finance ───────────────────────────────────────────
export const useAdminPayments = (params?: { page?: number; limit?: number; search?: string }) => {
  return useQuery({
    queryKey: ['admin', 'payments', params],
    queryFn: () => adminApi.getPayments(params),
    staleTime: 1000 * 60 * 5,
  })
}

export const useRecordPayment = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: RecordPaymentInput) => adminApi.recordPayment(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'payments'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] })
    },
  })
}

export const useUpdatePaymentStatus = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { status: string } }) =>
      adminApi.updatePaymentStatus(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'payments'] }),
  })
}

export const useAdminRevenue = (params?: { page?: number; limit?: number; search?: string }) => {
  return useQuery({
    queryKey: ['admin', 'revenue', params],
    queryFn: () => adminApi.getRevenue(params),
    staleTime: 1000 * 60 * 5,
  })
}

// ─── Communication ─────────────────────────────────────
export const useAdminNotifications = (params?: { page?: number; limit?: number; search?: string }) => {
  return useQuery({
    queryKey: ['admin', 'notifications', params],
    queryFn: () => adminApi.getNotifications(params),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateNotification = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateNotificationInput) => adminApi.createNotification(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  })
}

export const useUpdateNotification = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateNotificationInput & { sentCount: number }> }) =>
      adminApi.updateNotification(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  })
}

export const useDeleteNotification = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteNotification(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  })
}

export const useAdminTickets = (params?: { page?: number; limit?: number; search?: string }) => {
  return useQuery({
    queryKey: ['admin', 'tickets', params],
    queryFn: () => adminApi.getTickets(params),
    staleTime: 1000 * 60 * 2,
  })
}

export const useUpdateTicket = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateTicketInput }) =>
      adminApi.updateTicket(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'tickets'] }),
  })
}

// ─── System ────────────────────────────────────────────
export const useAdminAuditLogs = (params?: { page?: number; limit?: number; search?: string }) => {
  return useQuery({
    queryKey: ['admin', 'auditLogs', params],
    queryFn: () => adminApi.getAuditLogs(params),
    staleTime: 1000 * 60 * 5,
  })
}

export const useClearAuditLogs = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => adminApi.clearAuditLogs(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'auditLogs'] }),
  })
}

export const useAdminSettings = () => {
  return useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => adminApi.getSettings(),
    staleTime: 1000 * 60 * 10,
  })
}

export const useUpdateSettings = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<SystemSettings>) => adminApi.updateSettings(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] }),
  })
}

// ─── Localities ────────────────────────────────────────
export const useAdminBoroughs = () => {
  return useQuery({
    queryKey: ['admin', 'boroughs'],
    queryFn: () => adminApi.getBoroughs(),
    staleTime: 1000 * 60 * 10,
  })
}

export const useCreateBorough = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<Borough>) => adminApi.createBorough(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'boroughs'] }),
  })
}

export const useUpdateBorough = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Borough> }) =>
      adminApi.updateBorough(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'boroughs'] }),
  })
}

export const useDeleteBorough = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteBorough(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'boroughs'] }),
  })
}

export const useAdminHighStreets = () => {
  return useQuery({
    queryKey: ['admin', 'highStreets'],
    queryFn: () => adminApi.getHighStreets(),
    staleTime: 1000 * 60 * 10,
  })
}

export const useCreateHighStreet = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<HighStreet>) => adminApi.createHighStreet(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'highStreets'] }),
  })
}

export const useUpdateHighStreet = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<HighStreet> }) =>
      adminApi.updateHighStreet(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'highStreets'] }),
  })
}

export const useDeleteHighStreet = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteHighStreet(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'highStreets'] }),
  })
}

export const useAdminLocalMalls = () => {
  return useQuery({
    queryKey: ['admin', 'localMalls'],
    queryFn: () => adminApi.getLocalMalls(),
    staleTime: 1000 * 60 * 10,
  })
}

export const useCreateLocalMall = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<LocalMall>) => adminApi.createLocalMall(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'localMalls'] }),
  })
}

export const useUpdateLocalMall = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<LocalMall> }) =>
      adminApi.updateLocalMall(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'localMalls'] }),
  })
}

export const useDeleteLocalMall = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteLocalMall(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'localMalls'] }),
  })
}

// ─── Cities ────────────────────────────────────────────
export const useAdminCities = () => {
  return useQuery({
    queryKey: ['admin', 'cities'],
    queryFn: () => adminApi.getCities(),
    staleTime: 1000 * 60 * 10,
  })
}

export const useCreateCity = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: Partial<City>) => adminApi.createCity(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'cities'] }),
  })
}

export const useUpdateCity = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<City> }) =>
      adminApi.updateCity(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'cities'] }),
  })
}

export const useDeleteCity = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteCity(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'cities'] }),
  })
}

// ─── Assigned businesses per entity ────────────────────
type AssignedEntity =
  | { type: 'city' | 'borough' | 'highStreet' | 'localMall' | 'sector' | 'category' | 'subcategory'; id: string }

export const useAssignedBusinesses = (
  entity: AssignedEntity | null,
  params?: { page?: number; limit?: number; search?: string; role?: string },
) => {
  return useQuery({
    queryKey: ['admin', 'assignedBusinesses', entity?.type, entity?.id, params],
    queryFn: () => adminApi.getAssignedBusinesses(entity as AssignedEntity, params),
    enabled: Boolean(entity?.id),
    staleTime: 1000 * 30,
  })
}

export const useRunLocationAggregation = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => adminApi.runLocationAggregation(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'cities'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughs'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'highStreets'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'localMalls'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalogTree'] })
    },
  })
}

export const useBackfillBusinessLocations = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data?: { dryRun?: boolean; limit?: number }) =>
      adminApi.backfillBusinessLocations(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'cities'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughs'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'highStreets'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'localMalls'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalogTree'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'assignedBusinesses'] })
    },
  })
}

export const useImportUkReferenceData = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data?: { includeAdministrative?: boolean; includeMalls?: boolean; mallLimit?: number }) =>
      adminApi.importUkReferenceData(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'cities'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughs'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'highStreets'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'localMalls'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalogTree'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'assignedBusinesses'] })
    },
  })
}

// ─── External Service Plans (MCOM Mall, etc.) ──────────────────────────
export const useExternalPlans = (platform: string) => {
  return useQuery({
    queryKey: ['admin', 'externalPlans', platform],
    queryFn: () => adminApi.getExternalPlans(platform),
    staleTime: 1000 * 60 * 5,
    enabled: !!platform,
  })
}

export const useCreateExternalPlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateExternalPlanInput) => adminApi.createExternalPlan(data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'externalPlans', variables.platform] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'packages'] })
    },
  })
}

export const useUpdateExternalPlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, platform, data }: { id: string; platform: string; data: Partial<CreateExternalPlanInput> }) =>
      adminApi.updateExternalPlan(id, platform, data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'externalPlans', variables.platform] })
    },
  })
}

export const useDeleteExternalPlan = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, platform }: { id: string; platform: string }) =>
      adminApi.deleteExternalPlan(id, platform),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'externalPlans', variables.platform] })
    },
  })
}

export const useSupportedPlatforms = () => {
  return useQuery({
    queryKey: ['admin', 'supportedPlatforms'],
    queryFn: () => adminApi.getSupportedPlatforms(),
    staleTime: 1000 * 60 * 2,
  })
}

// ─── Access Pass Catalogues (Console-registered platforms) ─────────────
export const useAccessPassPlatforms = () => {
  return useQuery({
    queryKey: ['admin', 'accessPassPlatforms'],
    queryFn: () => adminApi.getAccessPassPlatforms(),
    staleTime: 1000 * 60 * 2,
  })
}

export const useAccessPassCatalogue = (platform: string) => {
  return useQuery({
    queryKey: ['admin', 'accessPassCatalogue', platform],
    queryFn: () => adminApi.getAccessPassPlans(platform),
    staleTime: 1000 * 60 * 2,
    enabled: !!platform,
    retry: false,
  })
}

export const useExternalPlanSchema = (platform: string) => {
  return useQuery({
    queryKey: ['admin', 'externalPlanSchema', platform],
    queryFn: () => adminApi.getExternalPlanSchema(platform),
    staleTime: 1000 * 60 * 5,
    enabled: !!platform,
  })
}

export const useExternalPlatformSeasons = (platform: string) => {
  return useQuery({
    queryKey: ['admin', 'externalPlatformSeasons', platform],
    queryFn: () => adminApi.getExternalPlatformSeasons(platform),
    staleTime: 1000 * 60 * 5,
    enabled: !!platform,
  })
}
// ─── Analytics ──────────────────────────────────────────
export const useAdminAnalytics = () => {
  return useQuery({
    queryKey: ['admin', 'analytics'],
    queryFn: () => adminApi.getAnalytics(),
    staleTime: 1000 * 60 * 5,
  })
}

// ─── Dropdowns ──────────────────────────────────────────
export const useAdminDropdowns = () => {
  return useQuery({
    queryKey: ['admin', 'dropdowns'],
    queryFn: () => adminApi.getDropdowns(),
    staleTime: 1000 * 60 * 30,
  })
}

// ─── Borough Stats ──────────────────────────────────────
export const useBoroughStats = (id: string) => {
  return useQuery({
    queryKey: ['admin', 'boroughStats', id],
    queryFn: () => adminApi.getBoroughStats(id),
    staleTime: 1000 * 60 * 5,
    enabled: !!id,
  })
}

export const useBoroughMetrics = (id: string) => {
  return useQuery({
    queryKey: ['admin', 'boroughMetrics', id],
    queryFn: () => adminApi.getBoroughMetrics(id),
    staleTime: 1000 * 60 * 5,
    enabled: !!id,
  })
}

export const useCreateBoroughMetric = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ boroughId, data }: { boroughId: string; data: any }) =>
      adminApi.createBoroughMetric(boroughId, data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughStats', variables.boroughId] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughMetrics', variables.boroughId] })
    },
  })
}

export const useUpdateBoroughMetric = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ metricId, data }: { metricId: string; data: any }) =>
      adminApi.updateBoroughMetric(metricId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughStats'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughMetrics'] })
    },
  })
}

export const useDeleteBoroughMetric = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (metricId: string) => adminApi.deleteBoroughMetric(metricId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughStats'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'boroughMetrics'] })
    },
  })
}

// ─── Activities (Feed) ──────────────────────────────────
export const useAdminActivities = (params?: { highStreetId?: string; page?: number; limit?: number }) => {
  return useQuery({
    queryKey: ['admin', 'activities', params],
    queryFn: () => adminApi.getActivities(params),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateActivity = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { type: string; title: string; details?: string; location?: string; severity?: string; source?: string; highStreetId?: string }) =>
      adminApi.createActivity(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'activities'] }),
  })
}

export const useUpdateActivity = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<{ type: string; title: string; details: string; location: string; severity: string; source: string; highStreetId: string }> }) =>
      adminApi.updateActivity(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'activities'] }),
  })
}

export const useDeleteActivity = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteActivity(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'activities'] }),
  })
}

// ─── Programme Management ───────────────────────────────
// Phases
export const useProgrammePhases = () => {
  return useQuery({
    queryKey: ['admin', 'programmePhases'],
    queryFn: () => adminApi.getProgrammePhases(),
    staleTime: 1000 * 60 * 5,
  })
}

export const useCreateProgrammePhase = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: any) => adminApi.createProgrammePhase(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmePhases'] }),
  })
}

export const useUpdateProgrammePhase = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => adminApi.updateProgrammePhase(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmePhases'] }),
  })
}

export const useDeleteProgrammePhase = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteProgrammePhase(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmePhases'] }),
  })
}

// Readiness Gates
export const useProgrammeGates = () => {
  return useQuery({
    queryKey: ['admin', 'programmeGates'],
    queryFn: () => adminApi.getProgrammeGates(),
    staleTime: 1000 * 60 * 5,
  })
}

export const useCreateProgrammeGate = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: any) => adminApi.createProgrammeGate(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeGates'] }),
  })
}

export const useUpdateProgrammeGate = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => adminApi.updateProgrammeGate(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeGates'] }),
  })
}

export const useDeleteProgrammeGate = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteProgrammeGate(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeGates'] }),
  })
}

// Support Agents
export const useProgrammeAgents = () => {
  return useQuery({
    queryKey: ['admin', 'programmeAgents'],
    queryFn: () => adminApi.getProgrammeAgents(),
    staleTime: 1000 * 60 * 5,
  })
}

export const useCreateProgrammeAgent = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: any) => adminApi.createProgrammeAgent(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeAgents'] }),
  })
}

export const useUpdateProgrammeAgent = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => adminApi.updateProgrammeAgent(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeAgents'] }),
  })
}

export const useDeleteProgrammeAgent = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteProgrammeAgent(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeAgents'] }),
  })
}

// Business Programme Records
export const useProgrammeBusinesses = () => {
  return useQuery({
    queryKey: ['admin', 'programmeBusinesses'],
    queryFn: () => adminApi.getProgrammeBusinesses(),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateProgrammeBusiness = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: any) => adminApi.createProgrammeBusiness(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeBusinesses'] }),
  })
}

export const useUpdateProgrammeBusiness = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => adminApi.updateProgrammeBusiness(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeBusinesses'] }),
  })
}

export const useDeleteProgrammeBusiness = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteProgrammeBusiness(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeBusinesses'] }),
  })
}

export const useProgrammeBusinessAction = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { action: string; days?: number } }) =>
      adminApi.programmeBusinessAction(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'programmeBusinesses'] }),
  })
}

export const useProgrammeBusinessTasks = (id: string) => {
  return useQuery({
    queryKey: ['admin', 'programmeBusinessTasks', id],
    queryFn: () => adminApi.getProgrammeBusinessTasks(id),
    staleTime: 1000 * 60 * 2,
    enabled: !!id,
  })
}

export const useUpdateProgrammeBusinessTask = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { missionId: string; status: string } }) =>
      adminApi.updateProgrammeBusinessTask(id, data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'programmeBusinessTasks', variables.id] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'programmeBusinesses'] })
    },
  })
}

// ─── Task Engine ─────────────────────────────────────────
export const useTaskFeatures = () => {
  return useQuery({
    queryKey: ['admin', 'taskFeatures'],
    queryFn: () => adminApi.getTaskFeatures(),
    staleTime: 1000 * 60 * 30,
  })
}

export const useTaskOverviewStats = () => {
  return useQuery({
    queryKey: ['admin', 'taskOverviewStats'],
    queryFn: () => adminApi.getTaskOverviewStats(),
    refetchInterval: 10000,
  })
}

export const useTaskDefinitions = () => {
  return useQuery({
    queryKey: ['admin', 'taskDefinitions'],
    queryFn: () => adminApi.getTaskDefinitions(),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateTaskDefinition = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: any) => adminApi.createTaskDefinition(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskDefinitions'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskOverviewStats'] })
    },
  })
}

export const useUpdateTaskDefinition = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => adminApi.updateTaskDefinition(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskDefinitions'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskOverviewStats'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskBreakdown'] })
    },
  })
}

export const useDeleteTaskDefinition = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteTaskDefinition(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskDefinitions'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskOverviewStats'] })
    },
  })
}

export const useAssignTask = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: { userIds?: string[] } }) =>
      adminApi.assignTask(id, data),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskDefinitions'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskOverviewStats'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskAssignments', variables.id] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskBreakdown'] })
    },
  })
}

export const useTaskAssignments = (id: string, params?: { status?: string; search?: string; page?: number; limit?: number }) => {
  return useQuery({
    queryKey: ['admin', 'taskAssignments', id, params],
    queryFn: () => adminApi.getTaskAssignments(id, params),
    enabled: !!id,
    staleTime: 1000 * 30,
  })
}

export const useUpdateTaskAssignmentStatus = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ assignmentId, data }: { assignmentId: string; data: { status: string; grantReward?: boolean } }) =>
      adminApi.updateTaskAssignmentStatus(assignmentId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskAssignments'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskDefinitions'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskOverviewStats'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'taskBreakdown'] })
    },
  })
}

export const useTaskBreakdown = (id?: string) => {
  return useQuery({
    queryKey: ['admin', 'taskBreakdown', id],
    queryFn: () => adminApi.getTaskBreakdown(id!),
    enabled: !!id,
    staleTime: 1000 * 30,
  })
}

// ─── Task Engine — Per-User Programme Progress ──────────
export const useProgrammeUsersProgress = (params?: { search?: string; role?: string; page?: number; limit?: number }) => {
  return useQuery({
    queryKey: ['admin', 'programmeUsersProgress', params],
    queryFn: () => adminApi.getProgrammeUsersProgress(params),
    staleTime: 1000 * 30,
  })
}

export const useProgrammeUserTasks = (userId?: string) => {
  return useQuery({
    queryKey: ['admin', 'programmeUserTasks', userId],
    queryFn: () => adminApi.getProgrammeUserTasks(userId!),
    enabled: !!userId,
    staleTime: 1000 * 30,
  })
}

// ─── System — Health, Jobs, Error Logs ──────────────────
export const useSystemHealth = () => {
  return useQuery({
    queryKey: ['admin', 'systemHealth'],
    queryFn: () => adminApi.getSystemHealth(),
    staleTime: 1000 * 30,
  })
}

export const useSystemJobs = () => {
  return useQuery({
    queryKey: ['admin', 'systemJobs'],
    queryFn: () => adminApi.getSystemJobs(),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateSystemJob = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { name: string; status?: string; progress?: number; error?: string }) => adminApi.createSystemJob(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'systemJobs'] }),
  })
}

export const useUpdateSystemJob = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => adminApi.updateSystemJob(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'systemJobs'] }),
  })
}

export const useDeleteSystemJob = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteSystemJob(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'systemJobs'] }),
  })
}

export const useSystemErrorLogs = (params?: { page?: number; limit?: number }) => {
  return useQuery({
    queryKey: ['admin', 'systemErrorLogs', params],
    queryFn: () => adminApi.getSystemErrorLogs(params),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateSystemErrorLog = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { level: string; message: string; source?: string; stack?: string }) =>
      adminApi.createSystemErrorLog(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'systemErrorLogs'] }),
  })
}

// ─── Campaigns ─────────────────────────────────────────
export const useAdminCampaigns = (params?: { locationType?: string; locationId?: string; page?: number; limit?: number }) => {
  return useQuery({
    queryKey: ['admin', 'campaigns', params],
    queryFn: () => adminApi.getCampaigns(params),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateCampaign = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateCampaignInput) => adminApi.createCampaign(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'campaigns'] }),
  })
}

export const useUpdateCampaign = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateCampaignInput> }) =>
      adminApi.updateCampaign(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'campaigns'] }),
  })
}

export const useDeleteCampaign = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteCampaign(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'campaigns'] }),
  })
}

export const useCampaignAction = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: { action: 'pause' | 'resume' | 'complete' } }) =>
      adminApi.campaignAction(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'campaigns'] }),
  })
}

// ─── Catalog (Sectors, Categories, Subcategories) ───────
export const useAdminCatalogTree = () => {
  return useQuery({
    queryKey: ['admin', 'catalog', 'tree'],
    queryFn: () => adminApi.getCatalogTree(),
    staleTime: 1000 * 60 * 2,
  })
}

export const useAdminSectors = () => {
  return useQuery({
    queryKey: ['admin', 'catalog', 'sectors'],
    queryFn: () => adminApi.getSectors(),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateSector = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateSectorInput) => adminApi.createSector(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['sectors'] })
    },
  })
}

export const useUpdateSector = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateSectorInput }) =>
      adminApi.updateSector(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['sectors'] })
    },
  })
}

export const useDeleteSector = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteSector(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['sectors'] })
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      queryClient.invalidateQueries({ queryKey: ['subcategories'] })
    },
  })
}

export const useAdminCategories = (sectorId?: string) => {
  return useQuery({
    queryKey: ['admin', 'catalog', 'categories', sectorId],
    queryFn: () => adminApi.getCategories(sectorId),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateCategory = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateCategoryInput) => adminApi.createCategory(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['categories'] })
    },
  })
}

export const useUpdateCategory = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateCategoryInput }) =>
      adminApi.updateCategory(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['categories'] })
    },
  })
}

export const useDeleteCategory = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteCategory(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['categories'] })
      queryClient.invalidateQueries({ queryKey: ['subcategories'] })
    },
  })
}

export const useAdminSubCategories = (categoryId?: string) => {
  return useQuery({
    queryKey: ['admin', 'catalog', 'subcategories', categoryId],
    queryFn: () => adminApi.getSubCategories(categoryId),
    staleTime: 1000 * 60 * 2,
  })
}

export const useCreateSubCategory = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: CreateSubCategoryInput) => adminApi.createSubCategory(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['subcategories'] })
    },
  })
}

export const useUpdateSubCategory = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateSubCategoryInput }) =>
      adminApi.updateSubCategory(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['subcategories'] })
    },
  })
}

export const useDeleteSubCategory = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteSubCategory(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog'] })
      queryClient.invalidateQueries({ queryKey: ['subcategories'] })
    },
  })
}

export const useUploadCatalogImage = () => {
  return useMutation({
    mutationFn: (file: File) => adminApi.uploadCatalogImage(file),
  })
}


// ─── Programme Settings Hooks ──────────────────────────────────────────
export const useProgrammeSettings = () => {
  return useQuery({
    queryKey: ['admin', 'programme', 'settings'],
    queryFn: () => adminApi.getProgrammeSettings(),
  })
}

export const useUpdateProgrammeSettings = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: { trialAccessDays?: number; verificationFeeAmount?: number; verificationRequired?: boolean }) =>
      adminApi.updateProgrammeSettings(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'programme', 'settings'] })
    },
  })
}

// ─── Coupon Hooks ──────────────────────────────────────
export const useAdminCoupons = (params?: AdminCouponQuery) => {
  return useQuery({
    queryKey: ['admin', 'coupons', params],
    queryFn: () => adminApi.getCoupons(params),
    staleTime: 1000 * 30,
  })
}

export const useCouponStats = () => {
  return useQuery({
    queryKey: ['admin', 'coupons', 'stats'],
    queryFn: () => adminApi.getCouponStats(),
    staleTime: 1000 * 60,
  })
}

export const usePartnerAccessCodes = (params?: PartnerAccessCodeQuery) => {
  return useQuery({
    queryKey: ['admin', 'partner', 'access-codes', params],
    queryFn: () => adminApi.getPartnerAccessCodes(params),
    staleTime: 1000 * 30,
  })
}

export const useAdminCoupon = (id?: string | null) => {
  return useQuery({
    queryKey: ['admin', 'coupons', 'detail', id],
    queryFn: () => adminApi.getCoupon(id!),
    enabled: !!id,
    staleTime: 1000 * 60,
  })
}

export const useCreateCoupon = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: AdminCouponInput) => adminApi.createCoupon(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'coupons', 'stats'] })
    },
  })
}

export const useUpdateCoupon = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<AdminCouponInput> }) =>
      adminApi.updateCoupon(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'coupons', 'stats'] })
    },
  })
}

export const useSetCouponStatus = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      adminApi.setCouponStatus(id, isActive),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'coupons', 'stats'] })
    },
  })
}

export const useCouponRedemptions = (params?: AdminCouponRedemptionQuery) => {
  return useQuery({
    queryKey: ['admin', 'coupons', 'redemptions', params],
    queryFn: () => adminApi.getCouponRedemptions(params),
    staleTime: 1000 * 30,
  })
}

export const useCouponUserLookup = (search: string) => {
  return useQuery({
    queryKey: ['admin', 'coupons', 'users', search],
    queryFn: () => adminApi.lookupCouponUsers(search),
    enabled: search.trim().length >= 2,
    staleTime: 1000 * 60,
  })
}

export const useResendCouponEmail = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.resendCouponEmail(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] }),
  })
}

// ─── Affiliate collaboration (delegated tasks + reports) ─────────────────
export const useAffiliateTasksAdmin = (params?: AdminAffiliateTaskQuery) => {
  return useQuery({
    queryKey: ['admin', 'affiliate-tasks', params],
    queryFn: () => adminApi.getAffiliateTasks(params),
    staleTime: 1000 * 15,
  })
}

export const useAffiliateTaskAdmin = (id?: string) => {
  return useQuery({
    queryKey: ['admin', 'affiliate-tasks', id],
    queryFn: () => adminApi.getAffiliateTask(id as string),
    enabled: !!id,
  })
}

export const useAffiliateProjectsAdmin = (params?: AdminAffiliateProjectQuery) => {
  return useQuery({
    queryKey: ['admin', 'affiliate-projects', params],
    queryFn: () => adminApi.getAffiliateProjects(params),
    staleTime: 1000 * 15,
  })
}

export const useCloseAffiliateProjectAdmin = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string
      data: CloseAdminAffiliateProjectInput
    }) => adminApi.closeAffiliateProject(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-projects'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-tasks'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-settlements'] })
    },
  })
}

export const useCreateAffiliateTask = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: {
      businessId: string
      title: string
      description: string
      assigneeUserId?: string
      dueAt?: string
      category?: 'INTERNAL' | 'EXTERNAL'
      platforms?: string[]
      requiredSkills?: string[]
      deliverables?: string
      materials?: string
      compensationModel?: string
      compensationPence?: number
      billableToBusiness?: boolean
      businessChargePence?: number
      requiresBusinessApproval?: boolean
      platformFeePercent?: number
    }) => adminApi.createAffiliateTask(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-tasks'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-settlements'] })
    },
  })
}

export const useAssignAffiliateTask = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string
      data: {
        assigneeUserId: string
        note?: string
        compensationModel?: string
        compensationPence?: number
        compensationCurrency?: string
        billableToBusiness?: boolean
        businessChargePence?: number
        requiresBusinessApproval?: boolean
        platformFeePercent?: number
      }
    }) => adminApi.assignAffiliateTask(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-tasks'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-settlements'] })
    },
  })
}

export const useReviewAffiliateTask = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string
      data: {
        decision: 'APPROVED' | 'CHANGES_REQUESTED'
        notes?: string
        compensationPence?: number
      }
    }) => adminApi.reviewAffiliateTask(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-tasks'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-reports'] })
    },
  })
}

export const useCancelAffiliateTaskAdmin = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => adminApi.cancelAffiliateTask(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-tasks'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-settlements'] })
    },
  })
}

export const useAffiliateSettlements = (params?: AdminAffiliateSettlementQuery) => {
  return useQuery({
    queryKey: ['admin', 'affiliate-settlements', params],
    queryFn: () => adminApi.getAffiliateSettlements(params),
    staleTime: 1000 * 15,
  })
}

export const useAffiliateSettlementSummary = () => {
  return useQuery({
    queryKey: ['admin', 'affiliate-settlements', 'summary'],
    queryFn: () => adminApi.getAffiliateSettlementSummary(),
    staleTime: 1000 * 30,
  })
}

export const useRetryAffiliateSettlement = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (taskId: string) => adminApi.retryAffiliateSettlement(taskId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-settlements'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-tasks'] })
    },
  })
}

export const useReleaseAffiliateSettlement = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, reason }: { taskId: string; reason?: string }) =>
      adminApi.releaseAffiliateSettlement(taskId, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-settlements'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-tasks'] })
    },
  })
}

export const useAffiliateReports = (params?: AdminAffiliateTaskQuery) => {
  return useQuery({
    queryKey: ['admin', 'affiliate-reports', params],
    queryFn: () => adminApi.getAffiliateReports(params),
    staleTime: 1000 * 30,
  })
}

export const useReviewAffiliateReport = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string
      data: { decision: 'VALID' | 'INVALID'; adminNotes?: string }
    }) => adminApi.reviewAffiliateReport(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-reports'] }),
  })
}

export const useAffiliateReputation = (userId?: string) => {
  return useQuery({
    queryKey: ['admin', 'affiliate-reputation', userId],
    queryFn: () => adminApi.getAffiliateReputation(userId as string),
    enabled: !!userId,
  })
}

export const useBackfillAccountManagers = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (limit?: number) => adminApi.backfillAccountManagers(limit),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'affiliate-tasks'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
  })
}

// ─── Referral Rewards ──────────────────────────────────
export const useAdminReferrers = (params?: {
  page?: number
  limit?: number
  search?: string
}) => {
  return useQuery({
    queryKey: ['admin', 'referrers', params],
    queryFn: () => adminApi.getReferralReferrers(params),
    staleTime: 1000 * 30,
  })
}

export const useAdminReferralConfig = () => {
  return useQuery({
    queryKey: ['admin', 'referral-config'],
    queryFn: () => adminApi.getReferralConfig(),
    staleTime: 1000 * 30,
  })
}

export const usePublishReferralConfig = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: PublishReferralConfigInput) => adminApi.publishReferralConfig(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'referral-config'] })
      queryClient.invalidateQueries({ queryKey: ['referrals', 'earnings'] })
      queryClient.invalidateQueries({ queryKey: ['referrals', 'me'] })
    },
  })
}

export const useAdminReferralDetail = (userId?: string) => {
  return useQuery({
    queryKey: ['admin', 'referral-detail', userId],
    queryFn: () => adminApi.getReferralDetail(userId as string),
    enabled: !!userId,
    staleTime: 1000 * 30,
  })
}

