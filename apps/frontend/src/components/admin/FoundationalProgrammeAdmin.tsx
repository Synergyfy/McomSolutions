import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  GitBranch,
  GraduationCap,
  Layers,
  ListChecks,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  Settings2,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import {
  useAdminProgramme,
  useAdminProgrammeAnalytics,
  useAdminProgrammes,
  useFoundationalAdminMutation,
} from '../../services/foundational-programme/admin-hooks'
import {
  foundationalAdminApi,
  type AdminFoundationalProgramme,
} from '../../services/foundational-programme/admin-api'
import FieldTooltip from '../common/FieldTooltip'
import { FormField, FormFootnote, FormModal } from '../foundational-programme/admin/AdminFormUi'
import type { ValidationAction } from '../foundational-programme/admin/validation-messages'
import ContentBuilderPanel from '../foundational-programme/admin/ContentBuilderPanel'
import ProgressionRulesPanel from '../foundational-programme/admin/ProgressionRulesPanel'
import {
  ParticipantsPanel,
  ReviewQueuePanel,
} from '../foundational-programme/admin/ParticipantsReviewPanel'

const WIZARD_STEPS = [
  {
    id: 'details',
    label: 'Details & Pricing',
    shortLabel: 'Details',
    group: 'setup',
    icon: Settings2,
    description:
      'Set the programme name, delivery mode, description, price, duration, and included features.',
  },
  {
    id: 'builder',
    label: 'Content Builder',
    shortLabel: 'Content',
    group: 'setup',
    icon: Layers,
    description:
      'Build sections, activities, and questions in a draft, then publish to make changes live.',
  },
  {
    id: 'rules',
    label: 'Progression Rules',
    shortLabel: 'Rules',
    group: 'setup',
    icon: GitBranch,
    description:
      'Define WHEN → THEN rules that recommend an Access Pass, Membership, or next step based on answers or scores.',
  },
  {
    id: 'participants',
    label: 'Participants',
    shortLabel: 'Participants',
    group: 'operations',
    icon: Users,
    description:
      'Manage enrolled businesses — verify or exempt activities, pause or extend time, send updates, and assign staff.',
  },
  {
    id: 'reviews',
    label: 'Reviews',
    shortLabel: 'Reviews',
    group: 'operations',
    icon: ClipboardCheck,
    description:
      'Approve, request changes on, or reject participant submissions awaiting staff verification.',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    shortLabel: 'Analytics',
    group: 'operations',
    icon: BarChart3,
    description:
      'Track enrolments, completion rates, revenue, and recommended outcomes for this programme.',
  },
] as const

type WizardStepId = (typeof WIZARD_STEPS)[number]['id']

const DEFAULT_PROGRAMME = {
  name: 'Foundational Access Programme',
  slug: 'foundational-access-programme',
  shortDescription: 'Build your business foundation with CHS.',
  description:
    'A structured, time-boxed programme of activities that helps CHS understand your business, helps you build your foundation, and recommends your right next step.',
  deliveryMode: 'HYBRID',
  price: 90,
  currency: 'GBP',
  durationDays: 30,
  features: [
    'Structured 30-day business foundation roadmap',
    'Guided activities, assessments, and progress tracking',
    'Tailored next-step recommendations on completion',
  ],
}

const DELIVERY_MODE_LABELS: Record<'CHS' | 'EXTERNAL' | 'HYBRID', string> = {
  HYBRID: 'Hybrid delivery',
  CHS: 'CHS internal',
  EXTERNAL: 'External delivery',
}

const STATUS_BADGE_CLASSES: Record<string, string> = {
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DRAFT: 'bg-amber-50 text-amber-700 border-amber-200',
  PAUSED: 'bg-orange-50 text-orange-700 border-orange-200',
  ARCHIVED: 'bg-gray-100 text-gray-600 border-gray-200',
}

interface ProgrammeFormFieldsProps {
  name: string
  onNameChange: (value: string) => void
  shortDescription: string
  onShortDescriptionChange: (value: string) => void
  description: string
  onDescriptionChange: (value: string) => void
  deliveryMode: 'CHS' | 'EXTERNAL' | 'HYBRID'
  onDeliveryModeChange: (value: 'CHS' | 'EXTERNAL' | 'HYBRID') => void
  price: string
  onPriceChange: (value: string) => void
  durationDays: string
  onDurationDaysChange: (value: string) => void
}

function ProgrammeFormFields({
  name,
  onNameChange,
  shortDescription,
  onShortDescriptionChange,
  description,
  onDescriptionChange,
  deliveryMode,
  onDeliveryModeChange,
  price,
  onPriceChange,
  durationDays,
  onDurationDaysChange,
}: ProgrammeFormFieldsProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <FormField
          label="Programme name"
          tooltip="The public name businesses see, e.g. 'Foundational Access — Retail Sprint'. Keep it short and easy to understand."
          required
        >
          <input
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="e.g. Foundational Access — Retail Sprint"
            className="w-full px-3 py-2 rounded-xl border border-gray-200"
          />
        </FormField>
        <FormField
          label="Delivery mode"
          tooltip="Where participants do the activities: CHS internal = all on this platform; External = done elsewhere and recorded here; Hybrid = a mix of both. It helps staff and participants know what to expect."
        >
          <select
            value={deliveryMode}
            onChange={(e) => onDeliveryModeChange(e.target.value as 'CHS' | 'EXTERNAL' | 'HYBRID')}
            className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
          >
            <option value="HYBRID">Hybrid delivery (CHS + External)</option>
            <option value="CHS">CHS internal only (all on this platform)</option>
            <option value="EXTERNAL">External delivery (done elsewhere)</option>
          </select>
        </FormField>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField
          label="Price (GBP)"
          tooltip="One-off price in pounds a business pays to enrol in this programme. Enter 0 to offer it for free."
          required
        >
          <input
            type="number"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => onPriceChange(e.target.value)}
            placeholder="e.g. 90"
            className="w-full px-3 py-2 rounded-xl border border-gray-200"
          />
        </FormField>
        <FormField
          label="Duration (days)"
          tooltip="How many days a business gets to complete the programme from the day they enrol."
          required
        >
          <input
            type="number"
            min={1}
            value={durationDays}
            onChange={(e) => onDurationDaysChange(e.target.value)}
            placeholder="e.g. 30"
            className="w-full px-3 py-2 rounded-xl border border-gray-200"
          />
        </FormField>
      </div>
      <FormField
        label="Short summary (optional)"
        tooltip="A one-line summary shown on programme cards and listings. If you leave it blank, the full description is used instead."
      >
        <input
          value={shortDescription}
          onChange={(e) => onShortDescriptionChange(e.target.value)}
          placeholder="One sentence about what the programme helps a business do"
          className="w-full px-3 py-2 rounded-xl border border-gray-200"
        />
      </FormField>
      <FormField
        label="Full description & goals"
        tooltip="Explain what the programme is and what a business will achieve. Shown on the public programme page and used by staff when recommending it."
        required
      >
        <textarea
          rows={4}
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          placeholder="What is this programme, who is it for, and what will participants achieve?"
          className="w-full px-3 py-2 rounded-xl border border-gray-200"
        />
      </FormField>
    </div>
  )
}

function formatProgrammePriceSummary(programme: AdminFoundationalProgramme): string {
  const price = Number(programme.price ?? 0)
  const days = Number(programme.durationDays ?? 30)
  const priceLabel = price <= 0 ? 'Free' : `£${price.toFixed(2)}`
  return `${priceLabel} · ${days} days`
}

export default function FoundationalProgrammeAdmin() {
  const [searchParams, setSearchParams] = useSearchParams()

  // URL is the single source of truth:
  // - No `programme` param -> Programmes overview list
  // - With `programme=<id>&step=<step>` -> Programme configuration wizard
  const selectedProgrammeId = searchParams.get('programme')
  const rawStep = searchParams.get('step') as WizardStepId | null
  const step: WizardStepId =
    rawStep && WIZARD_STEPS.some((s) => s.id === rawStep) ? rawStep : 'details'

  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const openProgrammeWizard = (programmeId: string, nextStep: WizardStepId = 'details') => {
    setError(null)
    setMessage(null)
    setSelectedVersionId(null)
    setSearchParams((prev) => {
      const nextParams = new URLSearchParams(prev)
      nextParams.delete('tab')
      nextParams.set('programme', programmeId)
      nextParams.set('step', nextStep)
      return nextParams
    })
  }

  const closeProgrammeWizard = () => {
    setError(null)
    setMessage(null)
    setSelectedVersionId(null)
    setSearchParams((prev) => {
      const nextParams = new URLSearchParams(prev)
      nextParams.delete('programme')
      nextParams.delete('step')
      nextParams.delete('tab')
      return nextParams
    })
  }

  const selectStep = (next: WizardStepId) => {
    setSearchParams(
      (prev) => {
        const nextParams = new URLSearchParams(prev)
        nextParams.set('step', next)
        return nextParams
      },
      { replace: true },
    )
  }

  // Custom programme creation modal
  const [showNewProgramme, setShowNewProgramme] = useState(false)
  const [newProgName, setNewProgName] = useState('')
  const [newProgShort, setNewProgShort] = useState('')
  const [newProgDesc, setNewProgDesc] = useState('')
  const [newProgDelivery, setNewProgDelivery] = useState<'CHS' | 'EXTERNAL' | 'HYBRID'>('HYBRID')
  const [newProgPrice, setNewProgPrice] = useState('90')
  const [newProgDays, setNewProgDays] = useState('30')

  // Inline details, pricing & features form state for the active programme
  const [editProgName, setEditProgName] = useState('')
  const [editProgShort, setEditProgShort] = useState('')
  const [editProgDesc, setEditProgDesc] = useState('')
  const [editProgDelivery, setEditProgDelivery] = useState<'CHS' | 'EXTERNAL' | 'HYBRID'>('HYBRID')
  const [editProgPrice, setEditProgPrice] = useState('0')
  const [editProgDays, setEditProgDays] = useState('30')
  const [editProgFeatures, setEditProgFeatures] = useState<string[]>([])
  const [newFeatureInput, setNewFeatureInput] = useState('')

  // Validation checklist "Edit this rule" deep-link request for the Rules step.
  const [requestedRuleName, setRequestedRuleName] = useState<string | null>(null)

  const programmes = useAdminProgrammes()
  const list = programmes.data?.data ?? []

  const selectedProgrammeDetail = useAdminProgramme(selectedProgrammeId ?? undefined)
  const listProgramme = selectedProgrammeId
    ? list.find((p) => p.id === selectedProgrammeId) ?? null
    : null
  const activeProgramme: AdminFoundationalProgramme | null =
    selectedProgrammeDetail.data?.data ?? listProgramme

  // Keep details form synced with active programme data
  useEffect(() => {
    if (!activeProgramme) return
    setEditProgName(activeProgramme.name ?? '')
    setEditProgShort(activeProgramme.shortDescription ?? '')
    setEditProgDesc(activeProgramme.description ?? '')
    setEditProgDelivery(activeProgramme.deliveryMode ?? 'HYBRID')
    setEditProgPrice(String(activeProgramme.price ?? 0))
    setEditProgDays(String(activeProgramme.durationDays ?? 30))
    setEditProgFeatures(Array.isArray(activeProgramme.features) ? activeProgramme.features : [])
    setNewFeatureInput('')
  }, [
    activeProgramme?.id,
    activeProgramme?.name,
    activeProgramme?.shortDescription,
    activeProgramme?.description,
    activeProgramme?.deliveryMode,
    activeProgramme?.price,
    activeProgramme?.durationDays,
    activeProgramme?.features,
  ])

  // Resolve preferred version (DRAFT > currentVersion > first) for the active programme
  const versions = activeProgramme?.versions ?? []
  useEffect(() => {
    if (!selectedProgrammeId || !activeProgramme) return
    const preferred =
      (selectedVersionId && versions.some((v) => v.id === selectedVersionId)
        ? selectedVersionId
        : null) ??
      versions.find((v) => v.status === 'DRAFT')?.id ??
      activeProgramme.currentVersion?.id ??
      versions[0]?.id ??
      null
    if (preferred && preferred !== selectedVersionId) {
      setSelectedVersionId(preferred)
    }
  }, [selectedProgrammeId, activeProgramme, versions, selectedVersionId])

  const analytics = useAdminProgrammeAnalytics(
    selectedProgrammeId && step === 'analytics' ? selectedProgrammeId : undefined,
  )

  const createProgramme = useFoundationalAdminMutation((data: Record<string, unknown>) =>
    foundationalAdminApi.createProgramme(data),
  )
  const updateProgramme = useFoundationalAdminMutation(
    ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.updateProgramme(id, data),
  )
  const deleteProgramme = useFoundationalAdminMutation((id: string) =>
    foundationalAdminApi.deleteProgramme(id),
  )

  const handleFeedback = (msg: { ok?: string; err?: string }) => {
    setError(msg.err ?? null)
    setMessage(msg.ok ?? null)
  }

  const run = async (fn: () => Promise<unknown>, successText: string) => {
    setError(null)
    setMessage(null)
    try {
      await fn()
      setMessage(successText)
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(Array.isArray(raw) ? raw.join('; ') : raw || err?.message || 'Action failed')
    }
  }

  const createDefaultProgramme = () =>
    run(async () => {
      const res: any = await createProgramme.mutateAsync(DEFAULT_PROGRAMME)
      const id = res?.data?.id
      if (id) {
        openProgrammeWizard(id, 'details')
      }
    }, 'Standard programme created with draft v1.')

  const handleCreateCustomProgramme = () => {
    const parsedPrice = Number(newProgPrice)
    const parsedDays = Number(newProgDays)
    if (!newProgName.trim() || !newProgDesc.trim()) {
      setError('Enter both a programme name and description.')
      return
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Enter a valid non-negative price.')
      return
    }
    if (!Number.isFinite(parsedDays) || parsedDays < 1) {
      setError('Enter a duration of at least 1 day.')
      return
    }
    run(async () => {
      const res: any = await createProgramme.mutateAsync({
        name: newProgName.trim(),
        shortDescription: newProgShort.trim() || undefined,
        description: newProgDesc.trim(),
        deliveryMode: newProgDelivery,
        price: parsedPrice,
        currency: 'GBP',
        durationDays: Math.round(parsedDays),
      })
      setShowNewProgramme(false)
      setNewProgName('')
      setNewProgShort('')
      setNewProgDesc('')
      setNewProgPrice('90')
      setNewProgDays('30')
      if (res?.data?.id) {
        openProgrammeWizard(res.data.id, 'details')
      }
    }, 'Programme created with draft v1.')
  }

  const handleAddFeature = () => {
    const trimmed = newFeatureInput.trim()
    if (!trimmed) return
    setEditProgFeatures((prev) => [...prev, trimmed])
    setNewFeatureInput('')
  }

  const handleRemoveFeature = (index: number) => {
    setEditProgFeatures((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSaveDetails = () => {
    if (!activeProgramme) return
    const parsedPrice = Number(editProgPrice)
    const parsedDays = Number(editProgDays)
    if (!editProgName.trim() || !editProgDesc.trim()) {
      setError('Enter both a programme name and description.')
      return
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Enter a valid non-negative price.')
      return
    }
    if (!Number.isFinite(parsedDays) || parsedDays < 1) {
      setError('Enter a duration of at least 1 day.')
      return
    }
    run(
      () =>
        updateProgramme.mutateAsync({
          id: activeProgramme.id,
          data: {
            name: editProgName.trim(),
            shortDescription: editProgShort.trim(),
            description: editProgDesc.trim(),
            deliveryMode: editProgDelivery,
            price: parsedPrice,
            durationDays: Math.round(parsedDays),
            features: editProgFeatures.map((item) => item.trim()).filter(Boolean),
          },
        }),
      'Programme details, pricing and features updated.',
    )
  }

  const handleValidationGoTo = (
    targetStep: 'programmes' | 'content' | 'rules',
    action?: ValidationAction,
  ) => {
    handleFeedback({})
    if (targetStep === 'programmes') {
      selectStep('details')
      return
    }
    if (targetStep === 'rules') {
      setRequestedRuleName(action?.kind === 'edit-rule' ? action.name ?? null : null)
      selectStep('rules')
      return
    }
    selectStep('builder')
  }

  const savedFeatures = Array.isArray(activeProgramme?.features) ? activeProgramme.features : []
  const featuresDirty =
    editProgFeatures.length !== savedFeatures.length ||
    editProgFeatures.some((item, idx) => item !== savedFeatures[idx])

  const detailsDirty =
    !!activeProgramme &&
    (editProgName !== (activeProgramme.name ?? '') ||
      editProgShort !== (activeProgramme.shortDescription ?? '') ||
      editProgDesc !== (activeProgramme.description ?? '') ||
      editProgDelivery !== (activeProgramme.deliveryMode ?? 'HYBRID') ||
      Number(editProgPrice) !== Number(activeProgramme.price ?? 0) ||
      Number(editProgDays) !== Number(activeProgramme.durationDays ?? 30) ||
      featuresDirty)

  // ─── VIEW 1: Programmes Overview ────────────────────────────────────────────
  if (!selectedProgrammeId) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-gray-900">Your Foundational Programmes</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Click any programme to open its configuration wizard — pricing, features, content
              builder, rules, participants, reviews and analytics are all inside.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {list.length === 0 && (
              <button
                type="button"
                onClick={createDefaultProgramme}
                disabled={createProgramme.isPending}
                title="Creates the standard programme with draft v1 and default pricing automatically"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold disabled:opacity-60"
              >
                {createProgramme.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                Seed standard programme
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowNewProgramme(true)}
              title="Create a new Foundational Access programme and open its setup wizard"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" /> New programme
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}
        {message && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {message}
          </div>
        )}

        {programmes.isLoading ? (
          <div className="py-12 text-center text-sm text-gray-400">Loading programmes…</div>
        ) : list.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-gray-900">No foundational programmes yet</p>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Create a custom programme from scratch, or seed the standard Foundational Access
                Programme to get started quickly.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={createDefaultProgramme}
                disabled={createProgramme.isPending}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {createProgramme.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                Seed standard programme
              </button>
              <button
                type="button"
                onClick={() => setShowNewProgramme(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> Create custom programme
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {list.map((programme) => {
              const enrolmentsCount = programme._count?.enrolments ?? 0
              const hasDraft = (programme.versions ?? []).some((v) => v.status === 'DRAFT')
              return (
                <button
                  key={programme.id}
                  type="button"
                  onClick={() => openProgrammeWizard(programme.id, 'details')}
                  className="group text-left rounded-2xl border border-gray-200 bg-white p-5 shadow-sm hover:border-orange-300 hover:shadow-md transition-all flex flex-col justify-between gap-4 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600 group-hover:bg-orange-600 group-hover:text-white transition-colors">
                          <GraduationCap className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-bold text-gray-900 text-sm truncate group-hover:text-orange-700 transition-colors">
                            {programme.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase',
                                STATUS_BADGE_CLASSES[programme.status] ??
                                  'bg-gray-100 text-gray-600 border-gray-200',
                              )}
                            >
                              {programme.status}
                            </span>
                            {programme.currentVersion && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[10px] font-bold text-emerald-700">
                                v{programme.currentVersion.versionNumber} live
                              </span>
                            )}
                            {hasDraft && !programme.currentVersion && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-[10px] font-bold text-amber-700">
                                Draft only
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-orange-600 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                    </div>

                    <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed">
                      {programme.shortDescription || programme.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5 text-gray-600">
                      <span className="px-2 py-0.5 rounded-lg bg-gray-50 border border-gray-100 font-semibold">
                        {DELIVERY_MODE_LABELS[programme.deliveryMode] ?? programme.deliveryMode}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-gray-50 border border-gray-100 font-semibold">
                        {formatProgrammePriceSummary(programme)}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-gray-50 border border-gray-100 font-semibold">
                        {enrolmentsCount} enrolled
                      </span>
                    </div>
                    <span className="font-bold text-orange-600 inline-flex items-center gap-1">
                      Configure <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {showNewProgramme && (
          <FormModal
            title="New foundational programme"
            subtitle="Create a programme and open its configuration wizard right away."
            icon={GraduationCap}
            onClose={() => setShowNewProgramme(false)}
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setShowNewProgramme(false)}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateCustomProgramme}
                  disabled={createProgramme.isPending}
                  className="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold disabled:opacity-60"
                >
                  {createProgramme.isPending ? 'Creating…' : 'Create & configure'}
                </button>
              </>
            }
          >
            <ProgrammeFormFields
              name={newProgName}
              onNameChange={setNewProgName}
              shortDescription={newProgShort}
              onShortDescriptionChange={setNewProgShort}
              description={newProgDesc}
              onDescriptionChange={setNewProgDesc}
              deliveryMode={newProgDelivery}
              onDeliveryModeChange={setNewProgDelivery}
              price={newProgPrice}
              onPriceChange={setNewProgPrice}
              durationDays={newProgDays}
              onDurationDaysChange={setNewProgDays}
            />
            <FormFootnote>
              Creates a new programme with an empty draft version (v1) and opens its setup wizard.
              It stays hidden from businesses until you build content and publish the draft.
            </FormFootnote>
          </FormModal>
        )}
      </div>
    )
  }

  // ─── VIEW 2: Programme Workspace ────────────────────────────────────────────
  const activeStep = WIZARD_STEPS.find((item) => item.id === step) ?? WIZARD_STEPS[0]
  const setupSteps = WIZARD_STEPS.filter((item) => item.group === 'setup')
  const operationsSteps = WIZARD_STEPS.filter((item) => item.group === 'operations')

  if ((programmes.isLoading || selectedProgrammeDetail.isLoading) && !activeProgramme) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={closeProgrammeWizard}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to all programmes
        </button>
        <div className="py-12 text-center text-sm text-gray-400">Loading programme…</div>
      </div>
    )
  }

  if (!activeProgramme) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center space-y-3">
        <p className="text-sm font-bold text-gray-900">Programme not found</p>
        <p className="text-xs text-gray-500">
          This programme may have been deleted or is no longer available.
        </p>
        <button
          type="button"
          onClick={closeProgrammeWizard}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to all programmes
        </button>
      </div>
    )
  }

  const activeVersionObj = versions.find((v) => v.id === selectedVersionId)

  const renderTabButton = (item: (typeof WIZARD_STEPS)[number]) => {
    const isActive = step === item.id
    return (
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={isActive}
        aria-current={isActive ? 'page' : undefined}
        title={item.description}
        onClick={() => selectStep(item.id)}
        className={cn(
          'relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-bold whitespace-nowrap transition-colors border-b-2 -mb-px',
          isActive
            ? 'border-orange-600 text-orange-700'
            : 'border-transparent text-gray-500 hover:text-gray-900 hover:border-gray-300',
        )}
      >
        <item.icon className={cn('w-3.5 h-3.5', isActive ? 'text-orange-600' : 'text-gray-400')} />
        {item.label}
      </button>
    )
  }

  return (
    <div className="space-y-4">
      {/* Compact Programme Header + Grouped Navigation Tabs */}
      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="px-4 sm:px-5 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={closeProgrammeWizard}
              className="inline-flex items-center gap-1 px-2 py-1 -ml-1.5 rounded-lg text-xs font-bold text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors shrink-0"
              title="Back to all programmes"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Programmes
            </button>
            <span className="text-gray-300 select-none">/</span>
            <h2 className="text-base font-black text-gray-900 truncate">{activeProgramme.name}</h2>
            <span
              className={cn(
                'px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase',
                STATUS_BADGE_CLASSES[activeProgramme.status] ??
                  'bg-gray-100 text-gray-600 border-gray-200',
              )}
            >
              {activeProgramme.status}
            </span>
            {activeProgramme.currentVersion && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[10px] font-bold text-emerald-700">
                v{activeProgramme.currentVersion.versionNumber} live
              </span>
            )}
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-gray-100 text-[10px] font-semibold text-gray-600">
              {DELIVERY_MODE_LABELS[activeProgramme.deliveryMode] ?? activeProgramme.deliveryMode}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {activeProgramme.status === 'PUBLISHED' && (
              <button
                type="button"
                onClick={() =>
                  run(
                    () =>
                      updateProgramme.mutateAsync({
                        id: activeProgramme.id,
                        data: { status: 'PAUSED' },
                      }),
                    'Programme paused for new enrolments.',
                  )
                }
                title="Stops new businesses from joining. Existing participants can continue."
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-200 text-xs font-bold text-amber-700 hover:bg-amber-50"
              >
                <PauseCircle className="w-3.5 h-3.5" /> Pause
              </button>
            )}
            {activeProgramme.status === 'PAUSED' && (
              <button
                type="button"
                onClick={() =>
                  run(
                    () =>
                      updateProgramme.mutateAsync({
                        id: activeProgramme.id,
                        data: { status: 'PUBLISHED' },
                      }),
                    'Programme resumed.',
                  )
                }
                title="Lets new businesses join the programme again."
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
              >
                <PlayCircle className="w-3.5 h-3.5" /> Resume
              </button>
            )}
            {activeProgramme.status !== 'ARCHIVED' && (
              <button
                type="button"
                onClick={() => {
                  if (
                    !window.confirm(
                      `Delete "${activeProgramme.name}"? This cannot be undone.`,
                    )
                  ) {
                    return
                  }
                  run(async () => {
                    await deleteProgramme.mutateAsync(activeProgramme.id)
                    closeProgrammeWizard()
                  }, 'Programme deleted.')
                }}
                title="Deletes this programme. Only use if no one needs the history."
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-bold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
          </div>
        </div>

        {/* Grouped Underline Tabs */}
        <div
          className="px-4 sm:px-5 border-t border-gray-100 flex items-center gap-1 overflow-x-auto"
          role="tablist"
          aria-label="Programme sections"
        >
          <div className="flex items-center gap-0.5">
            {setupSteps.map(renderTabButton)}
          </div>
          <span className="h-4 w-px bg-gray-200 mx-2 shrink-0" aria-hidden="true" />
          <div className="flex items-center gap-0.5">
            {operationsSteps.map(renderTabButton)}
          </div>
        </div>

        {/* Compact Contextual Helper Strip */}
        <div className="px-4 sm:px-5 py-2 bg-gray-50/70 border-t border-gray-100 rounded-b-2xl flex items-center justify-between gap-2 text-[11px] text-gray-500">
          <p className="flex items-center gap-1.5 min-w-0">
            <span className="font-semibold text-gray-700 shrink-0">{activeStep.label}:</span>
            <span className="truncate">{activeStep.description}</span>
            <FieldTooltip text={activeStep.description} label={`About ${activeStep.label}`} />
          </p>
          <span className="hidden md:inline text-[10px] font-semibold text-gray-400 shrink-0">
            {formatProgrammePriceSummary(activeProgramme)}
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="text-red-400 hover:text-red-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {message}
          </span>
          <button type="button" onClick={() => setMessage(null)} className="text-emerald-400 hover:text-emerald-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* STEP 1: Details, Pricing & Features (Unified 2-column layout) */}
      {step === 'details' && (
        <div className="rounded-2xl border border-gray-100 bg-white shadow-sm text-xs">
          <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-gray-900 text-sm">Programme details, pricing &amp; features</h3>
              {detailsDirty && (
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-700">
                  Unsaved changes
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleSaveDetails}
              disabled={updateProgramme.isPending || !detailsDirty}
              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold disabled:opacity-40 transition-colors"
            >
              {updateProgramme.isPending ? 'Saving…' : 'Save changes'}
            </button>
          </div>

          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Core Details & Pricing */}
            <div className="lg:col-span-7 space-y-4">
              <ProgrammeFormFields
                name={editProgName}
                onNameChange={setEditProgName}
                shortDescription={editProgShort}
                onShortDescriptionChange={setEditProgShort}
                description={editProgDesc}
                onDescriptionChange={setEditProgDesc}
                deliveryMode={editProgDelivery}
                onDeliveryModeChange={setEditProgDelivery}
                price={editProgPrice}
                onPriceChange={setEditProgPrice}
                durationDays={editProgDays}
                onDurationDaysChange={setEditProgDays}
              />
              <FormFootnote>
                Updates the programme's public name, price, duration, summary, description and
                delivery mode immediately for new enrolments. Existing participants keep the price,
                duration and content version they joined with.
              </FormFootnote>
            </div>

            {/* Right: Programme Features */}
            <div className="lg:col-span-5 lg:border-l lg:border-gray-100 lg:pl-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900">
                  <ListChecks className="w-4 h-4 text-orange-600" />
                  Included features
                  <FieldTooltip
                    text="Bullet points shown to businesses before they pay. Optional — leave empty if you don't have a list yet."
                    label="About programme features"
                  />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-gray-100 text-gray-500">
                  Optional
                </span>
              </div>
              <p className="text-[11px] text-gray-500 leading-relaxed">
                Highlight what businesses get in this programme. Buyers review this list before enrolling.
              </p>

              <div className="space-y-1.5">
                {editProgFeatures.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-gray-200 px-3 py-4 text-center text-[11px] text-gray-400">
                    No features added yet. Add one below if you want a bullet list on the public card.
                  </p>
                ) : (
                  editProgFeatures.map((feature, index) => (
                    <div
                      key={`${feature}-${index}`}
                      className="flex items-center justify-between gap-2 bg-gray-50 px-3 py-2 rounded-xl"
                    >
                      <span className="text-gray-700 font-medium flex items-center gap-2 min-w-0">
                        <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="truncate">{feature}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFeature(index)}
                        aria-label={`Remove ${feature}`}
                        className="p-1 text-gray-400 hover:text-red-500 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  placeholder="Add a programme feature…"
                  value={newFeatureInput}
                  onChange={(e) => setNewFeatureInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddFeature()
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400"
                />
                <button
                  type="button"
                  onClick={handleAddFeature}
                  aria-label="Add programme feature"
                  className="shrink-0 px-3 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-xl inline-flex items-center justify-center transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Content Builder */}
      {step === 'builder' && (
        <ContentBuilderPanel
          programmeId={activeProgramme.id}
          programmes={list}
          onSelectProgramme={(id) => openProgrammeWizard(id, 'builder')}
          selectedVersionId={selectedVersionId}
          onSelectVersion={(id) => setSelectedVersionId(id)}
          onFeedback={handleFeedback}
          onGoToStep={handleValidationGoTo}
          hideProgrammeSelector
        />
      )}

      {/* STEP 3: Progression Rules */}
      {step === 'rules' && (
        <div className="space-y-3">
          {versions.length > 0 && (
            <div className="rounded-xl border border-gray-100 bg-white px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-gray-600">Version:</span>
                <select
                  value={selectedVersionId ?? ''}
                  onChange={(e) => setSelectedVersionId(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-gray-200 text-xs font-semibold bg-gray-50"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.versionNumber} · {v.status}
                    </option>
                  ))}
                </select>
                {activeVersionObj && (
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border',
                      activeVersionObj.status === 'DRAFT'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : activeVersionObj.status === 'PUBLISHED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-gray-100 text-gray-600 border-gray-200',
                    )}
                  >
                    {activeVersionObj.status === 'DRAFT'
                      ? 'Editable draft'
                      : `${activeVersionObj.status} · read-only`}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => selectStep('builder')}
                className="text-[11px] font-bold text-orange-600 hover:underline"
              >
                Manage versions in Content Builder →
              </button>
            </div>
          )}

          <ProgressionRulesPanel
            versionId={selectedVersionId}
            onFeedback={handleFeedback}
            requestedRuleName={requestedRuleName}
            onRequestedRuleHandled={() => setRequestedRuleName(null)}
          />
        </div>
      )}

      {/* STEP 4: Participants (scoped to this programme) */}
      {step === 'participants' && (
        <ParticipantsPanel programmeId={activeProgramme.id} onFeedback={handleFeedback} />
      )}

      {/* STEP 5: Reviews (scoped to this programme) */}
      {step === 'reviews' && (
        <ReviewQueuePanel programmeId={activeProgramme.id} onFeedback={handleFeedback} />
      )}

      {/* STEP 6: Analytics (scoped to this programme) */}
      {step === 'analytics' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
          {analytics.isLoading ? (
            <div className="py-8 text-center text-sm text-gray-400">Loading analytics…</div>
          ) : analytics.data?.data ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  ['Total enrolments', analytics.data.data.totalEnrolments],
                  ['Active', analytics.data.data.activeEnrolments],
                  ['Completed', analytics.data.data.completedEnrolments],
                  ['Completion rate', `${analytics.data.data.completionRate}%`],
                  ['Avg completion days', analytics.data.data.averageCompletionDays ?? '—'],
                  ['Early completions', analytics.data.data.earlyCompletionCount],
                  ['Awaiting verification', analytics.data.data.awaitingVerificationCount],
                  ['Revenue paid', `£${Number(analytics.data.data.revenuePaid || 0).toFixed(2)}`],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl border border-gray-100 bg-gray-50/60 p-3"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      {label}
                    </p>
                    <p className="text-xl font-black text-gray-900 mt-1">{String(value)}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-gray-100 p-4 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Progression outcomes
                </h4>
                {(analytics.data.data.progressionOutcomes ?? []).length === 0 ? (
                  <p className="text-xs text-gray-400">
                    No progression outcomes generated yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {(analytics.data.data.progressionOutcomes ?? []).map((row: any) => (
                      <div
                        key={row.outcomeType}
                        className="flex items-center justify-between text-xs bg-gray-50 rounded-lg px-3 py-2"
                      >
                        <span className="font-semibold text-gray-800">
                          {String(row.outcomeType).replace(/_/g, ' ')}
                        </span>
                        <span className="font-black text-gray-900">{row.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-gray-500">No analytics available yet.</p>
          )}
          <FormFootnote>
            Analytics counts every enrolment on this programme across all versions. “Revenue paid”
            is the total captured from participants; “Awaiting verification” counts activities still
            waiting for staff review.
          </FormFootnote>
        </div>
      )}
    </div>
  )
}
