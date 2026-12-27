import { useEffect, useState } from 'react'
import {
  Building2,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from 'lucide-react'
import {
  businessNominationApi,
  type BusinessNominationRecord,
} from '../../services/business-nomination/api'

const STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'AWAITING_OWNER_VERIFICATION', label: 'Awaiting verification' },
  { value: 'VERIFIED_CLAIMED', label: 'Verified & claimed' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'CANCELLED', label: 'Cancelled' },
]

export default function BusinessNominationsAdminPanel() {
  const [rows, setRows] = useState<BusinessNominationRecord[]>([])
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await businessNominationApi.listAdmin({
        status: status || undefined,
        search: search.trim() || undefined,
      })
      setRows(data)
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to load business nominations.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [status])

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
    try {
      await businessNominationApi.resendInvitation(id)
      await load()
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to resend invitation.')
    }
  }

  const handleReject = async (id: string) => {
    const reason = window.prompt('Optional rejection reason:') ?? undefined
    try {
      await businessNominationApi.rejectNomination(id, reason)
      await load()
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to reject nomination.')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void load()
            }}
            placeholder="Search business, postcode, email, or nominator..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
        >
          {STATUS_FILTERS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void load()}
          className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No business nominations match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((nom) => (
            <div
              key={nom.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Building2 className="w-4 h-4 text-orange-600 shrink-0" />
                  <span className="font-bold text-sm text-slate-900">{nom.businessName}</span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    {nom.status.replaceAll('_', ' ')}
                  </span>
                  <span className="text-[11px] text-slate-400">via {nom.sourceChannel}</span>
                </div>
                <p className="text-xs text-slate-600">
                  Nominated by <strong>{nom.nominatedByName}</strong> ({nom.nominatedByRole})
                  {nom.contactEmail ? ` • Owner email: ${nom.contactEmail}` : ''}
                  {nom.postcode ? ` • ${nom.postcode}` : ''}
                </p>
                {nom.verificationMethod && (
                  <p className="text-[11px] text-emerald-700">
                    Verified via {nom.verificationMethod.replaceAll('_', ' ')}
                    {nom.claimedBusiness ? ` → ${nom.claimedBusiness.businessName}` : ''}
                  </p>
                )}
              </div>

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
                      <Copy className="w-3.5 h-3.5" /> Claim link
                    </>
                  )}
                </button>
                {nom.status === 'AWAITING_OWNER_VERIFICATION' && (
                  <>
                    {nom.contactEmail && nom.contactEmailPermitted && (
                      <button
                        type="button"
                        onClick={() => void handleResend(nom.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" /> Resend
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleReject(nom.id)}
                      className="px-3 py-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-xs font-semibold text-red-700 inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
