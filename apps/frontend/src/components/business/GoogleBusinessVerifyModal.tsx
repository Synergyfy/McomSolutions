import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Globe, Loader2, MapPin, Search, X } from 'lucide-react'
import { apiClient } from '../../services/api'

interface Props {
  open: boolean
  onClose: () => void
  onVerified: (result?: any) => void | Promise<void>
  defaultName?: string
  defaultPostcode?: string
  defaultPhone?: string
  defaultAddress?: string
  businessType?: string
  sectorId?: string
  categoryId?: string
  subCategoryId?: string
}

interface GooglePlace {
  placeId: string
  name: string
  address: string
  postcode: string
  phone: string
  website: string
}

function normalizePlaces(raw: any): GooglePlace[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.data)
      ? raw.data
      : Array.isArray(raw?.places)
        ? raw.places
        : Array.isArray(raw?.results)
          ? raw.results
          : []
  return list
    .map((place: any) => ({
      placeId: String(place.placeId || place.googlePlaceId || place.place_id || place.id || ''),
      name: String(place.name || place.displayName?.text || ''),
      address: String(place.formattedAddress || place.formatted_address || ''),
      postcode: String(place.postcode || ''),
      phone: String(place.businessPhone || place.internationalPhoneNumber || place.formatted_phone_number || ''),
      website: String(place.website || place.websiteUri || ''),
    }))
    .filter((place) => place.placeId && place.name)
}

export default function GoogleBusinessVerifyModal({
  open,
  onClose,
  onVerified,
  defaultName = '',
  defaultPostcode = '',
  defaultPhone = '',
  defaultAddress = '',
  businessType,
  sectorId,
  categoryId,
  subCategoryId,
}: Props) {
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<GooglePlace[]>([])
  const [searching, setSearching] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const handledRedirect = useRef(false)

  useEffect(() => {
    if (!open) return
    const initial = [defaultName, defaultPostcode].filter(Boolean).join(' ').trim()
    setQuery((current) => current || initial)
    setError(null)
  }, [open, defaultName, defaultPostcode])

  const completeVerification = async (input: {
    email?: string
    grant: string
    placeId: string
    place?: GooglePlace | null
  }) => {
    setCompleting(true)
    setError(null)
    try {
      // Attach the verified listing to the signed-in business. This endpoint
      // requires the current session and never creates users or swaps tokens.
      const res = await apiClient.post('/google-business/link', {
        grant: input.grant,
        googlePlaceId: input.placeId,
        businessName: input.place?.name || defaultName || undefined,
        businessPhone: input.place?.phone || defaultPhone || undefined,
        address: input.place?.address || defaultAddress || undefined,
        postcode: input.place?.postcode || defaultPostcode || undefined,
        businessType,
        sectorId,
        categoryId,
        subCategoryId,
      })
      const payload = res.data?.data ?? res.data
      setMessage('Google Business Profile verified and linked.')
      await onVerified(payload)
      setTimeout(() => {
        onClose()
      }, 900)
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(Array.isArray(raw) ? raw.join(', ') : raw || err?.message || 'Verification could not be completed.')
    } finally {
      setCompleting(false)
      setVerifying(false)
    }
  }

  // Handle same-tab redirect return from Google (?claim=success&grant=...).
  useEffect(() => {
    if (handledRedirect.current || typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    if (params.get('verifyGoogle') !== '1') return
    const claim = params.get('claim')
    if (!claim) return
    handledRedirect.current = true
    const grant = params.get('grant') || ''
    const email = params.get('email') || ''
    const placeId = params.get('placeId') || ''
    if (claim === 'success' && grant && placeId) {
      setVerifying(true)
      let storedPlace: GooglePlace | null = null
      try {
        const raw = sessionStorage.getItem('mcom_google_verify_pending')
        if (raw) storedPlace = (JSON.parse(raw)?.place ?? null) as GooglePlace | null
        sessionStorage.removeItem('mcom_google_verify_pending')
      } catch {
        storedPlace = null
      }
      void completeVerification({ email, grant, placeId, place: storedPlace })
    } else {
      setError('Google verification was cancelled or failed. Please try again.')
    }
    const clean = new URLSearchParams(window.location.search)
    ;['verifyGoogle', 'claim', 'grant', 'email', 'placeId'].forEach((key) => clean.delete(key))
    const next = `${window.location.pathname}${clean.toString() ? `?${clean.toString()}` : ''}`
    window.history.replaceState({}, '', next)
  }, [])

  const search = async () => {
    const trimmed = query.trim()
    if (!trimmed) {
      setError('Enter your business name and postcode to search.')
      return
    }
    setSearching(true)
    setError(null)
    setPlaces([])
    try {
      const res = await apiClient.get('/google/google-business', {
        params: { queryText: trimmed },
      })
      setPlaces(normalizePlaces(res.data?.data ?? res.data))
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(Array.isArray(raw) ? raw.join(', ') : raw || 'Could not search Google Business Profiles.')
    } finally {
      setSearching(false)
    }
  }

  const verifyPlace = async (place: GooglePlace) => {
    setVerifying(true)
    setError(null)
    try {
      const returnUrl = `${window.location.origin}${window.location.pathname}?verifyGoogle=1`
      const res = await apiClient.post('/claim/start', {
        placeId: place.placeId,
        returnUrl,
      })
      const authUrl = res.data?.data?.authUrl ?? res.data?.authUrl
      if (!authUrl) throw new Error('Could not start Google verification.')
      const popup = window.open(
        authUrl,
        'mcom-google-verify',
        'width=520,height=660,scrollbars=yes,resizable=yes',
      )
      if (!popup) {
        try {
          sessionStorage.setItem(
            'mcom_google_verify_pending',
            JSON.stringify({
              place: {
                ...place,
                name: place.name || defaultName,
                address: place.address || defaultAddress,
                postcode: place.postcode || defaultPostcode,
                phone: place.phone || defaultPhone,
              },
            }),
          )
        } catch {
          // ignore
        }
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

      await new Promise<void>((resolve) => {
        let settled = false
        const finish = () => {
          if (settled) return
          settled = true
          window.removeEventListener('message', onMessage)
          clearInterval(poll)
          resolve()
        }
        const onMessage = (event: MessageEvent) => {
          if (!allowedOrigins.includes(event.origin)) return
          if (event.data?.type !== 'GOOGLE_CLAIM_RESULT') return
          finish()
          try {
            if (!popup.closed) popup.close()
          } catch {
            // ignore
          }
          if (event.data?.success) {
            void completeVerification({
              email: String(event.data.email || ''),
              grant: String(event.data.grant || ''),
              placeId: String(event.data.placeId || place.placeId),
              place,
            })
          } else {
            setError('Google verification failed or was cancelled.')
            setVerifying(false)
          }
        }
        window.addEventListener('message', onMessage)
        const poll = setInterval(() => {
          if (popup.closed) {
            finish()
            setVerifying(false)
          }
        }, 500)
      })
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(Array.isArray(raw) ? raw.join(', ') : raw || err?.message || 'Could not start Google verification.')
      setVerifying(false)
    }
  }

  const busy = searching || verifying || completing
  const previewQuery = useMemo(() => query.trim(), [query])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-orange-600 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" /> Google Business Profile
            </p>
            <h3 className="text-xl font-bold text-gray-900 mt-0.5">Verify your business with Google</h3>
            <p className="text-xs text-gray-500 mt-1">
              Find your Google listing and confirm ownership with Google to link it to your CHS profile.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-gray-100">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>
        )}
        {message && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> {message}
          </div>
        )}

        <div className="flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !busy) void search()
            }}
            placeholder="Business name and postcode"
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
          />
          <button
            type="button"
            onClick={() => void search()}
            disabled={busy || !previewQuery}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold disabled:opacity-60"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search
          </button>
        </div>

        {verifying || completing ? (
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-6 text-center text-sm text-gray-600">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-orange-600" />
            {completing ? 'Linking your Google Business Profile…' : 'Waiting for Google verification…'}
          </div>
        ) : places.length > 0 ? (
          <div className="space-y-2">
            {places.map((place) => (
              <button
                key={place.placeId}
                type="button"
                disabled={busy}
                onClick={() => void verifyPlace(place)}
                className="w-full text-left rounded-xl border border-gray-200 hover:border-orange-400 p-3.5 transition-colors disabled:opacity-60"
              >
                <p className="text-sm font-bold text-gray-900">{place.name}</p>
                <p className="text-xs text-gray-500 flex items-start gap-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {place.address}
                </p>
                {place.phone && <p className="text-[11px] text-gray-400 mt-0.5">{place.phone}</p>}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-gray-400">
            Search for your listing above, then select it to verify ownership through Google.
          </p>
        )}
      </div>
    </div>
  )
}
