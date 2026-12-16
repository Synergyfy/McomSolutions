import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { consoleApi } from '../api/console.api'
import type { RegisterAppInput, SetServicePolicyInput, UpdateAppInput } from '../../../../services/admin/types'
import { PUBLIC_CACHE_KEYS, clearPublicCache } from '../../../../lib/publicCache'

function invalidatePublicCatalog(queryClient: ReturnType<typeof useQueryClient>) {
  clearPublicCache(PUBLIC_CACHE_KEYS.ecosystemApps)
  clearPublicCache(PUBLIC_CACHE_KEYS.pricingPlans)
  queryClient.invalidateQueries({ queryKey: ['ecosystem-apps'] })
  queryClient.invalidateQueries({ queryKey: ['plans'] })
}

const appsKey = ['admin', 'console', 'apps'] as const
const appKey = (clientId: string) => ['admin', 'console', 'apps', clientId] as const
const servicePolicyKey = ['admin', 'console', 'service-policy'] as const

export const useConsoleApps = () =>
  useQuery({
    queryKey: appsKey,
    queryFn: () => consoleApi.listApps(),
    staleTime: 1000 * 60,
  })

export const useConsoleApp = (clientId: string) =>
  useQuery({
    queryKey: appKey(clientId),
    queryFn: () => consoleApi.getApp(clientId),
    enabled: !!clientId,
    staleTime: 1000 * 30,
  })

export const useRegisterApp = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: RegisterAppInput) => consoleApi.registerApp(data),
    onSuccess: () => {
      invalidatePublicCatalog(queryClient)
      queryClient.invalidateQueries({ queryKey: appsKey })
      queryClient.invalidateQueries({ queryKey: ['admin', 'supportedPlatforms'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'accessPassPlatforms'] })
    },
  })
}

export const useUpdateApp = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ clientId, data }: { clientId: string; data: UpdateAppInput }) =>
      consoleApi.updateApp(clientId, data),
    onSuccess: (_data, vars) => {
      invalidatePublicCatalog(queryClient)
      queryClient.invalidateQueries({ queryKey: appsKey })
      queryClient.invalidateQueries({ queryKey: appKey(vars.clientId) })
      queryClient.invalidateQueries({ queryKey: ['admin', 'supportedPlatforms'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'accessPassPlatforms'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'accessPassCatalogue'] })
    },
  })
}

export const useDeactivateApp = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (clientId: string) => consoleApi.deactivateApp(clientId),
    onSuccess: () => {
      invalidatePublicCatalog(queryClient)
      queryClient.invalidateQueries({ queryKey: appsKey })
      queryClient.invalidateQueries({ queryKey: ['admin', 'supportedPlatforms'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'accessPassPlatforms'] })
    },
  })
}

export const useDeleteApp = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (clientId: string) => consoleApi.deleteApp(clientId),
    onSuccess: (_data, clientId) => {
      invalidatePublicCatalog(queryClient)
      queryClient.invalidateQueries({ queryKey: appsKey })
      queryClient.removeQueries({ queryKey: appKey(clientId) })
      queryClient.invalidateQueries({ queryKey: ['admin', 'supportedPlatforms'] })
      queryClient.invalidateQueries({ queryKey: ['admin', 'accessPassPlatforms'] })
    },
  })
}

export const useRotateClientSecret = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ clientId, reason }: { clientId: string; reason?: string }) =>
      consoleApi.rotateClientSecret(clientId, reason),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: appsKey })
      queryClient.invalidateQueries({ queryKey: appKey(vars.clientId) })
    },
  })
}

export const useRotateApiKey = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ clientId, reason }: { clientId: string; reason?: string }) =>
      consoleApi.rotateApiKey(clientId, reason),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: appsKey })
      queryClient.invalidateQueries({ queryKey: appKey(vars.clientId) })
    },
  })
}

export const useRotateHmacSecret = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ clientId, reason }: { clientId: string; reason?: string }) =>
      consoleApi.rotateHmacSecret(clientId, reason),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: appsKey })
      queryClient.invalidateQueries({ queryKey: appKey(vars.clientId) })
    },
  })
}

export const useRotateWebhookSecret = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ clientId, reason }: { clientId: string; reason?: string }) =>
      consoleApi.rotateWebhookSecret(clientId, reason),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: appsKey })
      queryClient.invalidateQueries({ queryKey: appKey(vars.clientId) })
    },
  })
}

export const useServicePolicy = () =>
  useQuery({
    queryKey: servicePolicyKey,
    queryFn: () => consoleApi.getServicePolicy(),
    staleTime: 1000 * 30,
  })

export const useUpdateServicePolicy = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: SetServicePolicyInput) => consoleApi.setServicePolicy(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: servicePolicyKey })
      queryClient.invalidateQueries({ queryKey: appsKey })
    },
  })
}