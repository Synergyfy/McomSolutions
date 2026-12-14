import { apiClient } from '../api';

export type ExternalProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ExternalProductPlanTier = 'Standard' | 'Pro' | 'ProPlus';
export type ExternalProductAudienceScope = 'ALL' | 'SPECIFIC';
export type ExternalProductFilterMode = 'ALL' | 'SPECIFIC';

export interface ExternalProductHowToStep {
  title: string;
  description?: string | null;
}

export interface ExternalProductMembershipAudience {
  id?: string;
  membershipPlanId: string;
  tier: ExternalProductPlanTier;
  membershipPlan?: { id: string; name: string } | null;
}

export interface ExternalProductAccessPassAudience {
  id?: string;
  accessPlanId: string;
  accessPlan?: { id: string; name: string } | null;
}

export interface ExternalProduct {
  id: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  buttonLabel: string | null;
  howToUse: ExternalProductHowToStep[] | null;
  status: ExternalProductStatus;
  sortOrder: number;
  audienceScope?: ExternalProductAudienceScope;
  membershipMode?: ExternalProductFilterMode;
  accessPassMode?: ExternalProductFilterMode;
  membershipAudiences?: ExternalProductMembershipAudience[];
  accessPassAudiences?: ExternalProductAccessPassAudience[];
  createdAt: string;
  updatedAt: string;
}

export interface ExternalProductInput {
  title: string;
  subtitle?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  websiteUrl?: string | null;
  buttonLabel?: string | null;
  howToUse?: ExternalProductHowToStep[];
  status?: ExternalProductStatus;
  sortOrder?: number;
  audienceScope: ExternalProductAudienceScope;
  membershipMode: ExternalProductFilterMode;
  accessPassMode: ExternalProductFilterMode;
  membershipAudiences: Array<{
    membershipPlanId: string;
    tier: ExternalProductPlanTier;
  }>;
  accessPassAudiences: string[];
}

export const externalProductsApi = {
  listMine: async () => {
    const res = await apiClient.get('/external-products');
    return res.data as { success: boolean; data: ExternalProduct[] };
  },

  adminList: async () => {
    const res = await apiClient.get('/admin/external-products');
    return res.data as { success: boolean; data: ExternalProduct[] };
  },

  adminGet: async (id: string) => {
    const res = await apiClient.get(`/admin/external-products/${id}`);
    return res.data as { success: boolean; data: ExternalProduct };
  },

  create: async (data: ExternalProductInput) => {
    const res = await apiClient.post('/admin/external-products', data);
    return res.data as { success: boolean; data: ExternalProduct };
  },

  update: async (id: string, data: Partial<ExternalProductInput>) => {
    const res = await apiClient.patch(`/admin/external-products/${id}`, data);
    return res.data as { success: boolean; data: ExternalProduct };
  },

  publish: async (id: string) => {
    const res = await apiClient.post(`/admin/external-products/${id}/publish`);
    return res.data as { success: boolean; data: ExternalProduct };
  },

  unpublish: async (id: string) => {
    const res = await apiClient.post(`/admin/external-products/${id}/unpublish`);
    return res.data as { success: boolean; data: ExternalProduct };
  },

  archive: async (id: string) => {
    const res = await apiClient.post(`/admin/external-products/${id}/archive`);
    return res.data as { success: boolean; data: ExternalProduct };
  },

  remove: async (id: string) => {
    const res = await apiClient.delete(`/admin/external-products/${id}`);
    return res.data as { success: boolean };
  },
};
