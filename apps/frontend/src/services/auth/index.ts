import { apiClient, setSharedAuthCookies, clearSharedAuthCookies } from '../api';
import {
  clearStoredAffiliateInvite,
  clearStoredReferralCode,
  withAffiliateInvite,
  withReferralCode,
} from '../../lib/referral';
import type { LoginCredentials, RegisterData, ResetPasswordData, SettingsUpdateData } from './hooks';

export const authApi = {
  sendOtp: async (email: string) => {
    const res = await apiClient.post('/auth/send-otp', { email });
    return res.data;
  },

  verifyOtp: async (email: string, code: string) => {
    const res = await apiClient.post('/auth/verify-otp', { email, code });
    return res.data;
  },

  resendOtp: async (email: string) => {
    const res = await apiClient.post('/auth/resend-otp', { email });
    return res.data;
  },

  login: async (credentials: LoginCredentials) => {
    const res = await apiClient.post('/auth/login', credentials);
    if (res.data?.accessToken) {
      localStorage.setItem('auth_token', res.data.accessToken);
      localStorage.setItem('business_user', JSON.stringify(res.data.user));
      setSharedAuthCookies(res.data.accessToken, res.data.refreshToken, res.data.user);
    }
    return res.data;
  },

  register: async (data: RegisterData) => {
    const res = await apiClient.post('/auth/register', withReferralCode(data));
    if (res.data?.accessToken) {
      localStorage.setItem('auth_token', res.data.accessToken);
      localStorage.setItem('business_user', JSON.stringify(res.data.user));
      setSharedAuthCookies(res.data.accessToken, res.data.refreshToken ?? null, res.data.user);
      clearStoredReferralCode();
    }
    return res.data;
  },

  registerAccount: async (data: Record<string, unknown>) => {
    const res = await apiClient.post(
      '/auth/register/account',
      withAffiliateInvite(withReferralCode(data)),
    );
    if (res.data?.accessToken) {
      localStorage.setItem('auth_token', res.data.accessToken);
      localStorage.setItem('business_user', JSON.stringify(res.data.user));
      setSharedAuthCookies(res.data.accessToken, res.data.refreshToken ?? null, res.data.user);
      clearStoredReferralCode();
      clearStoredAffiliateInvite();
    }
    return res.data;
  },

  getCurrentUser: async () => {
    const res = await apiClient.get('/auth/me');
    return res.data;
  },

  checkEmail: async (email: string) => {
    const res = await apiClient.get('/auth/check-email', { params: { email } });
    return res.data as { exists: boolean; deleted: boolean };
  },

  getSsoToken: async (targetClientId?: string) => {
    const params = targetClientId ? `?target_client_id=${encodeURIComponent(targetClientId)}` : '';
    const res = await apiClient.get(`/auth/sso/token${params}`);
    return res.data;
  },

  forgotPassword: async (email: string) => {
    const res = await apiClient.post('/auth/forgot-password', { email });
    return res.data;
  },

  resetPassword: async (data: ResetPasswordData) => {
    const res = await apiClient.post('/auth/reset-password', data);
    return res.data;
  },

  postSsoAuthorize: async (clientId: string, redirectUri: string, scope?: string, state?: string) => {
    const res = await apiClient.post('/auth/sso/authorize', {
      client_id: clientId,
      redirect_uri: redirectUri,
      scope,
      state,
    });
    return res.data;
  },

  updateSettings: async (updates: SettingsUpdateData) => {
    const res = await apiClient.put('/auth/settings', updates);
    return res.data;
  },

  /**
   * Soft-deletes the signed-in account. The account is revoked immediately
   * and can only be brought back by an administrator.
   */
  deleteAccount: async () => {
    const res = await apiClient.delete('/auth/me');
    // The session is dead either way — clear the local copy before the
    // caller redirects.
    localStorage.removeItem('auth_token');
    localStorage.removeItem('business_user');
    clearSharedAuthCookies();
    return res.data;
  },

  logout: async () => {
    const token = localStorage.getItem('auth_token');
    // Clear local state immediately so the UI is signed out even if the
    // network request fails — but still await the revocation request so
    // callers can keep the page alive until it completes.
    localStorage.removeItem('auth_token');
    localStorage.removeItem('business_user');
    localStorage.removeItem('admin_user');
    localStorage.removeItem('businessOnboarding');
    localStorage.removeItem('businessOnboardingStep');
    localStorage.removeItem('businessOnboardingCompleted');
    localStorage.removeItem('businessOnboardingState');
    localStorage.removeItem('pendingPlatformPurchase');
    localStorage.removeItem('onboardingPaymentSuccess');
    localStorage.removeItem('firstDashboardLogin');
    try {
      // Never carry a previous account's preselected onboarding route into a
      // new signup in the same tab/browser session.
      sessionStorage.removeItem('mcom_onboarding_intent');
      sessionStorage.removeItem('mcom_pending_claim_token');
      sessionStorage.removeItem('mcom_google_verify_pending');
    } catch {
      // storage unavailable
    }
    clearSharedAuthCookies();
    if (token) {
      try {
        await apiClient.post(
          '/auth/logout',
          {},
          { headers: { Authorization: `Bearer ${token}` } },
        );
      } catch {
        // ignore network failures — local state is still cleared above
      }
    }
  },
};
