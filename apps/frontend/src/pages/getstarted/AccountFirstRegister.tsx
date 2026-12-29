import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Mail, ShieldCheck } from 'lucide-react'
import CHSLogo from '../../components/CHSLogo'
import LegalConsentDialog from '../../components/onboarding/LegalConsentDialog'
import {
  getAffiliateInviteFromSearchParams,
  persistAffiliateInvite,
  persistReferralCodeFromSearchParams,
} from '../../lib/referral'
import { authApi } from '../../services/auth'
import { setSharedAuthCookies } from '../../services/api'

const INTENT_KEYS = [
  'route',
  'programmeId',
  'accessPlanId',
  'membershipPlanId',
  'membershipTier',
  'billing',
  'paymentPlan',
] as const

export default function AccountFirstRegister() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [step, setStep] = useState<'email' | 'otp' | 'details'>('email')
  const [email, setEmail] = useState(() => searchParams.get('email') || '')
  const [code, setCode] = useState('')
  const [verificationToken, setVerificationToken] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [privacyAccepted, setPrivacyAccepted] = useState(false)
  const [legalDocumentOpen, setLegalDocumentOpen] = useState<'terms' | 'privacy' | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const intent = useMemo(() => {
    const out: Record<string, string> = {}
    for (const key of INTENT_KEYS) {
      const value = searchParams.get(key)
      if (value) out[key] = value
    }
    return Object.keys(out).length > 0 ? out : null
  }, [searchParams])

  useEffect(() => {
    persistReferralCodeFromSearchParams(searchParams)
    const invite = getAffiliateInviteFromSearchParams(searchParams)
    if (invite) persistAffiliateInvite(invite)
    const claimToken = searchParams.get('claimToken')
    if (claimToken) {
      try {
        sessionStorage.setItem('mcom_pending_claim_token', claimToken)
      } catch {
        // ignore storage errors
      }
    }
    if (intent) {
      try {
        sessionStorage.setItem('mcom_onboarding_intent', JSON.stringify(intent))
      } catch {
        // ignore storage errors
      }
    } else {
      try {
        // A fresh signup without an explicit route intent must not inherit a
        // stale selection left behind by an earlier account in this tab.
        sessionStorage.removeItem('mcom_onboarding_intent')
      } catch {
        // ignore storage errors
      }
    }
  }, [searchParams, intent])

  const getPendingClaimPath = () => {
    const token =
      searchParams.get('claimToken') ||
      (() => {
        try {
          return sessionStorage.getItem('mcom_pending_claim_token')
        } catch {
          return null
        }
      })()
    return token ? `/claim-business/${encodeURIComponent(token)}` : null
  }

  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:3010/api/v1'

  const googleUrl = useMemo(() => {
    const params = new URLSearchParams()
    params.set('mode', 'register-business')
    params.set('role', 'BUSINESS')
    params.set('returnUrl', `${window.location.origin}/getstarted/business`)
    const ref = searchParams.get('ref') || localStorage.getItem('mcom_referral_code')
    if (ref) params.set('ref', ref)
    const invite =
      getAffiliateInviteFromSearchParams(searchParams) || localStorage.getItem('mcom_affiliate_business_invite')
    if (invite) params.set('affiliateInvite', invite)
    const laf = searchParams.get('laf') || localStorage.getItem('mcom_laf_code')
    if (laf) params.set('laf', laf)
    if (intent) {
      for (const [key, value] of Object.entries(intent as Record<string, string>)) params.set(key, value)
    }
    return `${apiBase}/auth/google?${params.toString()}`
  }, [apiBase, intent, searchParams])

  const handleGoogleRegister = () => {
    setError(null)
    setInfo(null)
    const width = 520
    const height = 640
    const left = window.screenX + (window.outerWidth - width) / 2
    const top = window.screenY + (window.outerHeight - height) / 2
    const popup = window.open(
      googleUrl,
      'mcom-google-register',
      `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`,
    )
    if (!popup) {
      setError('Popup was blocked by your browser. Please allow popups and try again.')
      return
    }
    setLoading(true)
    let completed = false

    const cleanup = () => {
      window.removeEventListener('message', handleMessage)
      clearInterval(pollTimer)
      clearTimeout(timeoutTimer)
    }

    const getOrigin = (urlStr?: string) => {
      if (!urlStr) return ''
      try {
        return new URL(urlStr, window.location.origin).origin
      } catch {
        return ''
      }
    }
    const allowedOrigins = [
      window.location.origin,
      getOrigin(import.meta.env.VITE_BACKEND_URL),
      getOrigin(import.meta.env.VITE_API_URL),
      'https://centralhubsolution.com',
      'https://www.centralhubsolution.com',
      'http://localhost:3010',
      'http://localhost:3000',
      'http://localhost:5173',
    ].filter(Boolean)

    const handleMessage = (event: MessageEvent) => {
      if (!allowedOrigins.includes(event.origin)) return
      if (event.data?.type === 'GOOGLE_LOGIN_FAILURE' || event.data?.type === 'GOOGLE_LOGIN_ERROR') {
        completed = true
        cleanup()
        try {
          if (!popup.closed) popup.close()
        } catch {
          // ignore
        }
        setError(event.data?.error || 'Google sign-up failed. Please try again.')
        setLoading(false)
        return
      }
      if (event.data?.type !== 'GOOGLE_LOGIN_SUCCESS') return
      completed = true
      cleanup()
      try {
        if (!popup.closed) popup.close()
      } catch {
        // ignore
      }
      const { auth, user, nextPath } = event.data
      if (auth?.accessToken) {
        localStorage.setItem('auth_token', auth.accessToken)
        localStorage.setItem('business_user', JSON.stringify(user))
        setSharedAuthCookies(auth.accessToken, auth.refreshToken ?? null, user)
      }
      const stage = user?.onboardingStage
      const claimPath = getPendingClaimPath()
      const target =
        claimPath ||
        nextPath ||
        (stage === 'ROUTE_ACTIVE_SETUP'
          ? '/onboarding/setup'
          : stage === 'DASHBOARD'
            ? '/dashboard'
            : '/onboarding/route')
      setLoading(false)
      navigate(target, { replace: true })
    }

    window.addEventListener('message', handleMessage)
    const pollTimer = setInterval(() => {
      if (popup.closed && !completed) {
        cleanup()
        setLoading(false)
      }
    }, 500)
    const timeoutTimer = setTimeout(() => {
      if (!completed) {
        cleanup()
        setLoading(false)
      }
    }, 120_000)
  }

  const sendOtp = async () => {
    const normalized = email.trim().toLowerCase()
    if (!normalized) {
      setError('Enter your email address first.')
      return
    }
    setLoading(true)
    setError(null)
    setInfo(null)
    try {
      const check = await authApi.checkEmail(normalized)
      if (check?.exists) {
        setError(
          check.deleted
            ? 'This email belongs to a deactivated account. Please contact support to restore it.'
            : 'An account with this email already exists. Please log in instead.',
        )
        return
      }
      const res = await authApi.sendOtp(normalized)
      setStep('otp')
      if (res?.code) setInfo(`Development code: ${res.code}`)
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Could not send the code.')
    } finally {
      setLoading(false)
    }
  }

  const resendOtp = async () => {
    const normalized = email.trim().toLowerCase()
    if (!normalized) {
      setError('Enter your email address first.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await authApi.resendOtp(normalized)
      setInfo(res?.code ? `Development code: ${res.code}` : 'We sent a new verification code.')
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Could not resend the code.')
    } finally {
      setLoading(false)
    }
  }

  const verifyOtp = async () => {
    if (!code.trim()) {
      setError('Enter the 6-digit code.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await authApi.verifyOtp(email.trim(), code.trim())
      if (!res?.valid || !res?.emailVerificationToken) {
        setError('That code is invalid or has expired.')
        return
      }
      setVerificationToken(res.emailVerificationToken)
      setStep('details')
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Could not verify the code.')
    } finally {
      setLoading(false)
    }
  }

  const createAccount = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    if (!termsAccepted) {
      setError('Please read and accept the Terms of Service to continue.')
      return
    }
    if (!privacyAccepted) {
      setError('Please read and accept the Privacy Policy to continue.')
      return
    }
    setLoading(true)
    try {
      const res = await authApi.registerAccount({
        email: email.trim(),
        password,
        confirmPassword,
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        emailVerificationToken: verificationToken,
        ...(intent ? { intent } : {}),
      })
      const stage = res?.user?.onboardingStage
      const claimPath = getPendingClaimPath()
      if (claimPath) navigate(claimPath, { replace: true })
      else if (stage === 'ROUTE_ACTIVE_SETUP') navigate('/onboarding/setup', { replace: true })
      else if (stage === 'DASHBOARD') navigate('/dashboard', { replace: true })
      else navigate('/onboarding/route', { replace: true })
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(
        Array.isArray(raw) ? raw.join(', ') : raw || err?.message || 'Could not create your account.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-orange-50/70 via-white to-white flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-md">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 mb-4 sm:mb-6 px-1">
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-100 shadow-xl p-5 sm:p-7">
          <CHSLogo variant="full" size="md" imageClassName="h-9" />
          <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.2em] text-orange-600">
            Create your business account
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            Start with just your email
          </h1>

          {error && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}
          {info && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
              {info}
            </div>
          )}

          {step === 'email' && (
            <div className="mt-6 space-y-4">
              <button
                type="button"
                onClick={handleGoogleRegister}
                disabled={loading}
                className="w-full min-h-12 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 active:bg-gray-100 text-sm font-bold text-gray-800 transition-all disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38z" />
                </svg>
                Continue with Google
              </button>
              <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-gray-400">
                <span className="h-px flex-1 bg-gray-100" /> or use email <span className="h-px flex-1 bg-gray-100" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Email address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendOtp()}
                    placeholder="you@business.co.uk"
                    className="w-full min-h-12 pl-10 pr-3.5 py-3 rounded-xl border border-gray-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={sendOtp}
                disabled={loading}
                className="w-full min-h-12 py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-bold text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Send verification code
              </button>
            </div>
          )}

          {step === 'otp' && (
            <div className="mt-6 space-y-4">
              <p className="text-xs text-gray-500">
                We sent a code to <strong className="text-gray-800">{email}</strong>.
              </p>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && verifyOtp()}
                placeholder="6-digit code"
                className="w-full min-h-12 px-3.5 py-3 rounded-xl border border-gray-200 text-center text-lg font-bold tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
              <button
                type="button"
                onClick={verifyOtp}
                disabled={loading}
                className="w-full min-h-12 py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-bold text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Verify email
              </button>
              <button
                type="button"
                onClick={resendOtp}
                disabled={loading}
                className="w-full min-h-11 py-2.5 px-3 rounded-lg text-xs font-bold text-orange-600 hover:text-orange-700 active:bg-orange-50 disabled:opacity-60"
              >
                Resend verification code
              </button>
              <button
                type="button"
                onClick={() => setStep('email')}
                className="w-full min-h-11 py-2.5 px-3 rounded-lg text-xs font-semibold text-gray-500 hover:text-gray-800 active:bg-gray-50"
              >
                Use a different email
              </button>
            </div>
          )}

          {step === 'details' && (
            <form onSubmit={createAccount} className="mt-6 space-y-3.5">
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" /> {email} verified
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <div>
                  <label htmlFor="register-first-name" className="block text-xs font-bold text-gray-700 mb-1">First name</label>
                  <input
                    id="register-first-name"
                    autoComplete="given-name"
                    autoCapitalize="words"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full min-h-12 px-3.5 py-2.5 rounded-xl border border-gray-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
                <div>
                  <label htmlFor="register-last-name" className="block text-xs font-bold text-gray-700 mb-1">Last name</label>
                  <input
                    id="register-last-name"
                    autoComplete="family-name"
                    autoCapitalize="words"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full min-h-12 px-3.5 py-2.5 rounded-xl border border-gray-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="register-password" className="block text-xs font-bold text-gray-700 mb-1">Password</label>
                <div className="relative">
                  <input
                    id="register-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, uppercase, number, symbol"
                    className="w-full min-h-12 px-3.5 pr-11 py-2.5 rounded-xl border border-gray-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 focus:outline-none"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="register-confirm-password" className="block text-xs font-bold text-gray-700 mb-1">Confirm password</label>
                <div className="relative">
                  <input
                    id="register-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full min-h-12 px-3.5 pr-11 py-2.5 rounded-xl border border-gray-200 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 focus:outline-none"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-2 pt-1">
                <label className="flex min-h-11 items-start gap-3 cursor-pointer rounded-xl border border-gray-100 bg-gray-50/70 px-3 py-2.5 active:bg-gray-100">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => {
                      if (e.target.checked && !termsAccepted) setLegalDocumentOpen('terms')
                      else if (!e.target.checked) setTermsAccepted(false)
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 rounded border-gray-300 accent-orange-600 text-orange-600 focus:ring-orange-500"
                  />
                  <span className="text-xs leading-5 text-gray-600">
                    I agree to the{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        setLegalDocumentOpen('terms')
                      }}
                      className="font-bold text-orange-600 hover:underline"
                    >
                      Terms of Service
                    </button>
                  </span>
                </label>
                <label className="flex min-h-11 items-start gap-3 cursor-pointer rounded-xl border border-gray-100 bg-gray-50/70 px-3 py-2.5 active:bg-gray-100">
                  <input
                    type="checkbox"
                    checked={privacyAccepted}
                    onChange={(e) => {
                      if (e.target.checked && !privacyAccepted) setLegalDocumentOpen('privacy')
                      else if (!e.target.checked) setPrivacyAccepted(false)
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 rounded border-gray-300 accent-orange-600 text-orange-600 focus:ring-orange-500"
                  />
                  <span className="text-xs leading-5 text-gray-600">
                    I have read and accept the{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        setLegalDocumentOpen('privacy')
                      }}
                      className="font-bold text-orange-600 hover:underline"
                    >
                      Privacy Policy
                    </button>
                  </span>
                </label>
              </div>
              <button
                type="submit"
                disabled={loading || !termsAccepted || !privacyAccepted}
                className="w-full min-h-12 py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white font-bold text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                Create account
              </button>
            </form>
          )}

          <p className="mt-5 text-center text-[11px] text-gray-400">
            Already have an account? <Link to="/login" className="font-bold text-orange-600 hover:underline">Log in</Link>
          </p>
        </div>
      </div>
      {legalDocumentOpen && (
        <LegalConsentDialog
          kind={legalDocumentOpen}
          onClose={() => setLegalDocumentOpen(null)}
          onAccept={() => {
            if (legalDocumentOpen === 'terms') setTermsAccepted(true)
            else setPrivacyAccepted(true)
            setLegalDocumentOpen(null)
          }}
        />
      )}
    </div>
  )
}
