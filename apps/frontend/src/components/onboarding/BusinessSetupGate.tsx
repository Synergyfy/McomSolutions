import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  ImagePlus,
  Loader2,
  MapPin,
  PenLine,
  Phone,
  Sparkles,
  Tag,
  Upload,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { useOnboardingState, useUpdateSetup } from '../../services/onboarding/hooks'
import type { UpdateSetupPayload } from '../../services/onboarding/types'
import {
  useGetCategoriesBySector,
  useGetSectors,
  useGetSubCategoriesByCategory,
} from '../../hooks/useCategoryData'
import { apiClient } from '../../services/api'
import { useLogout } from '../../services/auth/hooks'
import GoogleBusinessImportPanel, {
  type GoogleBusinessImportResult,
} from './GoogleBusinessImportPanel'
import GoogleLogo from './GoogleLogo'
import UkPostcodeAutocomplete, { type UkPostcodeSuggestion } from './UkPostcodeAutocomplete'
import BusinessHoursEditor from '../BusinessHoursEditor'
import ImageCropModal, { dataUrlToFile } from '../ImageCropModal'
import {
  parseBusinessHours,
  serializeBusinessHours,
  type BusinessHoursValue,
} from '../../lib/businessHours'
import {
  businessNominationApi,
  type BusinessNominationRecord,
} from '../../services/business-nomination/api'

interface Props {
  fullPage?: boolean
  onComplete?: () => void
}

const POSTCODE_RE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/

const FIELD_LABELS: Record<string, string> = {
  businessName: 'Business name',
  postcode: 'UK postcode',
  sectorId: 'Sector',
  categoryId: 'Category',
  subCategoryId: 'Sub-category',
  logoUrl: 'Logo',
  bannerUrl: 'Cover banner',
  phone: 'Phone',
  address: 'Address',
  website: 'Website',
  openingHours: 'Opening hours',
}

const INPUT_CLASS =
  'w-full h-12 px-4 rounded-xl border border-slate-200 bg-white text-base sm:h-11 sm:px-3.5 sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors'

const MOBILE_STEP_LABELS = ['Method', 'Details', 'Category', 'Branding', 'Location'] as const

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches,
  )
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 1023px)')
    const onChange = () => setIsMobile(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return isMobile
}

function FieldLabel({
  icon: Icon,
  children,
  required,
  imported,
  missing,
}: {
  icon?: typeof Building2
  children: ReactNode
  required?: boolean
  imported?: boolean
  missing?: boolean
}) {
  return (
    <label className="mb-2 flex flex-wrap items-center gap-1.5 text-[13px] font-bold text-slate-700 sm:mb-1.5 sm:text-xs">
      {Icon && <Icon className="h-3.5 w-3.5 text-orange-600" />}
      {children}
      {required && <span className="text-orange-600">*</span>}
      {imported && (
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
          From Google
        </span>
      )}
      {missing && (
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
          Missing — add it
        </span>
      )}
    </label>
  )
}

export default function BusinessSetupGate({ fullPage = false, onComplete }: Props) {
  const navigate = useNavigate()
  const logout = useLogout()
  const { data: stateRes, refetch } = useOnboardingState()
  const updateSetup = useUpdateSetup()
  const { data: sectors } = useGetSectors()
  const state = stateRes?.data

  const fileRef = useRef<HTMLInputElement>(null)
  const bannerFileRef = useRef<HTMLInputElement>(null)

  const [setupMode, setSetupMode] = useState<'choose' | 'google' | 'manual'>('choose')
  const [mobileStep, setMobileStep] = useState(1)
  const isMobile = useIsMobile()
  const [businessName, setBusinessName] = useState('')
  const [postcode, setPostcode] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [website, setWebsite] = useState('')
  const [hours, setHours] = useState<BusinessHoursValue>(() =>
    parseBusinessHours(null).value,
  )
  const [unparsedHoursRaw, setUnparsedHoursRaw] = useState<string | null>(null)
  const [hoursTouched, setHoursTouched] = useState(false)
  const lastSavedHoursRef = useRef<string | null>(null)
  const [sectorId, setSectorId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [subCategoryId, setSubCategoryId] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [bannerUrl, setBannerUrl] = useState('')
  const [googlePlaceId, setGooglePlaceId] = useState('')
  const [googleImport, setGoogleImport] = useState<{
    listingName: string
    importedFields: string[]
    missingFields: string[]
  } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadingBanner, setUploadingBanner] = useState(false)
  const [cropOpen, setCropOpen] = useState(false)
  const [cropSrc, setCropSrc] = useState('')
  const [cropTarget, setCropTarget] = useState<'logo' | 'banner'>('logo')
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [initialized, setInitialized] = useState(false)
  const [pendingClaims, setPendingClaims] = useState<BusinessNominationRecord[]>([])

  const { data: categories } = useGetCategoriesBySector(sectorId || undefined)
  const { data: subCategories } = useGetSubCategoriesByCategory(categoryId || undefined)
  const sectorList = Array.isArray(sectors) ? sectors : []
  const categoryList = Array.isArray(categories) ? categories : []
  const subCategoryList = Array.isArray(subCategories) ? subCategories : []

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
    const hasExistingData =
      !isUntouchedShell &&
      Boolean(
        state.profile.businessName ||
          state.profile.postcode ||
          state.profile.sectorId ||
          state.profile.categoryId,
      )
    setBusinessName(isUntouchedShell ? '' : state.profile.businessName || '')
    setPostcode(state.profile.postcode || '')
    setPhone(state.profile.phone || '')
    setAddress(state.profile.address || '')
    setWebsite(state.profile.website || '')
    const parsedHours = parseBusinessHours(state.profile.openingHours)
    setHours(parsedHours.value)
    setUnparsedHoursRaw(parsedHours.recognized ? null : state.profile.openingHours || null)
    lastSavedHoursRef.current = serializeBusinessHours(parsedHours.value)
    setSectorId(state.profile.sectorId || '')
    setCategoryId(state.profile.categoryId || '')
    setSubCategoryId(state.profile.subCategoryId || '')
    setLogoUrl(state.profile.logoUrl || '')
    setBannerUrl(state.profile.bannerUrl || '')
    setGooglePlaceId(state.profile.googlePlaceId || '')
    setSetupMode(hasExistingData ? 'manual' : 'choose')
    setMobileStep(hasExistingData ? 2 : 1)
    setInitialized(true)
  }, [state, initialized])

  // Bring mobile users back to the inline error banner when validation fails.
  useEffect(() => {
    if (!error) return
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [error])

  // Debounced auto-save for the structured opening-hours editor.
  useEffect(() => {
    if (!initialized || !hoursTouched) return
    const serialized = serializeBusinessHours(hours)
    if (serialized === lastSavedHoursRef.current) return
    const timer = setTimeout(() => {
      lastSavedHoursRef.current = serialized
      void updateSetup
        .mutateAsync({ finalize: false, openingHours: serialized })
        .catch(() => undefined)
    }, 800)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hours, initialized, hoursTouched])

  useEffect(() => {
    return () => {
      if (cropSrc) URL.revokeObjectURL(cropSrc)
    }
  }, [cropSrc])

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7FB]">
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

  const savePartial = async (payload: UpdateSetupPayload) => {
    const res = await updateSetup.mutateAsync({ finalize: false, ...payload })
    return res.data
  }

  const closeCrop = () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setCropSrc('')
    setPendingCropFile(null)
    setCropOpen(false)
  }

  const handleImageSelect = (file: File, target: 'logo' | 'banner') => {
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file (PNG, JPG, WebP, or SVG).')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image file size must be less than 5MB.')
      return
    }
    setError(null)
    // Animated GIFs and SVGs would lose animation/vector quality if rasterized by the cropper.
    if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
      void uploadImage(file, target)
      return
    }
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setPendingCropFile(file)
    setCropTarget(target)
    setCropSrc(URL.createObjectURL(file))
    setCropOpen(true)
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

  const applyGoogleImport = async (result: GoogleBusinessImportResult) => {
    const n = result.normalized
    if (n.businessName) setBusinessName(n.businessName)
    if (n.postcode) setPostcode(n.postcode)
    if (n.phone) setPhone(n.phone)
    if (n.address) setAddress(n.address)
    if (n.website) setWebsite(n.website)
    if (n.openingHours) {
      const parsedHours = parseBusinessHours(n.openingHours)
      setHours(parsedHours.value)
      setUnparsedHoursRaw(parsedHours.recognized ? null : n.openingHours)
      setHoursTouched(true)
      lastSavedHoursRef.current = n.openingHours
    }
    if (n.sectorId) setSectorId(n.sectorId)
    if (n.categoryId) setCategoryId(n.categoryId)
    if (n.subCategoryId) setSubCategoryId(n.subCategoryId)
    if (n.logoUrl) setLogoUrl(n.logoUrl)
    if (n.bannerUrl) setBannerUrl(n.bannerUrl)
    if (n.googlePlaceId || result.placeId) setGooglePlaceId(n.googlePlaceId || result.placeId)

    const allImportedFields = Object.keys(FIELD_LABELS).filter(
      (key) => !result.missingFields.includes(key) && (n as any)[key],
    )
    setGoogleImport({
      listingName: n.businessName || 'Google listing',
      importedFields: allImportedFields,
      missingFields: result.missingFields,
    })
    setMobileStep(2)
    setError(null)

    try {
      await savePartial({
        ...(n.businessName ? { businessName: n.businessName } : {}),
        ...(n.postcode ? { postcode: n.postcode } : {}),
        ...(n.phone ? { phone: n.phone } : {}),
        ...(n.address ? { address: n.address } : {}),
        ...(n.website ? { website: n.website } : {}),
        ...(n.openingHours ? { openingHours: n.openingHours } : {}),
        ...(n.sectorId ? { sectorId: n.sectorId } : {}),
        ...(n.categoryId ? { categoryId: n.categoryId } : {}),
        ...(n.subCategoryId ? { subCategoryId: n.subCategoryId } : {}),
        ...(n.logoUrl ? { logoUrl: n.logoUrl } : {}),
        ...(n.bannerUrl ? { bannerUrl: n.bannerUrl } : {}),
        ...(n.googlePlaceId || result.placeId
          ? { googlePlaceId: n.googlePlaceId || result.placeId }
          : {}),
      })
    } catch {
      // Imported values are still in the form and will be saved on finish.
    }
  }

  const goToMobileStep = (step: number) => {
    setError(null)
    setMobileStep(step)
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const handleMobileContinue = () => {
    setError(null)
    if (mobileStep === 2) {
      if (!businessName.trim()) {
        setError('Enter your business name.')
        return
      }
      if (website.trim()) {
        try {
          const parsed = new URL(website.trim())
          if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol')
        } catch {
          setError('Enter a valid website URL starting with http:// or https://.')
          return
        }
      }
      goToMobileStep(3)
      return
    }
    if (mobileStep === 3) {
      if (!sectorId) {
        setError('Choose your business sector.')
        return
      }
      if (!categoryId) {
        setError('Choose your business category.')
        return
      }
      if (!subCategoryId) {
        setError('Choose your business sub-category.')
        return
      }
      goToMobileStep(4)
      return
    }
    if (mobileStep === 4) {
      goToMobileStep(5)
      return
    }
    if (mobileStep === 5) {
      void handleFinish()
    }
  }

  const handleFinish = async () => {
    setError(null)
    if (!businessName.trim()) return setError('Enter your business name.')
    if (!POSTCODE_RE.test(postcode.trim().toUpperCase())) {
      return setError('Enter a valid UK postcode (e.g. SE15 3TR).')
    }
    if (!sectorId) return setError('Choose your business sector.')
    if (!categoryId) return setError('Choose your business category.')
    if (!subCategoryId) return setError('Choose your business sub-category.')
    if (website.trim()) {
      try {
        const parsed = new URL(website.trim())
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol')
      } catch {
        return setError('Enter a valid website URL starting with http:// or https://.')
      }
    }
    setSaving(true)
    try {
      const serializedOpeningHours = serializeBusinessHours(hours)
      lastSavedHoursRef.current = serializedOpeningHours
      const next = await savePartial({
        businessName: businessName.trim(),
        postcode: postcode.trim().toUpperCase(),
        sectorId,
        categoryId,
        subCategoryId,
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
        ...(website.trim() ? { website: website.trim() } : {}),
        ...(hoursTouched || state.profile.openingHours
          ? { openingHours: serializedOpeningHours }
          : {}),
        ...(googlePlaceId ? { googlePlaceId } : {}),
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
      setError(
        Array.isArray(raw)
          ? raw.join(', ')
          : raw || err?.message || 'Could not save your business setup.',
      )
    } finally {
      setSaving(false)
    }
  }

  const missingFromGoogle = new Set(googleImport?.missingFields ?? [])
  const importedFromGoogle = new Set(googleImport?.importedFields ?? [])
  const showForm = setupMode === 'manual' || Boolean(googleImport)
  const selectedSector = sectorList.find((s: any) => s.id === sectorId)
  const selectedCategory = categoryList.find((c: any) => c.id === categoryId)
  const selectedSubCategory = subCategoryList.find((sc: any) => sc.id === subCategoryId)

  const checklist = [
    {
      label: 'Business name & postcode',
      done: Boolean(businessName.trim() && POSTCODE_RE.test(postcode.trim().toUpperCase())),
    },
    {
      label: 'Contact details',
      done: Boolean(phone.trim() || website.trim() || address.trim()),
    },
    {
      label: 'Sector, category & sub-category',
      done: Boolean(sectorId && categoryId && subCategoryId),
    },
    {
      label: 'Logo & cover banner',
      done: Boolean(logoUrl && bannerUrl),
      optional: true,
    },
  ]
  const completedCount = checklist.filter((item) => item.done).length

  return (
    <div
      className={cn(
        fullPage
          ? 'min-h-screen bg-[#F6F7FB]'
          : 'fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6',
      )}
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn('mx-auto w-full', fullPage ? 'max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8' : 'max-w-5xl')}
      >
        <div
          className={cn(
            'rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5',
            isMobile && fullPage && 'flex min-h-[calc(100dvh-3rem)] flex-col',
          )}
        >
          {/* Header */}
          <div className="rounded-t-3xl border-b border-slate-100 bg-gradient-to-r from-orange-50 via-white to-white px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-orange-600">
                  Business setup
                </p>
                <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                  Let’s set up your business
                </h1>
                <p className="mt-1 max-w-2xl text-xs text-slate-500 sm:mt-1.5 sm:text-sm">
                  Verify with Google to import what’s already public, or enter your details
                  manually. Everything saves as you go.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void logout('/login')
                }}
                className="shrink-0 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                Sign out
              </button>
            </div>
            {isMobile && (
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                  <span>
                    Step {mobileStep} of 4 · {MOBILE_STEP_LABELS[mobileStep - 1]}
                  </span>
                  <span>{showForm ? 'In progress' : setupMode === 'google' ? 'Google search' : 'Choose method'}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-500 transition-all"
                    style={{ width: `${(mobileStep / 4) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div
            className={cn(
              'grid gap-6 px-4 pt-4 pb-28 sm:px-6 sm:pt-6 sm:pb-28 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-8 lg:p-8',
              isMobile && 'flex-1',
            )}
          >
            <div className="min-w-0 space-y-6">
              {pendingClaims.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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

              {/* Step 1 — Choose method */}
              {setupMode !== 'google' && (
                <section className={cn(isMobile && mobileStep !== 1 && 'hidden')}>
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-[11px] font-black text-orange-700">
                      1
                    </span>
                    <h2 className="text-sm font-bold text-slate-950">How would you like to add your business?</h2>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setSetupMode('google')}
                      className={cn(
                        'relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all',
                        setupMode === 'google'
                          ? 'border-orange-500 bg-orange-50/60 ring-2 ring-orange-500/15'
                          : 'border-slate-200 bg-white hover:border-orange-300 hover:bg-orange-50/30',
                      )}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm">
                        <GoogleLogo className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-950">
                            Is your business on Google?
                          </span>
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            Fastest
                          </span>
                        </span>
                        <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                          Search Google, select your listing and we’ll import and normalize its
                          details for you.
                        </span>
                      </span>
                      {setupMode === 'google' && (
                        <Check className="absolute right-3 top-3 h-4 w-4 text-orange-600" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSetupMode('manual')
                        setMobileStep(2)
                      }}
                      className={cn(
                        'relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all',
                        setupMode === 'manual'
                          ? 'border-orange-500 bg-orange-50/60 ring-2 ring-orange-500/15'
                          : 'border-slate-200 bg-white hover:border-orange-300 hover:bg-orange-50/30',
                      )}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                        <PenLine className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-slate-950">
                          Enter business info manually
                        </span>
                        <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                          Type your business details, location and category yourself.
                        </span>
                      </span>
                      {setupMode === 'manual' && (
                        <Check className="absolute right-3 top-3 h-4 w-4 text-orange-600" />
                      )}
                    </button>
                  </div>
                </section>
              )}

              {setupMode === 'google' && (
                <div className={cn(isMobile && mobileStep !== 1 && 'hidden')}>
                  <GoogleBusinessImportPanel
                    defaultQuery={[businessName, postcode].filter(Boolean).join(' ').trim()}
                    onImported={applyGoogleImport}
                    onBack={() => {
                      setSetupMode('choose')
                      setMobileStep(1)
                      setError(null)
                    }}
                    onSwitchManual={() => {
                      setSetupMode('manual')
                      setMobileStep(2)
                    }}
                  />
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              {googleImport && (
                <div
                  className={cn(
                    'rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4',
                    isMobile && mobileStep < 2 && 'hidden',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <p className="text-xs font-bold text-emerald-900">
                          {googleImport.listingName} imported from Google
                        </p>
                        <p className="mt-0.5 text-[11px] text-emerald-800">
                          We filled in everything Google gave us. Review it below and add anything missing.
                        </p>
                      </div>
                    </div>
                  </div>
                  {googleImport.missingFields.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-amber-800">Still needed:</span>
                      {googleImport.missingFields.map((field) => (
                        <span
                          key={field}
                          className="rounded-full border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-800"
                        >
                          {FIELD_LABELS[field] ?? field}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {showForm && (
                <div className="space-y-6">
                  {/* Step 2 — Details */}
                  <section className={cn(isMobile && mobileStep !== 2 && 'hidden')}>
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-[11px] font-black text-orange-700">
                        2
                      </span>
                      <div>
                        <h2 className="text-sm font-bold text-slate-950">Business details</h2>
                        <p className="text-[11px] text-slate-500">
                          Fields marked * are required to finish setup.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <FieldLabel
                          icon={Building2}
                          required
                          imported={importedFromGoogle.has('businessName')}
                        >
                          Business name
                        </FieldLabel>
                        <input
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          onBlur={() => {
                            if (businessName.trim().length >= 2) {
                              void savePartial({ businessName: businessName.trim() }).catch(() => undefined)
                            }
                          }}
                          placeholder="e.g. Walkthrough Bakery"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <FieldLabel
                          icon={Phone}
                          imported={importedFromGoogle.has('phone')}
                          missing={Boolean(googleImport?.missingFields.includes('phone'))}
                        >
                          Phone number
                        </FieldLabel>
                        <input
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          onBlur={() => {
                            if (phone.trim()) {
                              void savePartial({ phone: phone.trim() }).catch(() => undefined)
                            }
                          }}
                          placeholder="+44 20 7946 0000"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div>
                        <FieldLabel
                          icon={Globe}
                          imported={importedFromGoogle.has('website')}
                          missing={Boolean(googleImport?.missingFields.includes('website'))}
                        >
                          Website
                        </FieldLabel>
                        <input
                          value={website}
                          onChange={(e) => setWebsite(e.target.value)}
                          onBlur={() => {
                            if (website.trim()) {
                              void savePartial({ website: website.trim() }).catch(() => undefined)
                            }
                          }}
                          placeholder="https://example.com"
                          className={INPUT_CLASS}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <FieldLabel
                          icon={Clock}
                          imported={importedFromGoogle.has('openingHours')}
                          missing={Boolean(googleImport?.missingFields.includes('openingHours'))}
                        >
                          Opening hours
                        </FieldLabel>
                        <BusinessHoursEditor
                          value={hours}
                          unparsedRaw={unparsedHoursRaw}
                          onChange={(next) => {
                            setHours(next)
                            setHoursTouched(true)
                          }}
                        />
                      </div>
                    </div>
                  </section>

                  {/* Classification */}
                  <section className={cn(isMobile && mobileStep !== 3 && 'hidden')}>
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-[11px] font-black text-orange-700">
                        3
                      </span>
                      <div>
                        <h2 className="text-sm font-bold text-slate-950">Classification</h2>
                        <p className="text-[11px] text-slate-500">
                          We’ll use your Google listing’s category when it maps to our catalog —
                          otherwise pick from the dropdowns.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <FieldLabel
                          icon={Tag}
                          required
                          imported={importedFromGoogle.has('sectorId')}
                        >
                          Business sector
                        </FieldLabel>
                        <select
                          value={sectorId}
                          onChange={(e) => {
                            const next = e.target.value
                            setSectorId(next)
                            setCategoryId('')
                            setSubCategoryId('')
                            if (next) {
                              void savePartial({
                                sectorId: next,
                                categoryId: '',
                                subCategoryId: '',
                              }).catch(() => undefined)
                            }
                          }}
                          className={INPUT_CLASS}
                        >
                          <option value="">Select sector…</option>
                          {sectorList.map((sector: any) => (
                            <option key={sector.id} value={sector.id}>
                              {sector.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <FieldLabel
                          icon={Sparkles}
                          required
                          imported={importedFromGoogle.has('categoryId')}
                        >
                          Category
                        </FieldLabel>
                        <select
                          value={categoryId}
                          disabled={!sectorId}
                          onChange={(e) => {
                            const next = e.target.value
                            setCategoryId(next)
                            setSubCategoryId('')
                            void savePartial({
                              categoryId: next,
                              subCategoryId: '',
                            }).catch(() => undefined)
                          }}
                          className={cn(INPUT_CLASS, 'disabled:bg-slate-50 disabled:text-slate-400')}
                        >
                          <option value="">
                            {sectorId ? 'Select category…' : 'Choose a sector first'}
                          </option>
                          {categoryList.map((category: any) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <FieldLabel
                          icon={Sparkles}
                          required
                          imported={importedFromGoogle.has('subCategoryId')}
                        >
                          Sub-category
                        </FieldLabel>
                        <select
                          value={subCategoryId}
                          disabled={!categoryId}
                          onChange={(e) => {
                            const next = e.target.value
                            setSubCategoryId(next)
                            if (next) {
                              void savePartial({ subCategoryId: next }).catch(() => undefined)
                            }
                          }}
                          className={cn(INPUT_CLASS, 'disabled:bg-slate-50 disabled:text-slate-400')}
                        >
                          <option value="">
                            {categoryId ? 'Select sub-category…' : 'Choose a category first'}
                          </option>
                          {subCategoryList.map((sub: any) => (
                            <option key={sub.id} value={sub.id}>
                              {sub.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </section>

                  {/* Branding */}
                  <section className={cn(isMobile && mobileStep !== 4 && 'hidden')}>
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-[11px] font-black text-orange-700">
                        4
                      </span>
                      <div>
                        <h2 className="text-sm font-bold text-slate-950">Branding</h2>
                        <p className="text-[11px] text-slate-500">
                          Optional — add a logo and cover banner so your storefront stands out.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-4">
                        <FieldLabel
                          icon={ImagePlus}
                          missing={Boolean(googleImport?.missingFields.includes('logoUrl'))}
                        >
                          Logo <span className="font-normal text-slate-400">(optional)</span>
                        </FieldLabel>
                        <input
                          ref={fileRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (file) handleImageSelect(file, 'logo')
                          }}
                        />
                        <div className="flex items-center gap-3">
                          {logoUrl && (
                            <img
                              src={logoUrl}
                              alt="Logo preview"
                              className="h-12 w-12 rounded-xl border border-slate-200 bg-white object-cover"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => fileRef.current?.click()}
                            disabled={uploading}
                            className="inline-flex h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 active:scale-[0.98] sm:h-10"
                          >
                            {uploading ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Upload className="h-4 w-4" />
                            )}
                            {uploading ? 'Uploading…' : logoUrl ? 'Replace logo' : 'Upload logo'}
                          </button>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-4">
                        <FieldLabel
                          icon={ImagePlus}
                          missing={Boolean(googleImport?.missingFields.includes('bannerUrl'))}
                        >
                          Cover banner <span className="font-normal text-slate-400">(optional)</span>
                        </FieldLabel>
                        <input
                          ref={bannerFileRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (file) handleImageSelect(file, 'banner')
                          }}
                        />
                        <div className="flex items-center gap-3">
                          {bannerUrl && (
                            <img
                              src={bannerUrl}
                              alt="Banner preview"
                              className="h-12 w-20 rounded-xl border border-slate-200 bg-white object-cover"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => bannerFileRef.current?.click()}
                            disabled={uploadingBanner}
                            className="inline-flex h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 active:scale-[0.98] sm:h-10"
                          >
                            {uploadingBanner ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Upload className="h-4 w-4" />
                            )}
                            {uploadingBanner
                              ? 'Uploading…'
                              : bannerUrl
                                ? 'Replace banner'
                                : 'Upload banner'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Step 5 — Location (Last Step, UK Postcode Autocomplete) */}
                  <section className={cn(isMobile && mobileStep !== 5 && 'hidden')}>
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-[11px] font-black text-orange-700">
                        5
                      </span>
                      <div>
                        <h2 className="text-sm font-bold text-slate-950">Business location</h2>
                        <p className="text-[11px] text-slate-500">
                          Start typing your UK postcode to get live suggestions and auto-fill your
                          area. Only UK postcodes are accepted.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      <div>
                        <FieldLabel
                          icon={MapPin}
                          required
                          imported={importedFromGoogle.has('postcode')}
                        >
                          UK postcode
                        </FieldLabel>
                        <UkPostcodeAutocomplete
                          value={postcode}
                          onChange={(next) => setPostcode(next)}
                          onSelectSuggestion={(suggestion: UkPostcodeSuggestion) => {
                            setPostcode(suggestion.postcode)
                            const nextAddress = suggestion.suggestedAddress
                            setAddress(nextAddress)
                            void savePartial({
                              postcode: suggestion.postcode,
                              address: nextAddress,
                            }).catch(() => undefined)
                          }}
                          onBlurValid={(validCode) => {
                            void savePartial({ postcode: validCode }).catch(() => undefined)
                          }}
                        />
                        <p className="mt-1.5 text-[11px] text-slate-400">
                          UK postcodes only (e.g. SW1A 1AA). Used to place your business in its
                          local area and Local Mall.
                        </p>
                      </div>

                      <div>
                        <FieldLabel
                          icon={MapPin}
                          imported={importedFromGoogle.has('address')}
                          missing={Boolean(googleImport?.missingFields.includes('address'))}
                        >
                          Business address
                        </FieldLabel>
                        <input
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          onBlur={() => {
                            if (address.trim()) {
                              void savePartial({ address: address.trim() }).catch(() => undefined)
                            }
                          }}
                          placeholder="e.g. 66 Pall Mall, London, SW1A 1AB"
                          className={INPUT_CLASS}
                        />
                        <p className="mt-1 text-[11px] text-slate-400">
                          Auto-filled when you pick a postcode above — add your street or building
                          number if needed.
                        </p>
                      </div>
                    </div>
                  </section>
                </div>
              )}
            </div>

            {/* Side panel — desktop */}
            <aside className="hidden lg:block">
              <div className="sticky top-6 space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Setup progress
                    </h3>
                    <span className="text-[11px] font-bold text-slate-500">
                      {completedCount}/{checklist.length}
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-500 transition-all"
                      style={{ width: `${(completedCount / checklist.length) * 100}%` }}
                    />
                  </div>
                  <ul className="mt-3 space-y-2.5">
                    {checklist.map((item) => (
                      <li key={item.label} className="flex items-start gap-2 text-xs">
                        <span
                          className={cn(
                            'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                            item.done
                              ? 'border-emerald-500 bg-emerald-500 text-white'
                              : 'border-slate-300 bg-white text-transparent',
                          )}
                        >
                          <Check className="h-2.5 w-2.5" />
                        </span>
                        <span className={item.done ? 'font-semibold text-slate-800' : 'text-slate-500'}>
                          {item.label}
                          {item.optional && <span className="text-slate-400"> (optional)</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Live preview
                  </p>
                  <div className="mt-3 overflow-hidden rounded-xl border border-slate-200">
                    <div className="relative h-20 bg-gradient-to-r from-orange-100 via-amber-50 to-orange-100">
                      {bannerUrl && (
                        <img src={bannerUrl} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="relative px-3 pb-3 pt-6">
                      <div className="absolute -top-5 left-3 flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border-2 border-white bg-orange-600 text-xs font-black text-white shadow">
                        {logoUrl ? (
                          <img src={logoUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          (businessName.trim().slice(0, 2) || 'CH').toUpperCase()
                        )}
                      </div>
                      <p className="truncate text-sm font-bold text-slate-900">
                        {businessName.trim() || 'Your business name'}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {[selectedSubCategory?.name || selectedCategory?.name, selectedSector?.name]
                          .filter(Boolean)
                          .join(' · ') || 'Category appears here'}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-slate-400">
                        {postcode.trim() || 'UK postcode'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>

          {/* Footer actions */}
          <div
            className={cn(
              'z-50 flex items-center gap-2 border-t border-slate-100 bg-white/95 px-4 pt-3 backdrop-blur sm:px-6 lg:px-8',
              isMobile
                ? 'fixed inset-x-0 bottom-0 shadow-[0_-8px_24px_rgba(15,23,42,0.08)]'
                : 'sticky bottom-0 rounded-b-3xl',
            )}
            style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
          >
            <div className="hidden flex-1 text-xs text-slate-500 lg:block">
              {showForm
                ? 'Your progress saves automatically as you go.'
                : setupMode === 'google'
                  ? 'Search Google to find your business, or go back.'
                  : 'Choose how you want to add your business to continue.'}
            </div>
            {isMobile && showForm && mobileStep >= 2 && (
              <button
                type="button"
                onClick={() => goToMobileStep(mobileStep - 1)}
                className="inline-flex h-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 active:scale-[0.98]"
              >
                Back
              </button>
            )}
            {showForm ? (
              isMobile && mobileStep < 5 ? (
                <button
                  type="button"
                  onClick={handleMobileContinue}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 text-sm font-bold text-white hover:bg-orange-700 active:scale-[0.98]"
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinish}
                  disabled={saving || updateSetup.isPending}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60 active:scale-[0.98] lg:flex-none"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  Finish setup
                </button>
              )
            ) : (
              <span className="flex-1 text-center text-xs text-slate-400 lg:text-right">
                {setupMode === 'google'
                  ? 'Search Google to find your business.'
                  : 'Pick an option above to get started'}
              </span>
            )}
          </div>
        </div>
      </motion.div>

      <ImageCropModal
        open={cropOpen}
        imageSrc={cropSrc}
        aspect={cropTarget === 'logo' ? 1 : 16 / 6}
        title={cropTarget === 'logo' ? 'Crop business logo' : 'Crop cover banner'}
        onCancel={closeCrop}
        onSkip={() => {
          const file = pendingCropFile
          const target = cropTarget
          closeCrop()
          if (file) void uploadImage(file, target)
        }}
        onApply={(dataUrl) => {
          const file = dataUrlToFile(dataUrl)
          const target = cropTarget
          closeCrop()
          void uploadImage(file, target)
        }}
      />
    </div>
  )
}
