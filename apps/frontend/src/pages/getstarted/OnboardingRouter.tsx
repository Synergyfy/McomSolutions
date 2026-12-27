import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import BusinessOnboarding from './BusinessOnboarding'
import AccountFirstRegister from './AccountFirstRegister'
import { useOnboardingState } from '../../services/onboarding/hooks'

/**
 * /getstarted/business entry.
 * - Auth user: route to the correct onboarding stage.
 * - Guest: show legacy onboarding unless the account-first flag is enabled
 *   (VITE_ACCOUNT_FIRST_ONBOARDING=true), preserving existing behaviour by default.
 */
export default function OnboardingRouter() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null
  const accountFirstEnabled =
    String(import.meta.env.VITE_ACCOUNT_FIRST_ONBOARDING || '').toLowerCase() === 'true'
  const { data: stateRes, isLoading } = useOnboardingState(!!token && accountFirstEnabled)

  const claimToken =
    searchParams.get('claimToken') ||
    (() => {
      try {
        return sessionStorage.getItem('mcom_pending_claim_token')
      } catch {
        return null
      }
    })()

  useEffect(() => {
    // Signed-in users arriving with a pending claim continue the claim flow
    // instead of being bounced to the dashboard/route selector.
    if (token && claimToken) {
      navigate(`/claim-business/${encodeURIComponent(claimToken)}`, { replace: true })
      return
    }
    if (!token || !stateRes?.data) return
    const stage = stateRes.data.stage
    if (stage === 'DASHBOARD') navigate('/dashboard', { replace: true })
    else if (stage === 'ROUTE_ACTIVE_SETUP') navigate('/onboarding/setup', { replace: true })
    else navigate('/onboarding/route', { replace: true })
  }, [token, stateRes, navigate, claimToken])

  if (!accountFirstEnabled) {
    if (!token) return <BusinessOnboarding />
    if (isLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )
    }
    return <BusinessOnboarding />
  }

  if (!token) {
    return <AccountFirstRegister />
  }
  return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )
}
