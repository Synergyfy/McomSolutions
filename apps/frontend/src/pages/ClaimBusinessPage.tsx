import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  MapPin,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import CHSLogo from '../components/CHSLogo'
import {
  businessNominationApi,
  type PublicBusinessNomination,
} from '../services/business-nomination/api'

function getStoredUser(): { role?: string; email?: string } | null {
  try {
    const raw = localStorage.getItem('business_user')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export default function ClaimBusinessPage() {
  const { claimToken = '' } = useParams<{ claimToken: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [nomination, setNomination] = useState<PublicBusinessNomination | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [confirmOwnership, setConfirmOwnership] = useState(false)
  const [phone, setPhone] = useState('')
  const [postcode, setPostcode] = useState('')
  const [website, setWebsite] = useState('')
  const [googleClaimGrant, setGoogleClaimGrant] = useState('')
  const [googleEmailVerified, setGoogleEmailVerified] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [verifyingGoogle, setVerifyingGoogle] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [claimedNextPath, setClaimedNextPath] = useState<string | null>(null)

  const authToken = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null
  const storedUser = typeof window !== 'undefined' ? getStoredUser() : null
  const isLoggedIn = Boolean(authToken)
  const isBusinessAccount = storedUser?.role === 'BUSINESS'

  useEffect(() => {
    const grantFromQuery = searchParams.get('grant')
    const emailFromQuery = searchParams.get('email')
    if (grantFromQuery) {
      setGoogleClaimGrant(grantFromQuery)
      if (emailFromQuery) setGoogleEmailVerified(emailFromQuery)
      setConfirmOwnership(true)
    }
  }, [searchParams])

  useEffect(() => {
    if (!claimToken) return
    let active = true
    setLoading(true)
    setLoadError(null)
    businessNominationApi
      .getPublicNomination(claimToken)
      .then((data) => {
        if (!active) return
        setNomination(data)
        setPhone(data.phone || '')
        setPostcode(data.postcode || '')
        setWebsite(data.website || '')
      })
      .catch((err: any) => {
        if (!active) return
        const msg = err?.response?.data?.message || 'Could not load this business nomination.'
        setLoadError(Array.isArray(msg) ? msg.join(', ') : msg)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [claimToken])

  const handleGoogleVerify = async () => {
    if (!nomination?.googlePlaceId) return
    setActionError(null)
    setVerifyingGoogle(true)
    try {
      const returnUrl = `${window.location.origin}/claim-business/${encodeURIComponent(claimToken)}`
      const { authUrl } = await businessNominationApi.startGoogleClaim(
        nomination.googlePlaceId,
        returnUrl,
      )
      const popup = window.open(
        authUrl,
        'mcom-google-claim',
        'width=520,height=640,scrollbars=yes,resizable=yes',
      )
      if (!popup) {
        window.location.href = authUrl
        return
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
      const onMessage = (event: MessageEvent) => {
        if (!allowedOrigins.includes(event.origin)) return
        if (event.data?.type !== 'GOOGLE_CLAIM_RESULT') return
        window.removeEventListener('message', onMessage)
        clearInterval(poll)
        try {
          if (!popup.closed) popup.close()
        } catch {
          // ignore
        }
        if (event.data.success) {
          if (event.data.grant) setGoogleClaimGrant(String(event.data.grant))
          if (event.data.email) setGoogleEmailVerified(String(event.data.email))
          setConfirmOwnership(true)
        } else {
          setActionError(event.data?.error || 'Google business verification failed.')
        }
        setVerifyingGoogle(false)
      }
      window.addEventListener('message', onMessage)
      const poll = setInterval(() => {
        if (popup.closed) {
          window.removeEventListener('message', onMessage)
          clearInterval(poll)
          setVerifyingGoogle(false)
        }
      }, 500)
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Google verification is not available right now.'
      setActionError(Array.isArray(msg) ? msg.join(', ') : msg)
      setVerifyingGoogle(false)
    }
  }

  const handleClaim = async (e: FormEvent) => {
    e.preventDefault()
    if (!confirmOwnership && !googleClaimGrant) {
      setActionError('Please confirm that you are authorised to claim this business.')
      return
    }
    setActionError(null)
    setSubmitting(true)
    try {
      const res = await businessNominationApi.claimNomination(claimToken, {
        confirmOwnership: true,
        googleClaimGrant: googleClaimGrant || undefined,
        phone: phone.trim() || undefined,
        postcode: postcode.trim() || undefined,
        website: website.trim() || undefined,
      })
      try {
        sessionStorage.removeItem('mcom_pending_claim_token')
      } catch {
        // ignore
      }
      setClaimedNextPath(res.nextPath || '/onboarding/route')
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Could not claim this business right now.'
      setActionError(Array.isArray(msg) ? msg.join(', ') : msg)
    } finally {
      setSubmitting(false)
    }
  }

  const rememberAndGo = (path: string) => {
    try {
      sessionStorage.setItem('mcom_pending_claim_token', claimToken)
    } catch {
      // ignore
    }
    navigate(path)
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-7 h-7 animate-spin text-orange-600" />
      </div>
    )
  }

  if (loadError || !nomination) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900">Nomination link unavailable</h1>
          <p className="text-sm text-slate-500">{loadError || 'This nomination could not be found.'}</p>
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold"
          >
            Back to Central Hub Solution
          </Link>
        </div>
      </div>
    )
  }

  const isOpen = nomination.status === 'AWAITING_OWNER_VERIFICATION'

  return (
    <div className="min-h-screen bg-gradient-to-b from-orange-50/60 via-white to-slate-50 flex items-center justify-center p-4 py-10">
      <div className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <CHSLogo variant="full" size="md" imageClassName="h-8" />
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
              isOpen
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : nomination.status === 'VERIFIED_CLAIMED'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            {isOpen ? <Clock className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            {isOpen
              ? 'Awaiting owner verification'
              : nomination.status.replaceAll('_', ' ')}
          </span>
        </div>

        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-orange-600">
            Business Nomination &amp; Ownership Claim
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">{nomination.businessName}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Nominated by <strong className="text-slate-800">{nomination.nominatedByName}</strong> to join Central Hub Solution.
          </p>
        </div>

        {/* Business record preview */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-sm text-slate-700">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Building2 className="w-4 h-4 text-orange-600 shrink-0" />
            <span>{nomination.businessName}</span>
            {nomination.category && (
              <span className="ml-auto text-xs font-medium text-slate-500 bg-white border border-slate-200 rounded-full px-2.5 py-0.5">
                {nomination.category}
              </span>
            )}
          </div>
          {(nomination.address || nomination.postcode) && (
            <div className="flex items-start gap-2 text-xs text-slate-600">
              <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
              <span>
                {[nomination.address, nomination.postcode].filter(Boolean).join(' • ')}
              </span>
            </div>
          )}
          {nomination.phone && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{nomination.phone}</span>
            </div>
          )}
          {nomination.website && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{nomination.website}</span>
            </div>
          )}
          {nomination.contactEmailMasked && (
            <p className="text-xs text-slate-500 pt-1">
              Invitation addressed to: <strong className="text-slate-700">{nomination.contactEmailMasked}</strong>
            </p>
          )}
        </div>

        {claimedNextPath ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-emerald-950">
                  Ownership verified &amp; business claimed
                </h2>
                <p className="text-xs text-emerald-800 mt-1">
                  <strong>{nomination.businessName}</strong> is now connected to your Central Hub Solution business account. Continue below to choose your route or finish setup.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(claimedNextPath, { replace: true })}
              className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              Continue onboarding <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : !isOpen ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 space-y-3">
            <p>
              {nomination.status === 'VERIFIED_CLAIMED'
                ? 'This business nomination has already been verified and claimed by its owner.'
                : nomination.status === 'EXPIRED'
                  ? 'This nomination link has expired. Please ask the nominator to resend the invitation.'
                  : 'This nomination is no longer active.'}
            </p>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-600 hover:underline"
            >
              Go to sign in <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : !isLoggedIn ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              To verify ownership and connect <strong>{nomination.businessName}</strong> to your account, sign in or create your Central Hub Solution business account first (using Google or email).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() =>
                  rememberAndGo(
                    `/getstarted/business?claimToken=${encodeURIComponent(claimToken)}`,
                  )
                }
                className="py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                Create business account <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  rememberAndGo(
                    `/login?redirect=${encodeURIComponent(`/claim-business/${claimToken}`)}`,
                  )
                }
                className="py-3 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                Sign in to existing account
              </button>
            </div>
          </div>
        ) : !isBusinessAccount ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
            <p className="text-sm font-semibold text-amber-950">
              Business account required to claim
            </p>
            <p className="text-xs text-amber-800">
              You are currently signed in as <strong>{storedUser?.email}</strong> ({storedUser?.role}). Please create or sign in with a Business account to verify and claim this business.
            </p>
            <button
              type="button"
              onClick={() =>
                rememberAndGo(
                  `/getstarted/business?claimToken=${encodeURIComponent(claimToken)}`,
                )
              }
              className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold"
            >
              Create business account
            </button>
          </div>
        ) : (
          <form onSubmit={handleClaim} className="space-y-4">
            {actionError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {actionError}
              </div>
            )}

            {nomination.googlePlaceId && (
              <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Google Business ownership verification (recommended)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Verify with the Google account that manages this Google Business Profile.
                    </p>
                  </div>
                  {googleClaimGrant ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" /> Verified
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGoogleVerify}
                      disabled={verifyingGoogle}
                      className="shrink-0 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
                    >
                      {verifyingGoogle && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Verify with Google
                    </button>
                  )}
                </div>
                {googleEmailVerified && (
                  <p className="text-[11px] text-emerald-700">
                    Verified Google account: <strong>{googleEmailVerified}</strong>
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  UK Postcode (optional)
                </label>
                <input
                  value={postcode}
                  onChange={(e) => setPostcode(e.target.value)}
                  placeholder="SW1A 1AA"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Business phone (optional)
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+44 ..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Website (optional)
              </label>
              <input
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmOwnership}
                onChange={(e) => setConfirmOwnership(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              <span className="text-xs text-slate-700">
                I confirm that I am the owner or authorised representative of{' '}
                <strong>{nomination.businessName}</strong> and want to connect this record to my Central Hub Solution account (<strong>{storedUser?.email}</strong>).
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UserCheck className="w-4 h-4" />
              )}
              Verify &amp; Claim Business
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
