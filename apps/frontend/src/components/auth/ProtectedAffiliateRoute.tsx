import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useCurrentUser } from '../../services/auth/hooks';

interface Props {
  children: React.ReactNode;
}

/**
 * Roles the backend accepts for a Local Affiliate profile
 * (see AFFILIATE_ELIGIBLE_ROLES). Business owners share the same CHS identity
 * and therefore the same affiliate hub as customers and partners.
 */
const AFFILIATE_ROLES = ['CUSTOMER', 'BUSINESS', 'OWNER', 'PARTNER'] as const;

/**
 * Guards the Local Affiliate hub.
 *
 * Deliberately separate from ProtectedCustomerRoute: that guard sends business
 * users to /dashboard, which made the affiliate programme unreachable for them
 * even though the API already allows BUSINESS.
 */
export default function ProtectedAffiliateRoute({ children }: Props) {
  const location = useLocation();
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;
  const storedUserRaw = typeof window !== 'undefined' ? localStorage.getItem('business_user') : null;

  let storedUserRole: string | null = null;
  if (storedUserRaw) {
    try {
      storedUserRole = JSON.parse(storedUserRaw)?.role ?? null;
    } catch {
      // ignore malformed local storage
    }
  }

  const { data: user, isLoading } = useCurrentUser(!!token);
  const role = user?.role || storedUserRole;

  if (!token) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  if (isLoading && !role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb]">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-orange-500 border-t-transparent" />
      </div>
    );
  }

  if (role === 'ADMIN') {
    return <Navigate to="/admin" replace />;
  }

  if (!role || !AFFILIATE_ROLES.includes(role as (typeof AFFILIATE_ROLES)[number])) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
