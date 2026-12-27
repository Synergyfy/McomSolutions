import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  GitBranch,
  GraduationCap,
  Layers,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  Settings2,
  Trash2,
  Users,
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
    label: 'Details & Options',
    icon: Settings2,
    step: 1,
    description:
      'Set the programme name, delivery mode, description, and the duration and price options businesses can buy.',
  },
  {
    id: 'builder',
    label: 'Content Builder',
    icon: Layers,
    step: 2,
    description:
      'Build the sections, activities and questions participants complete. Edit a draft safely, then publish it to make the changes live.',
  },
  {
    id: 'rules',
    label: 'Progression Rules',
    icon: GitBranch,
    step: 3,
    description:
      'Set simple WHEN → THEN rules that recommend an Access Pass, Membership or next step based on what a business answers or scores.',
  },
  {
    id: 'participants',
    label: 'Participants',
    icon: Users,
    step: 4,
    description:
      'See businesses enrolled in this programme, verify or exempt activities, pause or extend time, send updates and assign staff.',
  },
  {
    id: 'reviews',
    label: 'Reviews',
    icon: ClipboardCheck,
    step: 5,
    description:
      'Approve, request changes on, or reject participant submissions for this programme that need a staff check.',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: BarChart3,
    step: 6,
    description:
      'See enrolment counts, completion rates, revenue and recommended outcomes for this programme.',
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

function formatOptionsSummary(programme: AdminFoundationalProgramme): string {
  const options = programme.options ?? []
  if (options.length === 0) return 'No options yet'
  const active = options.filter((o) => o.isActive)
  const pool = active.length > 0 ? active : options
  const minPrice = Math.min(...pool.map((o) => Number(o.price) || 0))
  const countLabel = `${options.length} option${options.length === 1 ? '' : 's'}`
  if (active.length === 0) return `${countLabel} (all inactive)`
  return minPrice === 0 ? `${countLabel} · Free available` : `${countLabel} · from £${minPrice.toFixed(0)}`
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
    setEditingOptionId(null)
    setAddingOption(false)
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
    setEditingOptionId(null)
    setAddingOption(false)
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

  // Inline details form state for the active programme
  const [editProgName, setEditProgName] = useState('')
  const [editProgShort, setEditProgShort] = useState('')
  const [editProgDesc, setEditProgDesc] = useState('')
  const [editProgDelivery, setEditProgDelivery] = useState<'CHS' | 'EXTERNAL' | 'HYBRID'>('HYBRID')

  // Option add/edit state for the active programme
  const [addingOption, setAddingOption] = useState(false)
  const [optName, setOptName] = useState('')
  const [optDays, setOptDays] = useState('45')
  const [optPrice, setOptPrice] = useState('135')

  const [editingOptionId, setEditingOptionId] = useState<string | null>(null)
  const [editOptName, setEditOptName] = useState('')
  const [editOptDays, setEditOptDays] = useState('')
  const [editOptPrice, setEditOptPrice] = useState('')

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
  }, [
    activeProgramme?.id,
    activeProgramme?.name,
    activeProgramme?.shortDescription,
    activeProgramme?.description,
    activeProgramme?.deliveryMode,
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
  const addOption = useFoundationalAdminMutation(
    ({ programmeId, data }: { programmeId: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.createOption(programmeId, data),
  )
  const updateOption = useFoundationalAdminMutation(
    ({ optionId, data }: { optionId: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.updateOption(optionId, data),
  )
  const deleteOption = useFoundationalAdminMutation((optionId: string) =>
    foundationalAdminApi.deleteOption(optionId),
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
        await addOption.mutateAsync({
          programmeId: id,
          data: { name: '30 days', durationDays: 30, price: 90, currency: 'GBP', sortOrder: 0 },
        })
        await addOption.mutateAsync({
          programmeId: id,
          data: { name: '60 days', durationDays: 60, price: 180, currency: 'GBP', sortOrder: 1 },
        })
        await addOption.mutateAsync({
          programmeId: id,
          data: { name: '90 days', durationDays: 90, price: 270, currency: 'GBP', sortOrder: 2 },
        })
        openProgrammeWizard(id, 'details')
      }
    }, 'Programme created with draft v1 and 30/60/90 day options.')

  const handleCreateCustomProgramme = () => {
    if (!newProgName.trim() || !newProgDesc.trim()) {
      setError('Enter both a programme name and description.')
      return
    }
    run(async () => {
      const res: any = await createProgramme.mutateAsync({
        name: newProgName.trim(),
        shortDescription: newProgShort.trim() || undefined,
        description: newProgDesc.trim(),
        deliveryMode: newProgDelivery,
      })
      setShowNewProgramme(false)
      setNewProgName('')
      setNewProgShort('')
      setNewProgDesc('')
      if (res?.data?.id) {
        openProgrammeWizard(res.data.id, 'details')
      }
    }, 'Programme created with draft v1.')
  }

  const handleSaveDetails = () => {
    if (!activeProgramme) return
    if (!editProgName.trim() || !editProgDesc.trim()) {
      setError('Enter both a programme name and description.')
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
          },
        }),
      'Programme details updated.',
    )
  }

  const handleAddOption = (programmeId: string, sortOrder: number) => {
    const durationDays = Number(optDays)
    const price = Number(optPrice)
    if (
      !optName.trim() ||
      !Number.isFinite(durationDays) ||
      durationDays < 1 ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      setError('Enter a valid option name, duration (> 0 days), and price (>= 0).')
      return
    }
    run(async () => {
      await addOption.mutateAsync({
        programmeId,
        data: {
          name: optName.trim(),
          durationDays,
          price,
          currency: 'GBP',
          isActive: true,
          sortOrder,
        },
      })
      setAddingOption(false)
      setOptName('')
    }, 'Participation option added.')
  }

  // After jumping from a validation issue in Content Builder, scroll the target option form into view.
  useEffect(() => {
    if (step !== 'details' || !selectedProgrammeId) return
    if (!editingOptionId && !addingOption) return
    const timer = window.setTimeout(() => {
      const targetId = editingOptionId
        ? `option-edit-${editingOptionId}`
        : `option-add-${selectedProgrammeId}`
      const el = document.getElementById(targetId)
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const input = el.querySelector<HTMLInputElement>('input')
      input?.focus({ preventScroll: true })
    }, 140)
    return () => window.clearTimeout(timer)
  }, [step, selectedProgrammeId, editingOptionId, addingOption])

  const handleValidationGoTo = (
    targetStep: 'programmes' | 'content' | 'rules',
    action?: ValidationAction,
  ) => {
    handleFeedback({})
    if (targetStep === 'programmes') {
      if (action?.kind === 'add-option') {
        setEditingOptionId(null)
        setAddingOption(true)
      } else if (action?.kind === 'edit-option' && action.name && activeProgramme) {
        const option = (activeProgramme.options ?? []).find((item) => item.name === action.name)
        if (option) {
          setAddingOption(false)
          setEditingOptionId(option.id)
          setEditOptName(option.name ?? '')
          setEditOptDays(String(option.durationDays ?? ''))
          setEditOptPrice(String(option.price ?? ''))
        }
      }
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

  const detailsDirty =
    !!activeProgramme &&
    (editProgName !== (activeProgramme.name ?? '') ||
      editProgShort !== (activeProgramme.shortDescription ?? '') ||
      editProgDesc !== (activeProgramme.description ?? '') ||
      editProgDelivery !== (activeProgramme.deliveryMode ?? 'HYBRID'))

  // ─── VIEW 1: Programmes Overview ────────────────────────────────────────────
  if (!selectedProgrammeId) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-gray-900">Your Foundational Programmes</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Click any programme to open its configuration wizard — options, content builder, rules,
              participants, reviews and analytics are all inside.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {list.length === 0 && (
              <button
                type="button"
                onClick={createDefaultProgramme}
                disabled={createProgramme.isPending}
                title="Creates the standard programme with draft v1 and 30/60/90 day options automatically"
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
                Programme with 30, 60 and 90 day options to get started quickly.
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
                        {formatOptionsSummary(programme)}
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
            />
            <FormFootnote>
              Creates a new programme with an empty draft version (v1) and opens its setup wizard.
              It stays hidden from businesses until you add options, build content and publish the
              draft.
            </FormFootnote>
          </FormModal>
        )}
      </div>
    )
  }

  // ─── VIEW 2: Programme Configuration Wizard ─────────────────────────────────
  const activeStep = WIZARD_STEPS.find((item) => item.id === step) ?? WIZARD_STEPS[0]
  const activeStepIndex = WIZARD_STEPS.findIndex((item) => item.id === activeStep.id)
  const prevStep = activeStepIndex > 0 ? WIZARD_STEPS[activeStepIndex - 1] : null
  const nextStep = activeStepIndex < WIZARD_STEPS.length - 1 ? WIZARD_STEPS[activeStepIndex + 1] : null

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

  return (
    <div className="space-y-5">
      {/* Wizard Header + Stepper */}
      <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-gray-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={closeProgrammeWizard}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 -ml-2 rounded-lg text-xs font-bold text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> All programmes
            </button>

            <div className="flex flex-wrap items-center gap-2">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-200 text-xs font-bold text-amber-700 hover:bg-amber-50"
                >
                  <PauseCircle className="w-3.5 h-3.5" /> Pause enrolments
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                >
                  <PlayCircle className="w-3.5 h-3.5" /> Resume enrolments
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
                  title="Deletes this programme and its options. Only use if no one needs the history."
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-200 text-xs font-bold text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-black text-gray-900">{activeProgramme.name}</h2>
            <span
              className={cn(
                'px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase',
                STATUS_BADGE_CLASSES[activeProgramme.status] ??
                  'bg-gray-100 text-gray-600 border-gray-200',
              )}
            >
              {activeProgramme.status}
            </span>
            {activeProgramme.currentVersion && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-[10px] font-bold text-emerald-700">
                v{activeProgramme.currentVersion.versionNumber} live
              </span>
            )}
            <span className="px-2.5 py-0.5 rounded-full bg-gray-100 text-[10px] font-bold text-gray-600">
              {DELIVERY_MODE_LABELS[activeProgramme.deliveryMode] ?? activeProgramme.deliveryMode}
            </span>
          </div>
          {(activeProgramme.shortDescription || activeProgramme.description) && (
            <p className="text-xs text-gray-500">
              {activeProgramme.shortDescription || activeProgramme.description}
            </p>
          )}
        </div>

        {/* Wizard Stepper */}
        <div
          className="px-4 py-3 bg-gray-50/70 border-b border-gray-100 flex flex-wrap gap-2"
          role="tablist"
          aria-label="Programme configuration wizard steps"
        >
          {WIZARD_STEPS.map((item) => {
            const isActive = step === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-current={isActive ? 'step' : undefined}
                title={`Step ${item.step}: ${item.description}`}
                onClick={() => selectStep(item.id)}
                className={cn(
                  'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all',
                  isActive
                    ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-orange-200 hover:bg-orange-50/40',
                )}
              >
                <span
                  className={cn(
                    'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black',
                    isActive ? 'bg-white/25 text-white' : 'bg-gray-100 text-gray-500',
                  )}
                  aria-hidden="true"
                >
                  {item.step}
                </span>
                <item.icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            )
          })}
        </div>

        {/* Current Step Banner */}
        <div className="px-4 sm:px-5 py-3 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-50 text-[11px] font-black text-orange-600">
              {activeStep.step}
            </span>
            <div className="min-w-0">
              <p className="font-bold text-gray-900 flex items-center gap-1.5">
                Step {activeStep.step} of {WIZARD_STEPS.length}: {activeStep.label}
                <FieldTooltip text={activeStep.description} label="About this step" />
              </p>
              <p className="text-[11px] leading-4 text-gray-500">{activeStep.description}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {prevStep && (
              <button
                type="button"
                onClick={() => selectStep(prevStep.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-gray-600 hover:bg-gray-50"
              >
                <ArrowLeft className="w-3 h-3" /> {prevStep.label}
              </button>
            )}
            {nextStep && (
              <button
                type="button"
                onClick={() => selectStep(nextStep.id)}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
              >
                Next: {nextStep.label} <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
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

      {/* STEP 1: Details & Participation Options */}
      {step === 'details' && (
        <div className="space-y-5">
          {/* Programme details form */}
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-gray-900 text-sm">Programme details</h3>
                <p className="text-[11px] text-gray-500">
                  The name, summary, description and delivery mode shown to businesses and staff.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveDetails}
                disabled={updateProgramme.isPending || !detailsDirty}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold disabled:opacity-50 transition-colors"
              >
                {updateProgramme.isPending ? 'Saving…' : 'Save details'}
              </button>
            </div>

            <ProgrammeFormFields
              name={editProgName}
              onNameChange={setEditProgName}
              shortDescription={editProgShort}
              onShortDescriptionChange={setEditProgShort}
              description={editProgDesc}
              onDescriptionChange={setEditProgDesc}
              deliveryMode={editProgDelivery}
              onDeliveryModeChange={setEditProgDelivery}
            />

            <FormFootnote>
              Updates the programme's public name, summary, description and delivery mode
              immediately. This is not versioned — existing enrolments keep the content version they
              joined with.
            </FormFootnote>
          </div>

          {/* Participation options */}
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
                  Participation options (durations &amp; prices)
                  <FieldTooltip
                    text="The duration and price packages businesses choose when they join. You can add as many as you like, e.g. 30, 45 or 60 days."
                    label="About participation options"
                  />
                </h3>
                <p className="text-[11px] text-gray-500">
                  Add at least one active duration &amp; price option so businesses can enrol.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddingOption((v) => !v)}
                title="Add another duration and price choice businesses can buy"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
              >
                <Plus className="w-3.5 h-3.5" /> Add option
              </button>
            </div>

            {(activeProgramme.options ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-amber-200 bg-amber-50 px-3.5 py-3 text-[11px] text-amber-800">
                No participation options yet. Add at least one active option (a duration and price,
                e.g. “30 days — £90”) so businesses have something to choose and the draft can be
                published.
              </p>
            ) : (
              <div className="space-y-2">
                {(activeProgramme.options ?? []).map((option) => (
                  <div key={option.id}>
                    {editingOptionId === option.id ? (
                      <div
                        id={`option-edit-${option.id}`}
                        className="rounded-xl border border-orange-200 bg-orange-50/30 p-3.5 space-y-2.5"
                      >
                        <p className="font-bold text-gray-900">Edit option: {option.name}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <FormField
                            label="Option name"
                            tooltip="The name businesses see on the price card, e.g. '45 days' or 'Retail Sprint (6 weeks)'."
                          >
                            <input
                              value={editOptName}
                              onChange={(e) => setEditOptName(e.target.value)}
                              placeholder="e.g. 45 days"
                              className="w-full px-3 py-1.5 rounded-xl border border-gray-200 bg-white"
                            />
                          </FormField>
                          <FormField
                            label="Duration (days)"
                            tooltip="How many days the business gets to finish the programme from the day they enrol."
                          >
                            <input
                              type="number"
                              min={1}
                              value={editOptDays}
                              onChange={(e) => setEditOptDays(e.target.value)}
                              className="w-full px-3 py-1.5 rounded-xl border border-gray-200 bg-white"
                            />
                          </FormField>
                          <FormField
                            label="Price (GBP)"
                            tooltip="One-off price in pounds a business pays for this option. Enter 0 to offer it for free."
                          >
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={editOptPrice}
                              onChange={(e) => setEditOptPrice(e.target.value)}
                              className="w-full px-3 py-1.5 rounded-xl border border-gray-200 bg-white"
                            />
                          </FormField>
                          <div className="flex items-end gap-1.5 pb-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                run(async () => {
                                  await updateOption.mutateAsync({
                                    optionId: option.id,
                                    data: {
                                      name: editOptName.trim(),
                                      durationDays: Number(editOptDays),
                                      price: Number(editOptPrice),
                                    },
                                  })
                                  setEditingOptionId(null)
                                }, 'Option updated.')
                              }
                              className="px-3 py-1.5 rounded-xl bg-orange-600 text-white font-bold"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingOptionId(null)}
                              className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white font-bold text-gray-600"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                        <FormFootnote>
                          Updates this option for new enrolments only. Existing participants keep
                          the duration and price they paid.
                        </FormFootnote>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-bold text-gray-900">{option.name}</span>
                          <span className="text-gray-500">{option.durationDays} days</span>
                          <span className="font-bold text-orange-600">
                            £{Number(option.price).toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              run(
                                () =>
                                  updateOption.mutateAsync({
                                    optionId: option.id,
                                    data: { isActive: !option.isActive },
                                  }),
                                `Option ${option.isActive ? 'deactivated' : 'activated'}.`,
                              )
                            }
                            title={
                              option.isActive
                                ? 'Active: businesses can see and buy this option. Click to hide it.'
                                : 'Inactive: hidden from businesses. Click to make it available again.'
                            }
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[10px] font-bold',
                              option.isActive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-gray-200 text-gray-600',
                            )}
                          >
                            {option.isActive ? 'Active' : 'Inactive'}
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOptionId(option.id)
                              setEditOptName(option.name)
                              setEditOptDays(String(option.durationDays))
                              setEditOptPrice(String(option.price))
                            }}
                            className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-gray-700 hover:border-orange-300 hover:text-orange-600 font-bold"
                            title="Edit this option's name, duration and price for future enrolments"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              run(() => deleteOption.mutateAsync(option.id), 'Option removed.')
                            }
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                            title="Delete this option. Only possible if no existing enrolment uses it."
                            aria-label="Delete option"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {addingOption && (
              <div
                id={`option-add-${activeProgramme.id}`}
                className="rounded-xl border border-orange-200 bg-orange-50/30 p-3.5 space-y-2.5"
              >
                <p className="font-bold text-gray-900">Add participation option</p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <FormField
                    label="Option name"
                    tooltip="The name businesses see on the price card, e.g. '45 days' or 'Retail Sprint (6 weeks)'."
                  >
                    <input
                      value={optName}
                      onChange={(e) => setOptName(e.target.value)}
                      placeholder="e.g. 45 days"
                      className="w-full px-3 py-1.5 rounded-xl border border-gray-200 bg-white"
                    />
                  </FormField>
                  <FormField
                    label="Duration (days)"
                    tooltip="How many days the business gets to complete the programme from the day they enrol."
                  >
                    <input
                      type="number"
                      min={1}
                      value={optDays}
                      onChange={(e) => setOptDays(e.target.value)}
                      placeholder="e.g. 45"
                      className="w-full px-3 py-1.5 rounded-xl border border-gray-200 bg-white"
                    />
                  </FormField>
                  <FormField
                    label="Price (GBP)"
                    tooltip="One-off price in pounds a business pays for this option. Enter 0 to offer it for free."
                  >
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={optPrice}
                      onChange={(e) => setOptPrice(e.target.value)}
                      placeholder="e.g. 135"
                      className="w-full px-3 py-1.5 rounded-xl border border-gray-200 bg-white"
                    />
                  </FormField>
                  <div className="flex items-end gap-1.5 pb-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleAddOption(activeProgramme.id, (activeProgramme.options ?? []).length)
                      }
                      title="Adds this duration and price choice to the programme"
                      className="px-3 py-1.5 rounded-xl bg-orange-600 text-white font-bold"
                    >
                      Save option
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingOption(false)}
                      className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white font-bold text-gray-600"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
                <FormFootnote>
                  Active options appear on the public page and at checkout; inactive options stay
                  hidden. New options apply to new enrolments only.
                </FormFootnote>
              </div>
            )}

            <FormFootnote>
              Hiding or editing an option only affects new enrolments — existing participants keep
              the option they joined with.
            </FormFootnote>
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
        <div className="space-y-4">
          {versions.length > 0 && (
            <div className="rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-bold text-gray-700">Editing rules for version:</span>
                <select
                  value={selectedVersionId ?? ''}
                  onChange={(e) => setSelectedVersionId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold bg-gray-50"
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
                      'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border',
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
          <div>
            <h3 className="font-bold text-gray-900 text-sm">
              Analytics · {activeProgramme.name}
            </h3>
            <p className="text-[11px] text-gray-500">
              Enrolments, completion rates, revenue and recommended outcomes across all versions of
              this programme.
            </p>
          </div>
          {analytics.isLoading ? (
            <div className="py-8 text-center text-sm text-gray-400">Loading analytics…</div>
          ) : analytics.data?.data ? (
            <div className="space-y-5">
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-gray-100 p-4 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    Participants by duration option
                  </h4>
                  {(analytics.data.data.byOption ?? []).length === 0 ? (
                    <p className="text-xs text-gray-400">No enrolments recorded yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {(analytics.data.data.byOption ?? []).map((row: any) => (
                        <div
                          key={row.optionId}
                          className="flex items-center justify-between text-xs bg-gray-50 rounded-lg px-3 py-2"
                        >
                          <span className="font-semibold text-gray-800">
                            {row.optionName}
                            {row.durationDays ? ` (${row.durationDays}d)` : ''}
                          </span>
                          <span className="font-black text-gray-900">{row.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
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

      {/* Bottom Wizard Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
        {prevStep ? (
          <button
            type="button"
            onClick={() => selectStep(prevStep.id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Previous: {prevStep.label}
          </button>
        ) : (
          <button
            type="button"
            onClick={closeProgrammeWizard}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> All programmes
          </button>
        )}
        {nextStep ? (
          <button
            type="button"
            onClick={() => selectStep(nextStep.id)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 px-4 py-2 text-xs font-bold text-white"
          >
            Next: {nextStep.label} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={closeProgrammeWizard}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-bold text-white"
          >
            Done · Back to programmes
          </button>
        )}
      </div>
    </div>
  )
}
