import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pricingApi } from './index';
import {
  PUBLIC_CACHE_KEYS,
  PUBLIC_CACHE_TTL_MS,
  readPublicCache,
  writePublicCache,
} from '../../lib/publicCache';

export const usePlans = () => {
  const cached = readPublicCache<any[]>(PUBLIC_CACHE_KEYS.pricingPlans);
  return useQuery({
    queryKey: ['plans'],
    queryFn: async () => {
      const data = await pricingApi.getPlans();
      writePublicCache(PUBLIC_CACHE_KEYS.pricingPlans, data);
      return data;
    },
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.updatedAt,
    staleTime: PUBLIC_CACHE_TTL_MS,
    gcTime: 30 * 60 * 1000,
  });
};

export const useSubscribeMembership = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ level, tier }: { level: string; tier: string }) =>
      pricingApi.subscribeMembership(level, tier),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
    },
  });
};

// usePurchasePackage + usePackageTemplates — REMOVED (memberships-only model).

export const useTransactions = () => {
  return useQuery({
    queryKey: ['transactions'],
    queryFn: () => pricingApi.getTransactions(),
    staleTime: 1000 * 60 * 2, // 2 minutes
  });
};

export const useSubscriptions = () => {
  return useQuery({
    queryKey: ['subscriptions'],
    queryFn: () => pricingApi.getSubscriptions(),
    staleTime: 1000 * 60 * 2, // 2 minutes
  });
};

export const useValidateCoupon = () => {
  return useMutation({
    mutationFn: (data: {
      couponCode: string;
      level: string;
      tier?: string;
      billing?: string;
      paymentPlan?: string;
    }) => pricingApi.validateCoupon(data),
  });
};

