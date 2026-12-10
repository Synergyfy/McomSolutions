import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { localAffiliateAdminApi, localAffiliateApi } from './index';

export const affiliateQueryKeys = {
  all: ['local-affiliate'] as const,
  me: () => [...affiliateQueryKeys.all, 'me'] as const,
  link: () => [...affiliateQueryKeys.all, 'link'] as const,
  activitySummary: () => [...affiliateQueryKeys.all, 'activity-summary'] as const,
  activity: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.all, 'activity', params] as const,
  rewards: () => [...affiliateQueryKeys.all, 'rewards'] as const,
  ledger: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.all, 'ledger', params] as const,
  redemptions: () => [...affiliateQueryKeys.all, 'redemptions'] as const,
  redemptionOffers: () => [...affiliateQueryKeys.all, 'redemption-offers'] as const,
  offers: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.all, 'offers', params] as const,
  offer: (slug: string) => [...affiliateQueryKeys.all, 'offer', slug] as const,
  campaigns: () => [...affiliateQueryKeys.all, 'campaigns'] as const,
  campaign: (code: string) => [...affiliateQueryKeys.all, 'campaign', code] as const,
  publicAffiliate: (code: string) =>
    [...affiliateQueryKeys.all, 'public', code] as const,
  publicOfferLink: (affiliateCode: string, slug: string) =>
    [...affiliateQueryKeys.all, 'public-offer-link', affiliateCode, slug] as const,

  admin: ['local-affiliate-admin'] as const,
  adminAffiliates: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.admin, 'affiliates', params] as const,
  adminAffiliate: (id: string) => [...affiliateQueryKeys.admin, 'affiliate', id] as const,
  adminOffers: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.admin, 'offers', params] as const,
  adminCampaigns: () => [...affiliateQueryKeys.admin, 'campaigns'] as const,
  adminRules: () => [...affiliateQueryKeys.admin, 'rules'] as const,
  adminConversions: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.admin, 'conversions', params] as const,
  adminVouchers: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.admin, 'vouchers', params] as const,
  adminRedemptions: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.admin, 'redemptions', params] as const,
  adminRedemptionOffers: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.admin, 'redemption-offers', params] as const,
  adminRedemptionOffer: (id: string) =>
    [...affiliateQueryKeys.admin, 'redemption-offer', id] as const,
  adminRewardRedemptions: (params?: Record<string, unknown>) =>
    [...affiliateQueryKeys.admin, 'reward-redemptions', params] as const,
  adminReconciliation: (queue?: string) =>
    [...affiliateQueryKeys.admin, 'reconciliation', queue] as const,
  adminOverview: () => [...affiliateQueryKeys.admin, 'overview'] as const,
};

// ── Consumer ─────────────────────────────────────────────────────────────

export const useMyAffiliateProfile = (enabled = true) =>
  useQuery({
    queryKey: affiliateQueryKeys.me(),
    queryFn: () => localAffiliateApi.me(),
    enabled,
    staleTime: 30_000,
  });

export const useAffiliateLink = (enabled = true) =>
  useQuery({
    queryKey: affiliateQueryKeys.link(),
    queryFn: () => localAffiliateApi.link(),
    enabled,
    staleTime: 60_000,
  });

export const useAffiliateActivitySummary = (enabled = true) =>
  useQuery({
    queryKey: affiliateQueryKeys.activitySummary(),
    queryFn: () => localAffiliateApi.activitySummary(),
    enabled,
    staleTime: 30_000,
  });

export const useAffiliateActivity = (params?: Record<string, unknown>, enabled = true) =>
  useQuery({
    queryKey: affiliateQueryKeys.activity(params),
    queryFn: () => localAffiliateApi.activity(params),
    enabled,
  });

export const useAffiliateRewards = (enabled = true) =>
  useQuery({
    queryKey: affiliateQueryKeys.rewards(),
    queryFn: () => localAffiliateApi.rewardsSummary(),
    enabled,
    staleTime: 30_000,
  });

export const useAffiliateLedger = (params?: Record<string, unknown>, enabled = true) =>
  useQuery({
    queryKey: affiliateQueryKeys.ledger(params),
    queryFn: () => localAffiliateApi.ledger(params),
    enabled,
  });

/**
 * Offers are personalised for a signed-in affine viewer (canPromote,
 * blockedReason), so the cache key must distinguish anonymous from signed-in
 * responses. Otherwise a public /offers visit can leak into the hub as
 * "not available for you".
 */
const affiliateViewerKey = () =>
  typeof window !== 'undefined' && localStorage.getItem('auth_token') ? 'auth' : 'anon';

export const useAffiliateOffers = (params?: Record<string, unknown>) =>
  useQuery({
    queryKey: [...affiliateQueryKeys.offers(params), affiliateViewerKey()],
    queryFn: () => localAffiliateApi.offers(params),
    staleTime: 0,
  });

export const useAffiliateOffer = (slug: string) =>
  useQuery({
    queryKey: [...affiliateQueryKeys.offer(slug), affiliateViewerKey()],
    queryFn: () => localAffiliateApi.offer(slug),
    staleTime: 0,
    enabled: !!slug,
  });

export const useAffiliateCampaigns = () =>
  useQuery({
    queryKey: affiliateQueryKeys.campaigns(),
    queryFn: () => localAffiliateApi.campaigns(),
    staleTime: 30_000,
  });

export const useAffiliateCampaign = (code: string) =>
  useQuery({
    queryKey: affiliateQueryKeys.campaign(code),
    queryFn: () => localAffiliateApi.campaign(code),
    enabled: !!code,
  });

export const usePublicAffiliate = (code: string) =>
  useQuery({
    queryKey: affiliateQueryKeys.publicAffiliate(code),
    queryFn: () => localAffiliateApi.publicAffiliate(code),
    enabled: !!code,
  });

export const usePublicOfferLink = (affiliateCode: string | null, slug: string) =>
  useQuery({
    queryKey: affiliateQueryKeys.publicOfferLink(affiliateCode ?? '', slug),
    queryFn: () => localAffiliateApi.publicOfferLink(affiliateCode!, slug),
    enabled: !!affiliateCode && !!slug,
    staleTime: 60_000,
  });

export const useActivateAffiliate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { termsVersion: string; acceptTerms: boolean; inviteCode?: string }) =>
      localAffiliateApi.activate(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: affiliateQueryKeys.all });
    },
  });
};

export const useCreateAffiliateLink = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ offerId, campaignId }: { offerId: string; campaignId?: string }) =>
      localAffiliateApi.createLink(offerId, { campaignId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: affiliateQueryKeys.all });
    },
  });
};

export const useMyRedemptions = (params?: Record<string, unknown>) =>
  useQuery({
    queryKey: affiliateQueryKeys.redemptions(),
    queryFn: () => localAffiliateApi.redemptions(params),
    staleTime: 30_000,
  });

export const useRedemptionOffers = (enabled = true) =>
  useQuery({
    queryKey: affiliateQueryKeys.redemptionOffers(),
    queryFn: () => localAffiliateApi.redemptionOffers(),
    enabled,
    staleTime: 30_000,
  });

export const useRedeemOffer = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (offerId: string) => localAffiliateApi.redeemOffer(offerId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: affiliateQueryKeys.rewards() });
      queryClient.invalidateQueries({ queryKey: affiliateQueryKeys.ledger() });
      queryClient.invalidateQueries({ queryKey: affiliateQueryKeys.redemptions() });
      queryClient.invalidateQueries({ queryKey: affiliateQueryKeys.redemptionOffers() });
    },
  });
};

// ── Admin ────────────────────────────────────────────────────────────────

export const useAdminAffiliates = (params?: Record<string, unknown>) =>
  useQuery({
    queryKey: affiliateQueryKeys.adminAffiliates(params),
    queryFn: () => localAffiliateAdminApi.listAffiliates(params),
  });

export const useAdminAffiliateDetail = (id: string) =>
  useQuery({
    queryKey: affiliateQueryKeys.adminAffiliate(id),
    queryFn: () => localAffiliateAdminApi.affiliateDetail(id),
    enabled: !!id,
  });

export const useAdminOffers = (params?: Record<string, unknown>) =>
  useQuery({
    queryKey: affiliateQueryKeys.adminOffers(params),
    queryFn: () => localAffiliateAdminApi.listOffers(params),
  });

export const useAdminOffer = (id: string) =>
  useQuery({
    queryKey: [...affiliateQueryKeys.admin, 'offer', id] as const,
    queryFn: () => localAffiliateAdminApi.offerDetail(id),
    enabled: !!id,
  });

export const useAdminCampaigns = () =>
  useQuery({
    queryKey: affiliateQueryKeys.adminCampaigns(),
    queryFn: () => localAffiliateAdminApi.listCampaigns(),
  });

export const useAdminRewardRules = () =>
  useQuery({
    queryKey: affiliateQueryKeys.adminRules(),
    queryFn: () => localAffiliateAdminApi.listRewardRules(),
  });

export const useAdminConversions = (params?: Record<string, unknown>) =>
  useQuery({
    queryKey: affiliateQueryKeys.adminConversions(params),
    queryFn: () => localAffiliateAdminApi.listConversions(params),
  });

export const useAdminRedemptionOffers = (params?: Record<string, unknown>) =>
  useQuery({
    queryKey: affiliateQueryKeys.adminRedemptionOffers(params),
    queryFn: () => localAffiliateAdminApi.listRedemptionOffers(params),
  });

export const useAdminRedemptionOffer = (id: string) =>
  useQuery({
    queryKey: affiliateQueryKeys.adminRedemptionOffer(id),
    queryFn: () => localAffiliateAdminApi.redemptionOffer(id),
    enabled: !!id,
  });

export const useAdminRewardRedemptions = (params?: Record<string, unknown>) =>
  useQuery({
    queryKey: affiliateQueryKeys.adminRewardRedemptions(params),
    queryFn: () => localAffiliateAdminApi.listRewardRedemptions(params),
  });

export const useAdminReconciliation = (queue?: string) =>
  useQuery({
    queryKey: affiliateQueryKeys.adminReconciliation(queue),
    queryFn: () => localAffiliateAdminApi.reconciliation(queue),
  });

export const useAdminAffiliateOverview = () =>
  useQuery({
    queryKey: affiliateQueryKeys.adminOverview(),
    queryFn: () => localAffiliateAdminApi.overview(),
  });

const invalidateAdmin = (queryClient: ReturnType<typeof useQueryClient>) =>
  queryClient.invalidateQueries({ queryKey: affiliateQueryKeys.admin });

export const useAdminAffiliateMutation = <TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>,
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => invalidateAdmin(queryClient),
  });
};
