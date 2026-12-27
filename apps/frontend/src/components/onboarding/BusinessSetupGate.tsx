import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRight, Building2, Check, ImagePlus, Loader2, MapPin, Tag, Upload } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useOnboardingState, useUpdateSetup } from '../../services/onboarding/hooks'
import { useGetSectors } from '../../hooks/useCategoryData'
import { apiClient } from '../../services/api'
import { useLogout } from '../../services/auth/hooks'
import GoogleBusinessVerifyModal from '../business/GoogleBusinessVerifyModal'
import {
  businessNominationApi,
  type BusinessNominationRecord,
} from '../../services/business-nomination/api'

interface Props {
  fullPage?: boolean
  onComplete?: () => void
}

const POSTCODE_RE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/

export default function BusinessSetupGate({ fullPage = false, onComplete }: Props) {
  const navigate = useNavigate()
  const logout = useLogout()
  const { data: stateRes, refetch } = useOnboardingState()
  const updateSetup = useUpdateSetup()
  const { data: sectors } = useGetSectors()
  const state = stateRes?.data
  const fileRef = useRef<HTMLInputElement>(null)
  const bannerFileRef = useRef<HTMLInputElement>(null)
  const [businessName, setBusinessName] = useState('')
  const [postcode, setPostcode] = useState('')
  const [showGoogleVerify, setShowGoogleVerify] = useState(false)
  const [googleVerified, setGoogleVerified] = useState(false)
  const [sectorId, setSectorId] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [bannerUrl, setBannerUrl] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadingBanner, setUploadingBanner] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [initialized, setInitialized] = useState(false)
  const [pendingClaims, setPendingClaims] = useState<BusinessNominationRecord[]>([])

  useEffect(() => {
    let active = true
    businessNominationApi
      .listPendingForMe()
      .then((rows) => {
        if (active) setPendingClaims(rows)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!state || initialized) return
    // Brand-new shell profiles carry businessType === 'pending' with a derived
    // placeholder name; once the user saves a business name, businessType
    // moves to 'setup_in_progress' so resuming setup preserves what they typed.
    const isUntouchedShell =
      !state.profile.profileSetupCompleted && state.profile.businessType === 'pending'
    setBusinessName(isUntouchedShell ? '' : state.profile.businessName || '')
    setPostcode(state.profile.postcode || '')
    setSectorId(state.profile.sectorId || '')
    setLogoUrl(state.profile.logoUrl || '')
    setBannerUrl(state.profile.bannerUrl || '')
    setInitialized(true)
  }, [state, initialized])

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
      </div>
    )
  }

  if (state.profile.profileSetupCompleted && state.stage === 'DASHBOARD') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white p-4">
        <div className="text-center space-y-3">
          <Check className="w-10 h-10 text-emerald-600 mx-auto" />
          <h2 className="text-xl font-bold text-gray-900">Your business is set up</h2>
          <button
            onClick={() => {
              onComplete?.()
              navigate('/dashboard', { replace: true })
            }}
            className="px-5 py-2.5 rounded-xl bg-orange-600 text-white font-bold text-sm"
          >
            Go to dashboard
          </button>
        </div>
      </div>
    )
  }

  if (state.stage === 'ACCOUNT_ONLY' || state.stage === 'ROUTE_PAYMENT_PENDING') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white p-4">
        <div className="max-w-md w-full text-center rounded-3xl border border-gray-100 bg-white p-8 shadow-xl space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
            <Building2 className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">Finish choosing your plan first</h2>
            <p className="text-sm text-gray-500 mt-1.5">
              Business setup unlocks as soon as your chosen plan or trial is active.
            </p>
          </div>
          <button
            onClick={() => navigate('/onboarding/route', { replace: true })}
            className="w-full py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
          >
            Continue to plan selection <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    )
  }

  const uploadImage = async (file: File, target: 'logo' | 'banner') => {
    const setBusy = target === 'logo' ? setUploading : setUploadingBanner
    setBusy(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await apiClient.post('/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      const payload = res.data?.data ?? res.data
      const url = payload?.url ?? payload?.secure_url ?? payload?.fileUrl ?? payload?.data?.url
      if (!url) throw new Error('Upload did not return a URL')
      const cleanUrl = String(url)
      if (target === 'logo') {
        setLogoUrl(cleanUrl)
        void savePartial({ logoUrl: cleanUrl }).catch(() => undefined)
      } else {
        setBannerUrl(cleanUrl)
        void savePartial({ bannerUrl: cleanUrl }).catch(() => undefined)
      }
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          `Could not upload the ${target}.`,
      )
    } finally {
      setBusy(false)
      if (target === 'logo' && fileRef.current) fileRef.current.value = ''
      if (target === 'banner' && bannerFileRef.current) bannerFileRef.current.value = ''
    }
  }

  const savePartial = async (payload: {
    businessName?: string
    postcode?: string
    sectorId?: string
    logoUrl?: string
    bannerUrl?: string
    finalize?: boolean
  }) => {
    const res = await updateSetup.mutateAsync({ finalize: false, ...payload })
    return res.data
  }

  const handleFinish = async () => {
    setError(null)
    if (!businessName.trim()) return setError('Enter your business name.')
    if (!POSTCODE_RE.test(postcode.trim().toUpperCase())) {
      return setError('Enter a valid UK postcode (e.g. SE15 3TR).')
    }
    if (!sectorId) return setError('Choose your business sector.')
    setSaving(true)
    try {
      const next = await savePartial({
        businessName: businessName.trim(),
        postcode: postcode.trim().toUpperCase(),
        sectorId,
        ...(logoUrl ? { logoUrl } : {}),
        ...(bannerUrl ? { bannerUrl } : {}),
        finalize: true,
      })
      await refetch()
      if (next?.stage === 'DASHBOARD' || next?.profile?.profileSetupCompleted) {
        onComplete?.()
        navigate('/dashboard', { replace: true })
      } else {
        setError('Your setup was saved, but it could not be completed yet. Please check your plan status.')
      }
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(Array.isArray(raw) ? raw.join(', ') : raw || err?.message || 'Could not save your business setup.')
    } finally {
      setSaving(false)
    }
  }

  const missing = new Set(state.profile.missingSetupFields || [])
  void missing

  return (
    <div className={cn(fullPage ? 'min-h-screen bg-white py-10 px-4' : 'fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto')}>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          'w-full max-w-xl rounded-3xl border border-gray-100 bg-white p-6 sm:p-8 shadow-2xl',
          fullPage && 'mx-auto',
        )}
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-orange-600">Business setup</p>
        <h2 className="text-2xl font-bold tracking-tight text-slate-950 mt-1">Let’s set up your Business</h2>
        <p className="text-sm text-gray-500 mt-1.5">
          We only need a few essentials now. You can add the rest from your profile later — your progress saves as you go.
        </p>

        {pendingClaims.length > 0 && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-amber-900">
              <p className="font-bold">
                {pendingClaims[0].businessName} has been nominated for you to claim
              </p>
              <p className="text-amber-800 mt-0.5">
                Verify ownership to pre-fill your business details and connect the nominated record.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                navigate(`/claim-business/${encodeURIComponent(pendingClaims[0].claimToken)}`)
              }
              className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-900 hover:bg-amber-950 text-white text-xs font-bold inline-flex items-center gap-1"
            >
              Review &amp; claim <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {googleVerified ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
            Google Business Profile verified and linked.
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowGoogleVerify(true)}
            className="mt-4 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold"
          >
            <Check className="w-3.5 h-3.5" /> Verify with Google Business Profile
          </button>
        )}

        <div className="mt-6 space-y-5">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mb-1.5">
              <Building2 className="w-3.5 h-3.5 text-orange-600" /> Business name *
            </label>
            <input
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              onBlur={() => {
                if (businessName.trim().length >= 2) {
                  void savePartial({ businessName: businessName.trim() }).catch(() => undefined)
                }
              }}
              placeholder="e.g. Toby Baba Bakery"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mb-1.5">
              <MapPin className="w-3.5 h-3.5 text-orange-600" /> UK postcode *
            </label>
            <input
              value={postcode}
              onChange={(e) => setPostcode(e.target.value.toUpperCase())}
              onBlur={() => {
                if (POSTCODE_RE.test(postcode.trim().toUpperCase())) {
                  void savePartial({ postcode: postcode.trim().toUpperCase() }).catch(() => undefined)
                }
              }}
              placeholder="SE15 3TR"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              We use this to place your business in its local area and Local Mall.
            </p>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mb-1.5">
              <Tag className="w-3.5 h-3.5 text-orange-600" /> Business sector *
            </label>
            <select
              value={sectorId}
              onChange={(e) => {
                setSectorId(e.target.value)
                if (e.target.value) {
                  void savePartial({ sectorId: e.target.value }).catch(() => undefined)
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
            >
              <option value="">Select your sector…</option>
              {(Array.isArray(sectors) ? sectors : []).map((sector: any) => (
                <option key={sector.id} value={sector.id}>
                  {sector.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mb-1.5">
                <ImagePlus className="w-3.5 h-3.5 text-orange-600" /> Logo <span className="font-normal text-gray-400">(optional)</span>
              </label>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void uploadImage(file, 'logo')
                }}
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-gray-300 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700"
                >
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploading ? 'Uploading…' : logoUrl ? 'Replace logo' : 'Upload logo'}
                </button>
                {logoUrl && <img src={logoUrl} alt="Logo preview" className="w-11 h-11 rounded-xl object-cover border border-gray-200" />}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mb-1.5">
                <ImagePlus className="w-3.5 h-3.5 text-orange-600" /> Cover banner <span className="font-normal text-gray-400">(optional)</span>
              </label>
              <input
                ref={bannerFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void uploadImage(file, 'banner')
                }}
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => bannerFileRef.current?.click()}
                  disabled={uploadingBanner}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-gray-300 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700"
                >
                  {uploadingBanner ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {uploadingBanner ? 'Uploading…' : bannerUrl ? 'Replace banner' : 'Upload banner'}
                </button>
                {bannerUrl && <img src={bannerUrl} alt="Banner preview" className="w-16 h-11 rounded-xl object-cover border border-gray-200" />}
              </div>
            </div>
          </div>
        </div>

        <GoogleBusinessVerifyModal
          open={showGoogleVerify}
          onClose={() => setShowGoogleVerify(false)}
          onVerified={async (result) => {
            setGoogleVerified(true)
            const listing = result?.listing ?? result?.businessProfile ?? result
            if (listing?.businessName) setBusinessName(String(listing.businessName))
            if (listing?.postcode) setPostcode(String(listing.postcode))
            if (listing?.logoUrl) setLogoUrl(String(listing.logoUrl))
            if (listing?.bannerUrl) setBannerUrl(String(listing.bannerUrl))
            await refetch()
          }}
          defaultName={businessName}
          defaultPostcode={postcode}
        />

        <div className="mt-7 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              void logout('/login')
            }}
            className="text-xs font-semibold text-gray-500 hover:text-gray-800"
          >
            Sign out
          </button>
          <button
            type="button"
            onClick={handleFinish}
            disabled={saving || updateSetup.isPending}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Finish setup
          </button>
        </div>
      </motion.div>
    </div>
  )
}
