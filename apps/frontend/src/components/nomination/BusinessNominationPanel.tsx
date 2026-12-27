import { useEffect, useState, type FormEvent } from 'react'
import {
  Building2,
  Check,
  Copy,
  Loader2,
  Mail,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from 'lucide-react'
import {
  businessNominationApi,
  type BusinessNominationRecord,
  type NominationSearchPlace,
} from '../../services/business-nomination/api'

interface Props {
  title?: string
  description?: string
}

const STATUS_BADGE: Record<string, string> = {
  AWAITING_OWNER_VERIFICATION: 'bg-amber-50 text-amber-800 border-amber-200',
  VERIFIED_CLAIMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
  EXPIRED: 'bg-slate-100 text-slate-600 border-slate-200',
  CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
}

export default function BusinessNominationPanel({
  title = 'Nominate a Business',
  description = 'Know a business that should join Central Hub Solution? Search for the business record or enter its details to send an owner verification claim invitation.',
}: Props) {
  const [searchQuery, setSearchQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [places, setPlaces] = useState<NominationSearchPlace[]>([])
  const [placesUnavailable, setPlacesUnavailable] = useState(false)
  const [selectedPlace, setSelectedPlace] = useState<NominationSearchPlace | null>(null)

  const [businessName, setBusinessName] = useState('')
  const [address, setAddress] = useState('')
  const [postcode, setPostcode] = useState('')
  const [phone, setPhone] = useState('')
  const [website, setWebsite] = useState('')
  const [category, setCategory] = useState('')
  const [contactName, setContactName] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactEmailPermitted, setContactEmailPermitted] = useState(false)
  const [notes, setNotes] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const [nominations, setNominations] = useState<BusinessNominationRecord[]>([])
  const [loadingList, setLoadingList] = useState(true)

  const loadNominations = async () => {
    setLoadingList(true)
    try {
      const rows = await businessNominationApi.listMine()
      setNominations(rows)
    } catch {
      // ignore initial load error
    } finally {
      setLoadingList(false)
    }
  }

  useEffect(() => {
    void loadNominations()
  }, [])

  const handleSearch = async () => {
    if (searchQuery.trim().length < 2) return
    setSearching(true)
    setError(null)
    try {
      const res = await businessNominationApi.searchPlaces(searchQuery.trim())
      setPlaces(res.places || [])
      setPlacesUnavailable(Boolean(res.googlePlacesUnavailable))
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Business lookup failed — you can enter details manually below.')
    } finally {
      setSearching(false)
    }
  }

  const pickPlace = (place: NominationSearchPlace) => {
    setSelectedPlace(place)
    setBusinessName(place.name)
    setAddress(place.formattedAddress)
    setPostcode(place.postcode)
    setPhone(place.phone)
    setWebsite(place.website)
    setCategory(place.category)
  }

  const resetForm = () => {
    setSelectedPlace(null)
    setBusinessName('')
    setAddress('')
    setPostcode('')
    setPhone('')
    setWebsite('')
    setCategory('')
    setContactName('')
    setContactEmail('')
    setContactEmailPermitted(false)
    setNotes('')
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!businessName.trim()) {
      setError('Enter or select a business name first.')
      return
    }
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      const created = await businessNominationApi.createNomination({
        businessName: businessName.trim(),
        googlePlaceId: selectedPlace?.googlePlaceId || undefined,
        address: address.trim() || undefined,
        postcode: postcode.trim() || undefined,
        phone: phone.trim() || undefined,
        website: website.trim() || undefined,
        category: category.trim() || undefined,
        contactName: contactName.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
        contactEmailPermitted: Boolean(contactEmail.trim() && contactEmailPermitted),
        notes: notes.trim() || undefined,
      })
      setSuccess(
        created.invitationSent
          ? `Nomination recorded for ${created.businessName} and claim invitation emailed to the owner.`
          : `Nomination recorded for ${created.businessName} (awaiting owner verification). Share the claim link below with the owner.`,
      )
      resetForm()
      await loadNominations()
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Could not submit business nomination.'
      setError(Array.isArray(msg) ? msg.join(', ') : msg)
    } finally {
      setSubmitting(false)
    }
  }

  const copyLink = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      // ignore
    }
  }

  const handleResend = async (id: string) => {
    setError(null)
    try {
      await businessNominationApi.resendInvitation(id)
      setSuccess('Invitation resent to the business owner.')
      await loadNominations()
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not resend invitation.')
    }
  }

  const handleCancel = async (id: string) => {
    setError(null)
    try {
      await businessNominationApi.cancelNomination(id)
      await loadNominations()
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not cancel nomination.')
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-500 mt-1">{description}</p>
        </div>

        {/* Search unmanaged businesses */}
        <div className="space-y-3">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
            1. Search business directory (optional)
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void handleSearch()
                  }
                }}
                placeholder="Search by business name, town, or postcode..."
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleSearch()}
              disabled={searching || searchQuery.trim().length < 2}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Search
            </button>
          </div>

          {placesUnavailable && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Google Places search is not configured in this environment — enter the business details directly below.
            </p>
          )}

          {places.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden max-h-60 overflow-y-auto">
              {places.map((place, idx) => {
                const blocked = place.alreadyClaimed || place.alreadyNominated
                const isSelected =
                  selectedPlace?.googlePlaceId &&
                  selectedPlace.googlePlaceId === place.googlePlaceId
                return (
                  <div
                    key={place.googlePlaceId || `${place.name}-${idx}`}
                    className={`p-3 flex items-center justify-between gap-3 text-sm ${
                      isSelected ? 'bg-orange-50/70' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{place.name}</p>
                      <p className="text-xs text-slate-500 truncate flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        {place.formattedAddress || place.postcode || 'No address listed'}
                      </p>
                    </div>
                    {place.alreadyClaimed ? (
                      <span className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Already on CHS
                      </span>
                    ) : place.alreadyNominated ? (
                      <span className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        Already nominated
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={blocked}
                        onClick={() => pickPlace(place)}
                        className="shrink-0 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold"
                      >
                        {isSelected ? 'Selected' : 'Select'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            {success}
          </div>
        )}

        {/* Nomination form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Business name *
              </label>
              <input
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Toby Babas Barbershop"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Postcode</label>
              <input
                value={postcode}
                onChange={(e) => setPostcode(e.target.value)}
                placeholder="SW1A 1AA"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="12 High Street, London"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Business phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+44 ..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Website</label>
              <input
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Owner / contact name
              </label>
              <input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Optional"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Owner contact email
              </label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="owner@business.co.uk"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          {contactEmail.trim() && (
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={contactEmailPermitted}
                onChange={(e) => setContactEmailPermitted(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              <span className="text-xs text-slate-700">
                Contact email use is permitted — send this business owner an invitation email explaining that they have been nominated to claim their business on Central Hub Solution.
              </span>
            </label>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Notes (optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Context on why this business is a great fit..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Submit nomination
          </button>
        </form>
      </div>

      {/* Submitted nominations list */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Your submitted nominations</h3>
          <button
            type="button"
            onClick={() => void loadNominations()}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        {loadingList ? (
          <div className="py-8 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-orange-600" />
          </div>
        ) : nominations.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            You haven’t nominated any businesses yet.
          </p>
        ) : (
          <div className="space-y-3">
            {nominations.map((nom) => (
              <div
                key={nom.id}
                className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Building2 className="w-4 h-4 text-orange-600 shrink-0" />
                    <span className="font-bold text-sm text-slate-900">{nom.businessName}</span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                        STATUS_BADGE[nom.status] || 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {nom.status.replaceAll('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {[nom.address, nom.postcode, nom.contactEmail].filter(Boolean).join(' • ') ||
                      'No extra details'}
                  </p>
                </div>

                {nom.status === 'AWAITING_OWNER_VERIFICATION' && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copyLink(nom.id, nom.claimUrl)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                    >
                      {copiedId === nom.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy claim link
                        </>
                      )}
                    </button>
                    {nom.contactEmail && nom.contactEmailPermitted && (
                      <button
                        type="button"
                        onClick={() => void handleResend(nom.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" /> Resend email
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCancel(nom.id)}
                      className="px-3 py-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-xs font-semibold text-red-700 inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel
                    </button>
                  </div>
                )}

                {nom.status === 'VERIFIED_CLAIMED' && nom.verifiedAt && (
                  <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1 shrink-0">
                    <Mail className="w-3.5 h-3.5" /> Claimed {new Date(nom.verifiedAt).toLocaleDateString()}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
