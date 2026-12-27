import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import {
  useEnrolFree,
  useFoundationalActivities,
  useFoundationalCatalog,
  useFoundationalOverview,
  usePauseProgramme,
  useResumeProgramme,
} from '../../services/foundational-programme/hooks'
import FoundationalActivityDetail from '../../components/foundational-programme/FoundationalActivityDetail'
import FoundationalOutcome from '../../components/foundational-programme/FoundationalOutcome'
import FoundationalPaymentModal from '../../components/foundational-programme/FoundationalPaymentModal'

const STATUS_STYLES: Record<string, string> = {
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  EXEMPTED: 'bg-violet-50 text-violet-700 border-violet-200',
  AWAITING_VERIFICATION: 'bg-sky-50 text-sky-700 border-sky-200',
  SUBMITTED: 'bg-sky-50 text-sky-700 border-sky-200',
  IN_PROGRESS: 'bg-amber-50 text-amber-700 border-amber-200',
  AVAILABLE: 'bg-orange-50 text-orange-700 border-orange-200',
  CHANGES_REQUESTED: 'bg-amber-50 text-amber-700 border-amber-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
  OVERDUE: 'bg-red-50 text-red-700 border-red-200',
  LOCKED: 'bg-slate-100 text-slate-500 border-slate-200',
  CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
}

const STATUS_LABEL: Record<string, string> = {
  COMPLETED: 'Completed',
  EXEMPTED: 'Exempted',
  AWAITING_VERIFICATION: 'Awaiting verification',
  SUBMITTED: 'Submitted',
  IN_PROGRESS: 'In progress',
  AVAILABLE: 'Available',
  CHANGES_REQUESTED: 'Changes requested',
  REJECTED: 'Rejected',
  OVERDUE: 'Overdue',
  LOCKED: 'Locked',
  CANCELLED: 'Cancelled',
}

function ProgressRing({ percent }: { percent: number }) {
  const radius = 46
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (Math.min(100, Math.max(0, percent)) / 100) * circumference
  return (
    <div className="relative w-28 h-28 shrink-0">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="#fee2d5" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="#ea580c"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-2xl font-black text-gray-900">{percent}%</span>
      </div>
    </div>
  )
}

export default function FoundationalProgrammePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const activityMatch = location.pathname.match(/^\/dashboard\/foundational\/activities\/([^/]+)/)
  const showOutcome = new URLSearchParams(location.search).get('view') === 'outcome'

  const { data: overviewRes, isLoading, refetch } = useFoundationalOverview()
  const { data: activitiesRes } = useFoundationalActivities()
  const { data: catalogRes } = useFoundationalCatalog()
  const pause = usePauseProgramme()
  const resume = useResumeProgramme()
  const enrolFree = useEnrolFree()
  const overview = overviewRes?.data
  const activities = activitiesRes?.data
  const catalogProgrammes = catalogRes?.data ?? []

  const [showReEnrolPicker, setShowReEnrolPicker] = useState(false)
  const [activityFilter, setActivityFilter] = useState<'ALL' | 'OUTSTANDING' | 'EXTERNAL' | 'AWAITING'>('ALL')
  const [enrolError, setEnrolError] = useState<string | null>(null)
  const [checkoutTarget, setCheckoutTarget] = useState<{
    programmeId: string
    optionId: string
    programmeName: string
    optionName: string
    amount: number
    currency: string
  } | null>(null)

  const errorText = (err: any) => {
    const raw = err?.response?.data?.message
    return Array.isArray(raw) ? raw.join(', ') : raw || err?.message || 'Could not start your enrolment.'
  }

  const isFreeOption = (programme: { requiresPayment?: boolean }, option: { price: number }) =>
    programme.requiresPayment === false || !(option.price > 0)

  const startEnrolment = async (
    programme: { id: string; name: string; requiresPayment?: boolean },
    option: { id: string; name: string; price: number; currency: string },
  ) => {
    setEnrolError(null)
    if (isFreeOption(programme, option)) {
      try {
        await enrolFree.mutateAsync({ programmeId: programme.id, optionId: option.id })
        await refetch()
      } catch (err: any) {
        setEnrolError(errorText(err))
      }
      return
    }
    setCheckoutTarget({
      programmeId: programme.id,
      optionId: option.id,
      programmeName: programme.name,
      optionName: option.name,
      amount: option.price,
      currency: option.currency,
    })
  }

  // Honour an option pre-selected from /pricing or /foundational-access when an
  // already-logged-in business clicks through into /dashboard/foundational.
  useEffect(() => {
    if (isLoading || catalogProgrammes.length === 0) return
    const canPurchase = !overview || overview.canReEnrol
    if (!canPurchase) return
    try {
      const raw = sessionStorage.getItem('mcom_onboarding_intent')
      if (!raw) return
      const parsed = JSON.parse(raw)
      if (parsed?.route !== 'FOUNDATIONAL_ACCESS' || !parsed.programmeId || !parsed.optionId) return
      const prog = catalogProgrammes.find((p) => p.id === parsed.programmeId)
      const opt = prog?.options.find((o) => o.id === parsed.optionId)
      if (prog && opt) {
        sessionStorage.removeItem('mcom_onboarding_intent')
        if (isFreeOption(prog, opt)) {
          setEnrolError(null)
          void enrolFree
            .mutateAsync({ programmeId: prog.id, optionId: opt.id })
            .then(() => refetch())
            .catch((err: any) => setEnrolError(errorText(err)))
          return
        }
        setCheckoutTarget({
          programmeId: prog.id,
          optionId: opt.id,
          programmeName: prog.name,
          optionName: opt.name,
          amount: opt.price,
          currency: opt.currency,
        })
      }
    } catch {
      // ignore storage errors
    }
  }, [isLoading, overview, catalogProgrammes])

  if (activityMatch) {
    return <FoundationalActivityDetail activityId={decodeURIComponent(activityMatch[1])} />
  }
  if (showOutcome) {
    return <FoundationalOutcome />
  }

  if (isLoading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-gray-400">
        <RefreshCw className="w-5 h-5 animate-spin" /> Loading your programme…
      </div>
    )
  }

  if (!overview) {
    return (
      <div className="space-y-5">
        {enrolError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
            {enrolError}
          </div>
        )}
        <div className="rounded-3xl border border-gray-100 bg-white p-8 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
            <GraduationCap className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">Start the Foundational Access Programme</h2>
            <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
              A structured, time-boxed programme that helps you build your business foundation and get tailored next-step recommendations.
            </p>
          </div>
          {catalogProgrammes.length === 0 ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                to="/foundational-access"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold"
              >
                Learn more <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/dashboard/access-passes"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-sm font-bold hover:bg-gray-50"
              >
                Browse access passes
              </Link>
            </div>
          ) : (
            <div className="space-y-4 text-left max-w-3xl mx-auto pt-2">
              {catalogProgrammes.map((programme) => (
                <div key={programme.id} className="rounded-2xl border border-gray-200 p-5 space-y-3">
                  <div>
                    <h3 className="font-bold text-gray-900">{programme.name}</h3>
                    <p className="text-xs text-gray-500 mt-0.5">{programme.shortDescription || programme.description}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {programme.options.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        disabled={enrolFree.isPending}
                        onClick={() => void startEnrolment(programme, option)}
                        className="text-left rounded-xl border border-gray-200 hover:border-orange-500 hover:bg-orange-50/40 p-4 transition-all disabled:opacity-60"
                      >
                        <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">{option.name}</div>
                        <div className="mt-1 text-xl font-black text-gray-900">
                          {isFreeOption(programme, option)
                            ? 'Free'
                            : `£${Number(option.price).toFixed(2)}`}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5">
                          {option.durationDays} days
                          {isFreeOption(programme, option) ? ' · no payment required' : ''}
                        </div>
                        <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-orange-600">
                          Enrol now <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {checkoutTarget && (
          <FoundationalPaymentModal
            {...checkoutTarget}
            onClose={() => setCheckoutTarget(null)}
            onSuccess={() => {
              setCheckoutTarget(null)
              refetch()
            }}
          />
        )}
      </div>
    )
  }

  const allActivities = (activities?.sections ?? []).flatMap((section) => section.activities)
  const awaitingVerificationCount = allActivities.filter((activity) =>
    ['SUBMITTED', 'AWAITING_VERIFICATION'].includes(activity.status),
  ).length
  const externalCount = allActivities.filter(
    (activity) => activity.deliveryLocation !== 'CHS',
  ).length
  const outstandingCount = allActivities.filter(
    (activity) => !['COMPLETED', 'EXEMPTED', 'CANCELLED'].includes(activity.status),
  ).length
  const matchesActivityFilter = (activity: (typeof allActivities)[number]) => {
    if (activityFilter === 'OUTSTANDING') {
      return !['COMPLETED', 'EXEMPTED', 'CANCELLED'].includes(activity.status)
    }
    if (activityFilter === 'EXTERNAL') return activity.deliveryLocation !== 'CHS'
    if (activityFilter === 'AWAITING') {
      return ['SUBMITTED', 'AWAITING_VERIFICATION'].includes(activity.status)
    }
    return true
  }
  const filteredSections = (activities?.sections ?? [])
    .map((section) => ({
      ...section,
      activities: section.activities.filter(matchesActivityFilter),
    }))
    .filter((section) => section.activities.length > 0)

  const statusBadge =
    overview.status === 'ACTIVE'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : overview.status === 'COMPLETED'
        ? 'bg-orange-50 text-orange-700 border-orange-200'
        : overview.status === 'PAUSED'
          ? 'bg-amber-50 text-amber-700 border-amber-200'
          : 'bg-slate-100 text-slate-600 border-slate-200'

  return (
    <div className="space-y-5">
      {enrolError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
          {enrolError}
        </div>
      )}
      <div className="rounded-3xl bg-white border border-gray-100 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <ProgressRing percent={overview.progressPercent} />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-orange-600">
                Foundational Access Programme
              </p>
              <span className={cn('px-2.5 py-0.5 rounded-full border text-[11px] font-bold', statusBadge)}>
                {overview.status.replace(/_/g, ' ')}
              </span>
              {overview.earlyCompletion && (
                <span className="px-2.5 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-[11px] font-bold text-orange-700">
                  Completed early
                </span>
              )}
            </div>
            <h1 className="text-2xl font-black text-gray-900 mt-1 tracking-tight">
              {overview.programmeName}
            </h1>
            <p className="text-sm text-gray-500">
              {overview.optionName} · {overview.durationDays} days
              {overview.startsAt && overview.endsAt ? (
                <>
                  {' '}· {new Date(overview.startsAt).toLocaleDateString()} –{' '}
                  {new Date(overview.endsAt).toLocaleDateString()}
                </>
              ) : null}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-gray-50 border border-gray-200 font-semibold text-gray-700">
                {overview.mandatoryCompleted}/{overview.mandatoryTotal} required activities
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-gray-50 border border-gray-200 font-semibold text-gray-700">
                {overview.activitiesCompleted} completed
              </span>
              {overview.daysRemaining !== null && overview.status === 'ACTIVE' && (
                <span className="px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-200 font-semibold text-orange-700 inline-flex items-center gap-1">
                  <CalendarClock className="w-3.5 h-3.5" /> {overview.daysRemaining} days remaining
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            {overview.nextActivity && overview.isEditable && (
              <button
                type="button"
                onClick={() =>
                  navigate(`/dashboard/foundational/activities/${overview.nextActivity!.activityId}`)
                }
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold"
              >
                <Play className="w-4 h-4" /> Continue programme
              </button>
            )}
            {(overview.status === 'COMPLETED' || overview.recommendationsReady) && (
              <button
                type="button"
                onClick={() => navigate('/dashboard/foundational?view=outcome')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold"
              >
                <Award className="w-4 h-4" /> View outcome & recommendations
              </button>
            )}
            {overview.isEditable && overview.allowParticipantPause && (
              <button
                type="button"
                disabled={pause.isPending}
                onClick={async () => {
                  await pause.mutateAsync(undefined)
                  refetch()
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-xs font-bold hover:bg-gray-50"
              >
                <Pause className="w-3.5 h-3.5" /> Pause programme
              </button>
            )}
            {overview.status === 'PAUSED' && overview.allowParticipantPause && (
              <button
                type="button"
                disabled={resume.isPending}
                onClick={async () => {
                  await resume.mutateAsync(undefined)
                  refetch()
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold"
              >
                <Play className="w-3.5 h-3.5" /> Resume programme
              </button>
            )}
          </div>
        </div>

        {overview.status === 'PAUSED' && (
          <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-800 flex items-center gap-2">
            <Pause className="w-4 h-4" />{' '}
            {overview.allowParticipantPause
              ? 'Your programme is paused — dates and deadlines are frozen. Resume anytime when you are ready to continue.'
              : 'Your programme is paused — dates and deadlines are frozen. Contact your Account Manager or support to resume.'}
          </div>
        )}
        {overview.status === 'AWAITING_FINAL_REVIEW' && (
          <div className="mt-4 rounded-xl bg-sky-50 border border-sky-200 p-3.5 text-xs text-sky-800 flex items-center gap-2">
            <Clock className="w-4 h-4" /> All required activities are complete. Your programme is awaiting final review.
          </div>
        )}
        {(overview.status === 'EXPIRED' || overview.status === 'WITHDRAWN') && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700 flex items-center justify-between gap-2">
              <span>This programme has ended. Your activity history and outcome remain available read-only.</span>
              {overview.canReEnrol && (
                <button
                  type="button"
                  onClick={() => setShowReEnrolPicker((v) => !v)}
                  className="font-bold text-orange-600 hover:underline shrink-0"
                >
                  {showReEnrolPicker ? 'Hide options' : 'Re-enrol'}
                </button>
              )}
            </div>
            {showReEnrolPicker && overview.canReEnrol && catalogProgrammes.length > 0 && (
              <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4 space-y-3">
                <p className="text-xs font-bold text-gray-900">Choose a duration option to re-enrol</p>
                {catalogProgrammes.map((programme) => (
                  <div key={programme.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {programme.options.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        disabled={enrolFree.isPending}
                        onClick={() => void startEnrolment(programme, option)}
                        className="text-left rounded-xl border border-gray-200 bg-white hover:border-orange-500 p-3 transition-all disabled:opacity-60"
                      >
                        <div className="text-[11px] font-bold text-gray-500">{programme.name} · {option.name}</div>
                        <div className="text-lg font-black text-gray-900 mt-0.5">
                          {isFreeOption(programme, option)
                            ? 'Free'
                            : `£${Number(option.price).toFixed(2)}`}
                        </div>
                        <div className="text-[11px] text-orange-600 font-bold mt-1">{option.durationDays} days →</div>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {!overview.isEditable && overview.status !== 'COMPLETED' && overview.status !== 'PAUSED' && overview.status !== 'EXPIRED' && overview.status !== 'AWAITING_FINAL_REVIEW' && (
          <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
            Status: {overview.status.replace(/_/g, ' ')} · Payment: {overview.paymentStatus}. This view is read-only.
          </div>
        )}
      </div>

      {overview.nextActivity && overview.isEditable && (
        <div className="rounded-2xl bg-gradient-to-r from-orange-600 to-amber-600 text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-orange-100">Next recommended activity</p>
              <p className="font-bold text-base">{overview.nextActivity.title || 'Continue your programme'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              navigate(`/dashboard/foundational/activities/${overview.nextActivity!.activityId}`)
            }
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-orange-700 text-xs font-bold hover:bg-orange-50"
          >
            Open activity <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'ALL', label: `All (${allActivities.length})` },
            { id: 'OUTSTANDING', label: `Outstanding (${outstandingCount})` },
            { id: 'EXTERNAL', label: `External / Hybrid (${externalCount})` },
            { id: 'AWAITING', label: `Awaiting verification (${awaitingVerificationCount})` },
          ] as const
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setActivityFilter(chip.id)}
            className={cn(
              'px-3 py-1.5 rounded-full border text-[11px] font-bold transition-colors',
              activityFilter === chip.id
                ? 'border-orange-500 bg-orange-50 text-orange-700'
                : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50',
            )}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filteredSections.map((section) => (
          <div key={section.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-gray-900">{section.title}</h2>
                  {section.isMandatory && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                      Mandatory
                    </span>
                  )}
                </div>
                {section.description && <p className="text-xs text-gray-500 mt-0.5">{section.description}</p>}
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-gray-700">
                  {section.mandatoryCompleted}/{section.mandatoryTotal} required done
                </p>
                <p className="text-[11px] text-gray-400">{section.progressPercent}% complete</p>
              </div>
            </div>
            <div className="divide-y divide-gray-100">
              {section.activities.map((activity) => {
                const locked = activity.status === 'LOCKED'
                const content = (
                  <div
                    className={cn(
                      'p-4 sm:px-5 flex items-center justify-between gap-3 transition-colors',
                      !locked && 'hover:bg-gray-50/70 cursor-pointer',
                    )}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={cn(
                          'w-8 h-8 rounded-xl border flex items-center justify-center shrink-0',
                          STATUS_STYLES[activity.status] || 'bg-gray-50 text-gray-500 border-gray-200',
                        )}
                      >
                        {activity.status === 'COMPLETED' || activity.status === 'EXEMPTED' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : locked ? (
                          <Lock className="w-4 h-4" />
                        ) : (
                          <Clock className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-900 truncate">{activity.title}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-gray-400">
                          <span>{activity.activityType.replace(/_/g, ' ')}</span>
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded border text-[10px] font-bold',
                              activity.deliveryLocation === 'CHS'
                                ? 'border-slate-200 bg-slate-50 text-slate-600'
                                : activity.deliveryLocation === 'HYBRID'
                                  ? 'border-violet-200 bg-violet-50 text-violet-700'
                                  : 'border-sky-200 bg-sky-50 text-sky-700',
                            )}
                          >
                            {activity.deliveryLocation}
                          </span>
                          {activity.isMandatory && <span className="text-red-500 font-semibold">Required</span>}
                          {activity.dueAt && (
                            <span>
                              Due {new Date(activity.dueAt).toLocaleDateString()}
                            </span>
                          )}
                          {activity.estimatedMinutes ? <span>~{activity.estimatedMinutes} min</span> : null}
                        </div>
                      </div>
                    </div>
                    <span
                      className={cn(
                        'px-2.5 py-1 rounded-full border text-[11px] font-bold whitespace-nowrap',
                        STATUS_STYLES[activity.status] || 'bg-gray-50 text-gray-600 border-gray-200',
                      )}
                    >
                      {STATUS_LABEL[activity.status] || activity.status}
                    </span>
                  </div>
                )
                return locked ? (
                  <div key={activity.activityId}>{content}</div>
                ) : (
                  <Link
                    key={activity.activityId}
                    to={`/dashboard/foundational/activities/${activity.activityId}`}
                    className="block"
                  >
                    {content}
                  </Link>
                )
              })}
              {section.activities.length === 0 && (
                <div className="p-5 text-xs text-gray-400">No activities in this section.</div>
              )}
            </div>
          </div>
        ))}
        {filteredSections.length === 0 && allActivities.length > 0 && (
          <div className="rounded-2xl border border-gray-100 bg-white p-6 text-center text-xs text-gray-400">
            No activities match this filter.
          </div>
        )}
      </div>
      {checkoutTarget && (
        <FoundationalPaymentModal
          {...checkoutTarget}
          onClose={() => setCheckoutTarget(null)}
          onSuccess={() => {
            setCheckoutTarget(null)
            setShowReEnrolPicker(false)
            refetch()
          }}
        />
      )}
    </div>
  )
}
