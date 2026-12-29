import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ClipboardList,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  UserPlus,
  X,
} from 'lucide-react'
import { cn } from '../../../lib/utils'
import {
  useAdminAccountManagers,
  useAdminAgents,
  useAdminBusinesses,
  useAdminConsultants,
} from '../../../services/admin/hooks'
import { foundationalAdminApi } from '../../../services/foundational-programme/admin-api'
import {
  useAdminEnrolment,
  useAdminEnrolments,
  useAdminProgrammes,
  useAdminSubmissions,
  useFoundationalAdminMutation,
} from '../../../services/foundational-programme/admin-hooks'
import FieldTooltip from '../../common/FieldTooltip'
import { CheckboxField, FormField, FormFootnote, FormModal, SearchableSelect, WithTooltip } from './AdminFormUi'

const STATUS_OPTIONS = [
  '',
  'ACTIVE',
  'ENROLLED',
  'PAUSED',
  'AWAITING_FINAL_REVIEW',
  'COMPLETED',
  'EXPIRED',
  'WITHDRAWN',
  'PENDING_PAYMENT',
] as const

interface ParticipantsProps {
  onFeedback: (msg: { ok?: string; err?: string }) => void
  /** When set, scopes participants / reviews strictly to this programme. */
  programmeId?: string
}

export function ParticipantsPanel({ onFeedback, programmeId }: ParticipantsProps) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detailTab, setDetailTab] = useState<'activities' | 'actions' | 'team'>('activities')
  const [extendDays, setExtendDays] = useState('14')
  const [exemptReason, setExemptReason] = useState('')
  const [finalNotes, setFinalNotes] = useState('')
  const [staffUserId, setStaffUserId] = useState('')
  const [staffRole, setStaffRole] = useState('ACCOUNT_MANAGER')
  const [canVerify, setCanVerify] = useState(true)
  const [canUploadEvidence, setCanUploadEvidence] = useState(false)
  const [canAddNotes, setCanAddNotes] = useState(true)
  const [evidenceActivityId, setEvidenceActivityId] = useState<string | null>(null)
  const [evidenceUrl, setEvidenceUrl] = useState('')
  const [evidenceText, setEvidenceText] = useState('')
  const [verifyNotes, setVerifyNotes] = useState('')
  const [notifyTitle, setNotifyTitle] = useState('')
  const [notifyMessage, setNotifyMessage] = useState('')

  // List filters + manual grant form.
  const [programmeFilter, setProgrammeFilter] = useState('')
  const [awaitingOnly, setAwaitingOnly] = useState(false)
  const [showGrantForm, setShowGrantForm] = useState(false)
  const [grantBusinessSearch, setGrantBusinessSearch] = useState('')
  const [grantBusinessId, setGrantBusinessId] = useState('')
  const [grantBusinessLabel, setGrantBusinessLabel] = useState('')
  const [grantProgrammeId, setGrantProgrammeId] = useState('')
  const [grantReason, setGrantReason] = useState('')

  const programmesRes = useAdminProgrammes()
  const programmes: any[] = (programmesRes.data as any)?.data ?? []
  const effectiveProgrammeId = programmeId ?? programmeFilter
  const effectiveGrantProgrammeId = programmeId ?? grantProgrammeId

  useEffect(() => {
    if (!programmeId) return
    setSelectedId(null)
    setGrantProgrammeId(programmeId)
  }, [programmeId])
  const businessesRes = useAdminBusinesses(
    {
      page: 1,
      limit: 100,
      ...(grantBusinessSearch.trim() ? { search: grantBusinessSearch.trim() } : {}),
    },
    { enabled: showGrantForm },
  )
  const businessOptions: any[] = (businessesRes.data as any)?.data ?? []

  const agentsRes = useAdminAgents({ limit: 100 })
  const consultantsRes = useAdminConsultants({ limit: 100 })
  const managersRes = useAdminAccountManagers({ limit: 100 })
  const allStaffOptions = useMemo(() => {
    const mapUser = (user: any, role: string) => {
      const name =
        [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
        user.name ||
        user.email ||
        user.id
      return {
        // Admin staff list endpoints return the role-profile id as `id` and the
        // canonical Central User id as `userId`. Foundational staff assignment
        // resolves against the User table, so prefer `userId`.
        id: String(user.userId ?? user.id),
        role,
        label: `${name}${user.email ? ` (${user.email})` : ''}`,
      }
    }
    return [
      ...((managersRes.data?.data ?? []) as any[]).map((u) => mapUser(u, 'ACCOUNT_MANAGER')),
      ...((agentsRes.data?.data ?? []) as any[]).map((u) => mapUser(u, 'AGENT')),
      ...((consultantsRes.data?.data ?? []) as any[]).map((u) => mapUser(u, 'CONSULTANT')),
    ]
  }, [agentsRes.data, consultantsRes.data, managersRes.data])

  const enrolments = useAdminEnrolments({
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(status ? { status } : {}),
    ...(effectiveProgrammeId ? { programmeId: effectiveProgrammeId } : {}),
    ...(awaitingOnly ? { awaitingVerification: true } : {}),
  })
  const detailQuery = useAdminEnrolment(selectedId ?? undefined)
  const detail = detailQuery.data?.data

  const actionMut = useFoundationalAdminMutation(
    ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.enrolmentAction(id, data),
  )
  const exemptMut = useFoundationalAdminMutation(
    ({ id, activityId, reason }: { id: string; activityId: string; reason: string }) =>
      foundationalAdminApi.exemptActivity(id, { activityId, reason }),
  )
  const verifyActMut = useFoundationalAdminMutation(
    ({ id, activityId, notes }: { id: string; activityId: string; notes?: string }) =>
      foundationalAdminApi.verifyActivity(id, activityId, { notes }),
  )
  const staffEvidenceMut = useFoundationalAdminMutation(
    ({
      id,
      activityId,
      data,
    }: {
      id: string
      activityId: string
      data: Record<string, unknown>
    }) => foundationalAdminApi.submitStaffEvidence(id, activityId, data),
  )
  const finalReviewMut = useFoundationalAdminMutation(
    ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.finalReview(id, data),
  )
  const notifyMut = useFoundationalAdminMutation(
    ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.notifyEnrolment(id, data),
  )
  const grantMut = useFoundationalAdminMutation((data: Record<string, unknown>) =>
    foundationalAdminApi.grantEnrolment(data),
  )
  const staffMut = useFoundationalAdminMutation(
    ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.assignStaff(id, data),
  )
  const removeStaffMut = useFoundationalAdminMutation(
    ({ id, userId }: { id: string; userId: string }) =>
      foundationalAdminApi.removeStaff(id, userId),
  )
  const recDecisionMut = useFoundationalAdminMutation(
    ({ id, resultId, decision }: { id: string; resultId: string; decision: 'APPROVED' | 'DISMISSED' }) =>
      foundationalAdminApi.decideRecommendation(id, resultId, { decision }),
  )

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    try {
      await fn()
      onFeedback({ ok: okMsg })
    } catch (err: any) {
      const raw = err?.response?.data?.message
      onFeedback({ err: Array.isArray(raw) ? raw.join('; ') : raw || err?.message || 'Action failed' })
    }
  }

  const rows: any[] = (enrolments.data as any)?.data ?? []

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs items-start">
      {showGrantForm && (
        <FormModal
          size="lg"
          icon={UserPlus}
          title="Grant enrolment (fee waived)"
          subtitle="Manually enrol a business in a published programme with an admin waiver."
          onClose={() => setShowGrantForm(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowGrantForm(false)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={grantMut.isPending || !grantBusinessId || !effectiveGrantProgrammeId}
                title="Enrols the selected business now without charging them."
                onClick={() =>
                  run(async () => {
                    await grantMut.mutateAsync({
                      businessId: grantBusinessId,
                      programmeId: effectiveGrantProgrammeId,
                      reason: grantReason.trim() || undefined,
                    })
                    setGrantBusinessId('')
                    setGrantBusinessLabel('')
                    setGrantBusinessSearch('')
                    setGrantReason('')
                    setShowGrantForm(false)
                  }, 'Enrolment granted.')
                }
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold disabled:opacity-50"
              >
                {grantMut.isPending ? 'Granting…' : 'Grant enrolment'}
              </button>
            </>
          }
        >
          <div className={cn('grid grid-cols-1 gap-3', !programmeId && 'sm:grid-cols-2')}>
            <FormField
              label="Business"
              tooltip="Search by business name or email and choose the business you want to enrol."
              required
            >
              <SearchableSelect
                value={grantBusinessId}
                selectedLabel={grantBusinessLabel}
                onChange={(id) => {
                  setGrantBusinessId(id)
                  const picked = businessOptions.find((b) => b.id === id)
                  if (picked) {
                    setGrantBusinessLabel(picked.name || picked.businessName || picked.email || '')
                  }
                }}
                options={businessOptions.map((b) => ({
                  value: b.id,
                  label: b.name || b.businessName || b.email,
                  sublabel: b.email && (b.name || b.businessName) ? b.email : undefined,
                }))}
                placeholder="Select business…"
                searchPlaceholder="Search by name or email…"
                searchValue={grantBusinessSearch}
                onSearchChange={setGrantBusinessSearch}
                isLoading={businessesRes.isFetching}
                emptyText="No matching businesses found."
              />
            </FormField>
            {!programmeId && (
              <FormField
                label="Programme"
                tooltip="Choose which programme the business joins. The fee is waived because you are granting it."
                required
              >
                <select
                  value={grantProgrammeId}
                  onChange={(e) => setGrantProgrammeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                >
                  <option value="">Select programme…</option>
                  {programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </FormField>
            )}
          </div>
          <FormField
            label="Reason (optional)"
            tooltip="Optional note for your records explaining why the fee is waived, e.g. 'Partner referral'. It is saved on the enrolment."
          >
            <input
              value={grantReason}
              onChange={(e) => setGrantReason(e.target.value)}
              placeholder="e.g. Partner referral"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
            />
          </FormField>
          <FormFootnote>
            Creates the enrolment straight away with the fee waived. The business starts on the programme's current
            published version and will see it on their dashboard immediately.
          </FormFootnote>
        </FormModal>
      )}

      <div className={cn('bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden', selectedId ? 'lg:col-span-6' : 'lg:col-span-12')}>
        <div className="p-4 space-y-3 border-b border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
                Participating businesses
                <FieldTooltip
                  text="Every business enrolled in a Foundational Access programme. Click a row to open its detail panel on the right."
                  label="About participating businesses"
                />
              </h3>
              <p className="text-[11px] text-gray-500">{(enrolments.data as any)?.total ?? 0} enrolments</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <WithTooltip text="Filters the list by business name or email as you type. It does not change any enrolment.">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search business…"
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs"
                  />
                </div>
              </WithTooltip>
              {!programmeId && (
                <WithTooltip text="Shows only enrolments on this programme. Choose 'All programmes' to see everything.">
                  <select
                    value={programmeFilter}
                    onChange={(e) => setProgrammeFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold"
                  >
                    <option value="">All programmes</option>
                    {programmes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </WithTooltip>
              )}
              <CheckboxField
                className="px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white font-semibold"
                checked={awaitingOnly}
                onChange={setAwaitingOnly}
                label="Awaiting review"
                tooltip="Tick to show only enrolments that have submissions or activities waiting for a staff review."
              />
              <WithTooltip text="Shows only enrolments at the chosen stage, e.g. ACTIVE or COMPLETED. 'All statuses' shows everything.">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s || 'ALL'} value={s}>
                      {s ? s.replace(/_/g, ' ') : 'All statuses'}
                    </option>
                  ))}
                </select>
              </WithTooltip>
              <button
                type="button"
                onClick={() => setShowGrantForm((v) => !v)}
                title="Enrol a business manually without charging them"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold"
              >
                <UserPlus className="w-3.5 h-3.5" /> Grant enrolment
              </button>
            </div>
          </div>
          <FormFootnote>
            These filters only change the list shown here — they never change a participant's enrolment.
          </FormFootnote>
        </div>

        {enrolments.isLoading ? (
          <div className="py-10 text-center text-gray-400">Loading enrolments…</div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-gray-500">No matching enrolments.</div>
        ) : (
          <div className="divide-y divide-gray-100">
            {rows.map((row) => (
              <div
                key={row.id}
                onClick={() => setSelectedId(row.id)}
                className={cn(
                  'p-4 cursor-pointer flex items-center justify-between gap-3 hover:bg-gray-50 transition-colors',
                  selectedId === row.id && 'bg-orange-50/50 border-l-4 border-l-orange-500',
                )}
              >
                <div>
                  <p className="text-sm font-bold text-gray-900">
                    {row.business?.businessName || 'Business'} · {row.durationDays}d
                  </p>
                  <p className="text-[11px] text-gray-500">
                    {row.status.replace(/_/g, ' ')} · {row.progressPercent}% · {row.programmeName} v{row.programmeVersionNumber} · {row.awaitingVerificationCount} awaiting review
                  </p>
                </div>
                <span className="text-[11px] font-bold text-orange-600 shrink-0">Inspect →</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {selectedId && (
        <div className="lg:col-span-6 bg-white rounded-2xl border border-gray-100 shadow-sm">
          <div className="px-5 pt-4 pb-3 border-b border-gray-100 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-gray-900 truncate">
                {detail?.business?.businessName || 'Enrolment detail'}
              </h4>
              {detail && (
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {detail.status.replace(/_/g, ' ')} · {detail.progressPercent}% ({detail.mandatoryCompleted}/{detail.mandatoryTotal} mandatory) · ends {detail.endsAt ? new Date(detail.endsAt).toLocaleDateString() : '—'}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label="Close enrolment detail"
              className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {detailQuery.isLoading || !detail ? (
            <div className="py-10 text-center text-gray-400">
              <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Loading detail…
            </div>
          ) : (
            <>
              {/* Detail Sub-tabs */}
              <div
                className="px-5 border-b border-gray-100 flex items-center gap-1 overflow-x-auto bg-gray-50/40"
                role="tablist"
                aria-label="Enrolment detail sections"
              >
                {[
                  {
                    id: 'activities' as const,
                    label: `Activities (${(detail.activities ?? []).length})`,
                    icon: ClipboardList,
                  },
                  { id: 'actions' as const, label: 'Lifecycle & Notify', icon: SlidersHorizontal },
                  {
                    id: 'team' as const,
                    label: `Outcomes & Staff (${(detail.staffAssignments ?? []).length})`,
                    icon: Shield,
                  },
                ].map((tab) => {
                  const active = detailTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setDetailTab(tab.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold border-b-2 -mb-px whitespace-nowrap transition-colors',
                        active
                          ? 'border-orange-600 text-orange-700'
                          : 'border-transparent text-gray-500 hover:text-gray-900',
                      )}
                    >
                      <tab.icon className={cn('w-3.5 h-3.5', active ? 'text-orange-600' : 'text-gray-400')} />
                      {tab.label}
                    </button>
                  )
                })}
              </div>

              <div className="p-5 space-y-4">
                {/* Final review banner (shown prominently at top of Activities tab when awaiting review) */}
                {detail.status === 'AWAITING_FINAL_REVIEW' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5">
                    <p className="font-bold text-amber-900">Final review required</p>
                    <FormField
                      label="Reviewer notes / requested changes"
                      tooltip="Explain your decision or list what the participant must change. The participant sees these notes, and they are required when changes are requested."
                    >
                      <textarea
                        rows={2}
                        value={finalNotes}
                        onChange={(e) => setFinalNotes(e.target.value)}
                        placeholder="Write notes for the participant…"
                        className="w-full px-3 py-1.5 rounded-lg border border-amber-200 bg-white"
                      />
                    </FormField>
                    <div className="flex flex-wrap gap-2">
                      {(['APPROVED', 'CHANGES_REQUESTED', 'REFERRED'] as const).map((dec) => (
                        <button
                          key={dec}
                          type="button"
                          title={
                            dec === 'APPROVED'
                              ? 'Approves the programme and marks the participant as complete.'
                              : dec === 'CHANGES_REQUESTED'
                                ? 'Sends the participant back to fix the requested items. They see your notes.'
                                : 'Keeps the review open for another staff member to look at.'
                          }
                          onClick={() =>
                            run(
                              () =>
                                finalReviewMut.mutateAsync({
                                  id: detail.id,
                                  data: { decision: dec, notes: finalNotes.trim() || undefined },
                                }),
                              `Final review: ${dec}.`,
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 font-bold text-amber-900 hover:bg-amber-100"
                        >
                          {dec === 'APPROVED' ? 'Approve' : dec === 'CHANGES_REQUESTED' ? 'Request changes' : 'Refer'}
                        </button>
                      ))}
                    </div>
                    <FormFootnote>
                      Sending a decision records it on this enrolment straight away. Approved completes the programme;
                      Changes requested sends it back to the business with your notes; Refer keeps it open for another
                      reviewer.
                    </FormFootnote>
                  </div>
                )}

                {/* SUB-TAB 1: Activities + Verify / Exempt / Evidence */}
                {detailTab === 'activities' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-gray-900 flex items-center gap-1.5">
                        Activities ({(detail.activities ?? []).length})
                        <FieldTooltip
                          text="Every activity in this enrolment and its status. Verify marks an activity complete; Exempt skips it without completion. Both update progress immediately."
                          label="About activities and verification"
                        />
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <FormField
                        label="Verification note (optional)"
                        tooltip="Optional note saved when you click Verify, e.g. what you checked. Only staff see it on the record."
                      >
                        <input
                          value={verifyNotes}
                          onChange={(e) => setVerifyNotes(e.target.value)}
                          placeholder="e.g. Checked uploaded certificate"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200"
                        />
                      </FormField>
                      <FormField
                        label="Exemption reason"
                        tooltip="Required before clicking Exempt. Explains why this activity is being skipped, e.g. 'Already completed outside the programme'."
                      >
                        <input
                          value={exemptReason}
                          onChange={(e) => setExemptReason(e.target.value)}
                          placeholder="Required before exempting an activity"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200"
                        />
                      </FormField>
                    </div>
                    <div className="max-h-96 overflow-y-auto divide-y divide-gray-100 border border-gray-100 rounded-xl">
                      {(detail.activities ?? []).map((row: any) => {
                        const canActOnRow =
                          row.status !== 'COMPLETED' &&
                          row.status !== 'EXEMPTED' &&
                          row.status !== 'CANCELLED'
                        return (
                          <div key={row.id} className="px-3 py-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-gray-900 truncate">{row.activity?.title}</p>
                                <p className="text-[10px] text-gray-500">{row.status}</p>
                              </div>
                              {canActOnRow && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEvidenceActivityId(
                                        evidenceActivityId === row.activityId ? null : row.activityId,
                                      )
                                    }
                                    title="Open a small form to upload a link or notes as evidence on the business's behalf"
                                    className="px-2.5 py-1 rounded-lg border border-sky-200 bg-sky-50 font-bold text-sky-700 hover:bg-sky-100"
                                  >
                                    Evidence
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      run(
                                        () =>
                                          verifyActMut.mutateAsync({
                                            id: detail.id,
                                            activityId: row.activityId,
                                            notes: verifyNotes.trim() || 'Manually verified by admin',
                                          }),
                                        'Activity verified as complete.',
                                      )
                                    }
                                    title="Marks this activity as complete for the business. Only click once you have checked the work."
                                    className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 font-bold text-emerald-700 hover:bg-emerald-100"
                                  >
                                    Verify
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!exemptReason.trim()) {
                                        onFeedback({ err: 'Enter an exemption reason first.' })
                                        return
                                      }
                                      run(
                                        () =>
                                          exemptMut.mutateAsync({
                                            id: detail.id,
                                            activityId: row.activityId,
                                            reason: exemptReason.trim(),
                                          }),
                                        'Activity exempted.',
                                      )
                                    }}
                                    title="Skips this activity and marks it exempt so it no longer blocks progress. Needs an exemption reason above."
                                    className="px-2.5 py-1 rounded-lg border border-gray-200 font-bold text-gray-700 hover:bg-gray-50"
                                  >
                                    Exempt
                                  </button>
                                </div>
                              )}
                            </div>
                            {evidenceActivityId === row.activityId && canActOnRow && (
                              <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 space-y-2">
                                <p className="text-[11px] font-bold text-gray-700">
                                  Upload evidence on behalf of the business
                                </p>
                                <FormField
                                  label="Evidence file URL"
                                  tooltip="Paste a public link to the proof file or page, starting with https://. This becomes the participant's evidence submission."
                                >
                                  <input
                                    value={evidenceUrl}
                                    onChange={(e) => setEvidenceUrl(e.target.value)}
                                    placeholder="https://…"
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                                  />
                                </FormField>
                                <FormField
                                  label="Explanation / reference (optional)"
                                  tooltip="Optional notes or reference details to help a reviewer understand what this evidence shows."
                                >
                                  <textarea
                                    rows={2}
                                    value={evidenceText}
                                    onChange={(e) => setEvidenceText(e.target.value)}
                                    placeholder="What does this evidence show?"
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                                  />
                                </FormField>
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEvidenceActivityId(null)
                                      setEvidenceUrl('')
                                      setEvidenceText('')
                                    }}
                                    className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white font-bold text-gray-600"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      run(async () => {
                                        await staffEvidenceMut.mutateAsync({
                                          id: detail.id,
                                          activityId: row.activityId,
                                          data: {
                                            evidenceUrls: evidenceUrl.trim()
                                              ? [evidenceUrl.trim()]
                                              : undefined,
                                            textResponse: evidenceText.trim() || undefined,
                                          },
                                        })
                                        setEvidenceActivityId(null)
                                        setEvidenceUrl('')
                                        setEvidenceText('')
                                      }, 'Evidence submitted for review.')
                                    }
                                    title="Submits this evidence as the participant's activity submission and sends it to the review queue."
                                    className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold"
                                  >
                                    Submit evidence
                                  </button>
                                </div>
                                <FormFootnote>
                                  Submits this evidence as the participant's activity submission and sends it to the
                                  Reviews tab. The activity is not marked complete until someone verifies it.
                                </FormFootnote>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                    <FormFootnote>
                      Verify marks an activity complete straight away. Exempt skips it without completion and needs a
                      reason above. Both update the participant's progress immediately.
                    </FormFootnote>
                  </div>
                )}

                {/* SUB-TAB 2: Lifecycle controls + Notify / nudge */}
                {detailTab === 'actions' && (
                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <p className="font-bold text-gray-900">Enrolment lifecycle</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {detail.status !== 'COMPLETED' && detail.status !== 'EXPIRED' && detail.status !== 'WITHDRAWN' && (
                          <button
                            type="button"
                            onClick={() =>
                              run(
                                () =>
                                  actionMut.mutateAsync({
                                    id: detail.id,
                                    data: { action: detail.status === 'PAUSED' ? 'resume' : 'pause', reason: 'Admin action' },
                                  }),
                                detail.status === 'PAUSED' ? 'Enrolment resumed.' : 'Enrolment paused.',
                              )
                            }
                            title={
                              detail.status === 'PAUSED'
                                ? 'Restarts the programme clock from where it was paused.'
                                : 'Stops the programme clock until you resume. Their work is kept and they do not lose time while paused.'
                            }
                            className="px-3 py-1.5 rounded-lg border border-gray-200 font-bold text-gray-700 hover:bg-gray-50"
                          >
                            {detail.status === 'PAUSED' ? 'Resume' : 'Pause'}
                          </button>
                        )}
                        {(detail.status === 'PENDING_PAYMENT' || detail.status === 'ENROLLED') && (
                          <button
                            type="button"
                            onClick={() =>
                              run(
                                () =>
                                  actionMut.mutateAsync({
                                    id: detail.id,
                                    data: { action: 'activate', reason: 'Admin activation' },
                                  }),
                                'Enrolment activated.',
                              )
                            }
                            title="Starts the enrolment now even if payment or approval was pending. The participant gets access immediately."
                            className="px-3 py-1.5 rounded-lg border border-emerald-200 font-bold text-emerald-700 hover:bg-emerald-50"
                          >
                            Activate
                          </button>
                        )}
                        {detail.status !== 'COMPLETED' && detail.status !== 'EXPIRED' && detail.status !== 'WITHDRAWN' && (
                          <button
                            type="button"
                            onClick={() =>
                              run(
                                () =>
                                  actionMut.mutateAsync({
                                    id: detail.id,
                                    data: { action: 'complete', reason: 'Admin completed' },
                                  }),
                                'Enrolment completed.',
                              )
                            }
                            title="Marks the whole programme finished now and sets the completion date. Use when all required work is done."
                            className="px-3 py-1.5 rounded-lg border border-gray-200 font-bold text-gray-700 hover:bg-gray-50"
                          >
                            Complete
                          </button>
                        )}
                        {(detail.status === 'EXPIRED' || detail.status === 'WITHDRAWN') && (
                          <button
                            type="button"
                            onClick={() =>
                              run(() => actionMut.mutateAsync({ id: detail.id, data: { action: 'reopen', reason: 'Admin reopened' } }), 'Enrolment reopened.')
                            }
                            title="Puts this expired or withdrawn enrolment back to active so the business can continue."
                            className="px-3 py-1.5 rounded-lg border border-emerald-200 font-bold text-emerald-700 hover:bg-emerald-50"
                          >
                            Reopen
                          </button>
                        )}
                        <WithTooltip text="How many extra days to add to this participant's end date.">
                          <div className="inline-flex items-center gap-1 border border-gray-200 rounded-lg px-2 py-1">
                            <input
                              type="number"
                              min={1}
                              value={extendDays}
                              onChange={(e) => setExtendDays(e.target.value)}
                              aria-label="Days to extend by"
                              className="w-12 text-center font-bold outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                run(
                                  () =>
                                    actionMut.mutateAsync({
                                      id: detail.id,
                                      data: { action: 'extend', days: Number(extendDays) || 7, reason: 'Admin extension' },
                                    }),
                                  `Extended by ${extendDays} days.`,
                                )
                              }
                              className="font-bold text-orange-600 hover:underline"
                              title="Adds these days to the participant's end date without changing their plan."
                            >
                              +Extend days
                            </button>
                          </div>
                        </WithTooltip>
                        <button
                          type="button"
                          onClick={() =>
                            run(() => actionMut.mutateAsync({ id: detail.id, data: { action: 'rerun-rules' } }), 'Progression rules re-evaluated.')
                          }
                          title="Recalculates progression recommendations from the participant's latest answers and scores. Approved or dismissed recommendations are kept."
                          className="px-3 py-1.5 rounded-lg border border-gray-200 font-bold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" /> Re-run rules
                        </button>
                        {detail.status !== 'COMPLETED' && detail.status !== 'EXPIRED' && detail.status !== 'WITHDRAWN' && (
                          <button
                            type="button"
                            onClick={() =>
                              run(() => actionMut.mutateAsync({ id: detail.id, data: { action: 'withdraw', reason: 'Admin withdrawal' } }), 'Enrolment withdrawn.')
                            }
                            title="Removes the business from the programme and ends access. Their record is kept for history."
                            className="px-3 py-1.5 rounded-lg border border-red-200 font-bold text-red-600 hover:bg-red-50"
                          >
                            Withdraw
                          </button>
                        )}
                      </div>
                      <FormFootnote>
                        These controls change this business's live enrolment immediately. Completed, expired and
                        withdrawn enrolments can be reopened later if needed.
                      </FormFootnote>
                    </div>

                    <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-2.5">
                      <p className="flex items-center gap-1.5 font-bold text-sky-900">
                        Send update / nudge
                        <FieldTooltip
                          text="Sends an in-app notification to this business's owner account. It does not complete activities or change their enrolment."
                          label="About notifications"
                        />
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <FormField
                          label="Title (optional)"
                          tooltip="A short headline shown on the notification, e.g. 'Action needed on your business plan'. If left blank a default title is used."
                        >
                          <input
                            value={notifyTitle}
                            onChange={(e) => setNotifyTitle(e.target.value)}
                            placeholder="e.g. Action needed on your plan"
                            className="w-full px-3 py-1.5 rounded-lg border border-sky-200 bg-white"
                          />
                        </FormField>
                        <FormField
                          label="Message (optional)"
                          tooltip="The main message the business reads. Keep it short and tell them what to do next. If left blank a default message is used."
                        >
                          <input
                            value={notifyMessage}
                            onChange={(e) => setNotifyMessage(e.target.value)}
                            placeholder="e.g. Please upload your business plan by Friday"
                            className="w-full px-3 py-1.5 rounded-lg border border-sky-200 bg-white"
                          />
                        </FormField>
                      </div>
                      <button
                        type="button"
                        disabled={notifyMut.isPending}
                        title="Sends this notification to the business right away."
                        onClick={() =>
                          run(async () => {
                            await notifyMut.mutateAsync({
                              id: detail.id,
                              data: {
                                title: notifyTitle.trim() || undefined,
                                message: notifyMessage.trim() || undefined,
                              },
                            })
                            setNotifyTitle('')
                            setNotifyMessage('')
                          }, 'Notification sent.')
                        }
                        className="px-3 py-1.5 rounded-lg bg-sky-700 text-white font-bold disabled:opacity-50"
                      >
                        Send notification
                      </button>
                      <FormFootnote>
                        Sends an in-app notification to the business's owner account immediately. It does not mark any
                        activity complete or change their programme status.
                      </FormFootnote>
                    </div>
                  </div>
                )}

                {/* SUB-TAB 3: Outcomes & Staff */}
                {detailTab === 'team' && (
                  <div className="space-y-4">
                    {/* Progression recommendations */}
                    <div className="space-y-2">
                      <p className="font-bold text-gray-900 flex items-center gap-1.5">
                        Recommendations ({(detail.progressionResults ?? []).length})
                        <FieldTooltip
                          text="Suggested next steps from the Progression Rules tab. Approving shows the recommendation to the business; dismissing hides it. Nothing is given for free."
                          label="About recommendations"
                        />
                      </p>
                      {(detail.progressionResults ?? []).length === 0 ? (
                        <p className="rounded-xl border border-dashed border-gray-200 p-3 text-center text-gray-400">
                          No progression recommendations generated for this enrolment yet.
                        </p>
                      ) : (
                        <>
                          {detail.progressionResults.map((rec: any) => (
                            <div key={rec.id} className="rounded-xl border border-gray-100 bg-gray-50 p-2.5 flex items-center justify-between gap-2">
                              <div>
                                <p className="font-bold text-gray-900">
                                  {rec.outcomeType} · <span className="text-orange-600">{rec.status}</span>
                                </p>
                                {rec.message && <p className="text-[11px] text-gray-500">{rec.message}</p>}
                              </div>
                              {rec.status === 'PENDING_REVIEW' && (
                                <div className="flex gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => run(() => recDecisionMut.mutateAsync({ id: detail.id, resultId: rec.id, decision: 'APPROVED' }), 'Recommendation approved.')}
                                    title="Shows this recommendation to the business on their results page."
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => run(() => recDecisionMut.mutateAsync({ id: detail.id, resultId: rec.id, decision: 'DISMISSED' }), 'Recommendation dismissed.')}
                                    title="Hides this recommendation from the business."
                                    className="px-2.5 py-1 rounded-lg border border-gray-200 font-bold text-gray-700"
                                  >
                                    Dismiss
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                          <FormFootnote>
                            Recommendations only suggest a next step. Approving never gives a free Access Pass or
                            Membership — the business still chooses and pays for it.
                          </FormFootnote>
                        </>
                      )}
                    </div>

                    {/* Staff assignments */}
                    <div className="space-y-2.5 border-t border-gray-100 pt-3">
                      <p className="font-bold text-gray-900 flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-orange-600" /> Assigned staff ({(detail.staffAssignments ?? []).length})
                        <FieldTooltip
                          text="Staff members who can view and act on this participant's enrolment. Remove someone by clicking the × on their badge."
                          label="About assigned staff"
                        />
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(detail.staffAssignments ?? []).map((s: any) => (
                          <span
                            key={s.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 text-[11px] font-semibold"
                          >
                            {allStaffOptions.find((option) => option.id === s.staffUserId)?.label ||
                              `${s.staffUserId.slice(0, 8)}…`}{' '}
                            ({s.staffRole}
                            {s.canVerify ? ' · verify' : ''}
                            {s.canUploadEvidence ? ' · upload evidence' : ''}
                            {s.canAddNotes === false ? ' · no notes' : ' · notes'})
                            <button
                              type="button"
                              onClick={() => run(() => removeStaffMut.mutateAsync({ id: detail.id, userId: s.staffUserId }), 'Staff removed.')}
                              className="text-gray-400 hover:text-red-600"
                              title="Remove this staff member's access to the enrolment"
                              aria-label="Remove staff member"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="space-y-2 rounded-xl border border-gray-100 p-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <FormField
                            label="Staff member"
                            tooltip="Search and choose the staff member to give access to this enrolment. Their role is filled in automatically, and you can change it if needed."
                          >
                            <SearchableSelect
                              value={staffUserId}
                              onChange={(id) => {
                                setStaffUserId(id)
                                const match = allStaffOptions.find((option) => option.id === id)
                                if (match) setStaffRole(match.role)
                              }}
                              options={allStaffOptions.map((option) => ({
                                value: option.id,
                                label: option.label,
                                sublabel: option.role.replace(/_/g, ' '),
                              }))}
                              placeholder="Select staff member…"
                              searchPlaceholder="Search staff by name, email or role…"
                              emptyText="No matching staff found."
                            />
                          </FormField>
                          <FormField
                            label="Role on this enrolment"
                            tooltip="The role recorded for this person on this enrolment. Used to label their permissions and actions."
                          >
                            <select
                              value={staffRole}
                              onChange={(e) => setStaffRole(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                            >
                              <option value="ACCOUNT_MANAGER">Account manager</option>
                              <option value="AGENT">Agent</option>
                              <option value="CONSULTANT">Consultant</option>
                            </select>
                          </FormField>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <CheckboxField
                            checked={canVerify}
                            onChange={setCanVerify}
                            label="Can verify"
                            tooltip="Allow this person to verify activities and approve submissions for this business."
                          />
                          <CheckboxField
                            checked={canUploadEvidence}
                            onChange={setCanUploadEvidence}
                            label="Can upload evidence"
                            tooltip="Allow this person to upload or submit evidence on the business's behalf."
                          />
                          <CheckboxField
                            checked={canAddNotes}
                            onChange={setCanAddNotes}
                            label="Can add notes"
                            tooltip="Allow this person to add internal notes to this enrolment."
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!staffUserId.trim()) return
                              run(async () => {
                                await staffMut.mutateAsync({
                                  id: detail.id,
                                  data: {
                                    staffUserId: staffUserId.trim(),
                                    staffRole,
                                    canView: true,
                                    canVerify,
                                    canUploadEvidence,
                                    canAddNotes,
                                  },
                                })
                                setStaffUserId('')
                              }, 'Staff assigned.')
                            }}
                            title="Gives the selected staff member access to this enrolment right away."
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold disabled:opacity-50"
                            disabled={!staffUserId.trim()}
                          >
                            <UserPlus className="w-3.5 h-3.5" /> Assign
                          </button>
                        </div>
                      </div>
                      <FormFootnote>
                        Assigned staff get access to this participant's enrolment only. Remove them at any time by
                        clicking the × on their badge.
                      </FormFootnote>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function ReviewQueuePanel({ onFeedback, programmeId }: ParticipantsProps) {
  const submissions = useAdminSubmissions(programmeId ? { programmeId } : undefined)
  const [notesBySubmission, setNotesBySubmission] = useState<Record<string, string>>({})
  const reviewMut = useFoundationalAdminMutation(
    ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.reviewSubmission(id, data),
  )

  const handleDecision = async (
    submissionId: string,
    decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED',
  ) => {
    const note = (notesBySubmission[submissionId] ?? '').trim()
    if ((decision === 'CHANGES_REQUESTED' || decision === 'REJECTED') && !note) {
      onFeedback({ err: 'Enter feedback notes before requesting changes or rejecting.' })
      return
    }
    try {
      await reviewMut.mutateAsync({
        id: submissionId,
        data: { decision, notes: note || 'Approved' },
      })
      setNotesBySubmission((prev) => ({ ...prev, [submissionId]: '' }))
      onFeedback({ ok: `Submission ${decision.toLowerCase().replace('_', ' ')}.` })
    } catch (err: any) {
      const raw = err?.response?.data?.message
      onFeedback({ err: Array.isArray(raw) ? raw.join('; ') : raw || err?.message || 'Review failed' })
    }
  }

  const rows: any[] = (submissions.data as any)?.data ?? []

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden text-xs">
      <div className="p-4 border-b border-gray-100 space-y-2">
        <div>
          <h3 className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
            Verification queue
            <FieldTooltip
              text="Submissions from participants that need a staff decision. Approving completes the activity, requesting changes sends it back for edits, and rejecting declines it."
              label="About the verification queue"
            />
          </h3>
          <p className="text-[11px] text-gray-500">{(submissions.data as any)?.total ?? 0} submissions awaiting review</p>
        </div>
        <FormFootnote>
          Reviewing a submission affects the participant's activity immediately. Approve marks it complete; Request
          changes lets them edit and resubmit; Reject declines it. Notes are required for Request changes and Reject.
        </FormFootnote>
      </div>
      {submissions.isLoading ? (
        <div className="py-10 text-center text-gray-400">Loading queue…</div>
      ) : rows.length === 0 ? (
        <div className="py-10 text-center text-gray-500 flex flex-col items-center gap-2">
          <CheckCircle2 className="w-6 h-6 text-emerald-500" />
          Nothing to review right now.
        </div>
      ) : (
        <div className="divide-y divide-gray-100">
          {rows.map((submission) => (
            <div key={submission.id} className="p-4 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-gray-900">
                    {submission.enrolmentActivity?.activity?.title || 'Activity'} · {submission.enrolment?.business?.businessName}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    Attempt {submission.attemptNumber} · submitted {new Date(submission.submittedAt).toLocaleString()}
                    {submission.externalReference ? ` · Ref: ${submission.externalReference}` : ''}
                  </p>
                </div>
              </div>

              {submission.answers &&
                typeof submission.answers === 'object' &&
                Object.keys(submission.answers).length > 0 && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Submitted answers
                    </p>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
                      {Object.entries(submission.answers as Record<string, unknown>).map(([k, v]) => (
                        <div key={k} className="min-w-0">
                          <dt className="font-mono text-[10px] text-slate-500 truncate">{k}</dt>
                          <dd className="font-semibold text-slate-900 break-words">
                            {Array.isArray(v)
                              ? v.join(', ')
                              : typeof v === 'boolean'
                                ? v
                                  ? 'Yes'
                                  : 'No'
                                : String(v ?? '—')}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

              {submission.textResponse && (
                <p className="text-xs text-gray-600 bg-gray-50 rounded-lg p-2.5">{submission.textResponse}</p>
              )}
              {Array.isArray(submission.evidenceUrls) && submission.evidenceUrls.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {submission.evidenceUrls.map((url: string, idx: number) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-semibold hover:underline"
                    >
                      View evidence #{idx + 1}
                    </a>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-end gap-2 pt-1">
                <FormField
                  className="flex-1 min-w-[200px]"
                  label="Reviewer notes"
                  tooltip="Write what you checked or what the participant must fix. Required when you request changes or reject; optional when approving."
                >
                  <input
                    value={notesBySubmission[submission.id] ?? ''}
                    onChange={(e) =>
                      setNotesBySubmission((prev) => ({ ...prev, [submission.id]: e.target.value }))
                    }
                    placeholder="Notes for the participant (required for changes requested / reject)…"
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white"
                  />
                </FormField>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {(['APPROVED', 'CHANGES_REQUESTED', 'REJECTED'] as const).map((decision) => (
                    <button
                      key={decision}
                      type="button"
                      disabled={reviewMut.isPending}
                      title={
                        decision === 'APPROVED'
                          ? 'Marks this submission approved and completes the activity for the business.'
                          : decision === 'CHANGES_REQUESTED'
                            ? 'Sends the submission back to the business with your notes so they can fix and resubmit. Notes are required.'
                            : 'Rejects this submission. Notes are required so the business knows why.'
                      }
                      onClick={() => handleDecision(submission.id, decision)}
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-[11px] font-bold border disabled:opacity-50',
                        decision === 'APPROVED'
                          ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          : decision === 'REJECTED'
                            ? 'border-red-200 text-red-600 hover:bg-red-50'
                            : 'border-amber-200 text-amber-700 hover:bg-amber-50',
                      )}
                    >
                      {decision === 'APPROVED'
                        ? 'Approve'
                        : decision === 'REJECTED'
                          ? 'Reject'
                          : 'Request changes'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
