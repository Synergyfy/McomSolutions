import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MapPin,
  Phone,
  Search,
} from 'lucide-react'
import { apiClient } from '../../services/api'
import { cn } from '../../lib/utils'
import GoogleLogo from './GoogleLogo'

export interface NormalizedGoogleListing {
  businessName: string
  postcode: string | null
  address: string
  phone: string
  website: string
  openingHours: string
  googlePlaceId: string
  googleCategoryId: string | null
  sectorId: string | null
  sectorName: string | null
  categoryId: string | null
  categoryName: string | null
  subCategoryId: string | null
  subCategoryName: string | null
  logoUrl: string | null
  bannerUrl: string | null
  photos: string[]
}

export interface GoogleBusinessImportResult {
  source: 'google'
  placeId: string
  normalized: NormalizedGoogleListing
  missingFields: string[]
  googleTypes: string[]
}

interface GooglePlace {
  placeId: string
  name: string
  address: string
  postcode: string
  phone: string
  website: string
  thumbImg?: string
}

interface Props {
  defaultQuery?: string
  onImported: (result: GoogleBusinessImportResult) => void | Promise<void>
  onSwitchManual?: () => void
  onBack?: () => void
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
      placeId: String(
        place.placeId || place.googlePlaceId || place.place_id || place.id || '',
      ),
      name: String(place.name || place.displayName?.text || ''),
      address: String(place.formattedAddress || place.formatted_address || ''),
      postcode: String(place.postcode || ''),
      phone: String(
        place.businessPhone ||
          place.internationalPhoneNumber ||
          place.formatted_phone_number ||
          '',
      ),
      website: String(place.website || place.websiteUri || ''),
      thumbImg: String(place.thumbImg || ''),
    }))
    .filter((place) => place.placeId && place.name)
}

export default function GoogleBusinessImportPanel({
  defaultQuery = '',
  onImported,
  onSwitchManual,
  onBack,
}: Props) {
  const [query, setQuery] = useState(defaultQuery)
  const [places, setPlaces] = useState<GooglePlace[]>([])
  const [searching, setSearching] = useState(false)
  const [validatingId, setValidatingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [searched, setSearched] = useState(false)
  const [imported, setImported] = useState<{ name: string; address: string } | null>(null)

  const search = async () => {
    const trimmed = query.trim()
    if (!trimmed) {
      setError('Enter your business name or postcode to search Google.')
      return
    }
    setSearching(true)
    setError(null)
    setImported(null)
    setPlaces([])
    try {
      const res = await apiClient.get('/google/google-business', {
        params: { queryText: trimmed },
      })
      const raw = res.data?.data ?? res.data
      setPlaces(normalizePlaces(raw))
      setSearched(true)
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(
        Array.isArray(raw)
          ? raw.join(', ')
          : raw || 'Could not search Google Business Profiles. Please try again.',
      )
    } finally {
      setSearching(false)
    }
  }

  const selectPlace = async (place: GooglePlace) => {
    setValidatingId(place.placeId)
    setError(null)
    try {
      const res = await apiClient.post('/google-business/normalize', {
        placeId: place.placeId,
      })
      const result: GoogleBusinessImportResult = res.data?.data ?? res.data
      if (!result?.normalized) {
        throw new Error('Google listing could not be validated.')
      }
      setImported({
        name: result.normalized.businessName || place.name,
        address: result.normalized.address || place.address,
      })
      await onImported(result)
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(
        Array.isArray(raw)
          ? raw.join(', ')
          : raw || err?.message || 'Could not validate this Google Business listing.',
      )
    } finally {
      setValidatingId(null)
    }
  }

  const busy = searching || Boolean(validatingId)

  return (
    <section className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50/70 via-white to-white p-4 sm:p-5">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 active:scale-[0.98] sm:min-h-10"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm">
            <GoogleLogo className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-950">Find your business on Google</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Search for your listing, select the correct one, and we’ll import what Google
              already has. You only need to fill in what’s missing.
            </p>
          </div>
        </div>
        {onSwitchManual && (
          <button
            type="button"
            onClick={onSwitchManual}
            className="inline-flex min-h-11 shrink-0 items-center self-start text-xs font-bold text-slate-500 hover:text-orange-600 sm:min-h-10 sm:pt-1"
          >
            Enter manually instead
          </button>
        )}
      </div>

      {imported ? (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="text-xs font-bold text-emerald-900">
                Imported from Google: {imported.name}
              </p>
              {imported.address && (
                <p className="mt-0.5 text-[11px] text-emerald-700">{imported.address}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setImported(null)
              setSearched(false)
              setPlaces([])
            }}
            className="shrink-0 self-start rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 sm:self-auto"
          >
            Search another listing
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !busy) {
                    e.preventDefault()
                    void search()
                  }
                }}
                placeholder="Business name or postcode"
                className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:h-11 sm:text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => void search()}
              disabled={busy || !query.trim()}
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60 sm:h-11"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Search Google
            </button>
          </div>

          {error && (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {busy && validatingId && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-700">
              <Loader2 className="h-4 w-4 animate-spin" />
              Validating listing and normalizing details for your profile…
            </div>
          )}

          {places.length > 0 && (
            <ul className="mt-3 max-h-[45vh] space-y-2 overflow-y-auto pr-0.5 sm:max-h-none sm:overflow-visible sm:pr-0">
              {places.map((place) => {
                const isBusy = validatingId === place.placeId
                return (
                  <li key={place.placeId}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void selectPlace(place)}
                      className={cn(
                        'group flex w-full items-center gap-3 rounded-xl border bg-white p-3 text-left transition-all',
                        isBusy
                          ? 'border-blue-400 ring-2 ring-blue-500/15'
                          : 'border-slate-200 hover:border-blue-400 hover:shadow-sm',
                        busy && !isBusy && 'opacity-60',
                      )}
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-slate-400">
                        {place.thumbImg ? (
                          <img
                            src={place.thumbImg}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <MapPin className="h-5 w-5" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-slate-900">
                          {place.name}
                        </span>
                        {place.address && (
                          <span className="mt-0.5 flex items-start gap-1 text-[11px] text-slate-500">
                            <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                            <span className="line-clamp-2">{place.address}</span>
                          </span>
                        )}
                        {place.phone && (
                          <span className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                            <Phone className="h-3 w-3 shrink-0" /> {place.phone}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-blue-600 group-hover:text-blue-700">
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            Select <ArrowRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {searched && !searching && places.length === 0 && !error && (
            <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
              No matched Google listings. Try adding your postcode, or{' '}
              <button
                type="button"
                onClick={onSwitchManual}
                className="font-bold text-orange-600 hover:underline"
              >
                enter your details manually
              </button>
              .
            </div>
          )}
        </>
      )}
    </section>
  )
}
