import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, GitBranch, Lock, Plus, Search, Trash2, X } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { foundationalAdminApi } from '../../../services/foundational-programme/admin-api'
import {
  useAdminVersion,
  useFoundationalAdminMutation,
} from '../../../services/foundational-programme/admin-hooks'
import { useAdminAccessPlans, useAdminPlans } from '../../../services/admin/hooks'
import FieldTooltip from '../../common/FieldTooltip'
import { CheckboxField, FormField, FormFootnote, FormModal } from './AdminFormUi'
import {
  CONDITION_OPERATORS,
  OPS,
  formatConditionValue,
  formatConditionValueForInput,
  getOperator,
  isListOperator,
  isNumericOperator,
  operatorNeedsValue,
  operatorOptionText,
  parseConditionValue,
  type ConditionOp,
} from './condition-utils'

const OUTCOME_TYPES = [
  'ACCESS_PASS',
  'MEMBERSHIP',
  'TRAINING_SUPPORT',
  'REFER_REVIEW',
  'FURTHER_DEVELOPMENT',
] as const

const OUTCOME_LABELS: Record<string, string> = {
  ACCESS_PASS: 'Recommend a Product Access Pass',
  MEMBERSHIP: 'Recommend a Membership',
  TRAINING_SUPPORT: 'Recommend training / support',
  REFER_REVIEW: 'Refer to a person for review',
  FURTHER_DEVELOPMENT: 'Recommend further development',
}

const outcomeLabel = (outcomeType: string) =>
  OUTCOME_LABELS[outcomeType] ?? String(outcomeType).replace(/_/g, ' ')

type FactValueType = 'number' | 'boolean' | 'text' | 'list'

interface FactOption {
  value: string
  shortLabel: string
  group: string
  valueType: FactValueType
}

interface CondRow {
  group?: string
  fact: string
  op: ConditionOp
  value: string
}

function SearchableFactPicker({
  value,
  options,
  categoryLabel,
  allOptions,
  onSelect,
}: {
  value: string
  options: FactOption[]
  categoryLabel: string
  allOptions: FactOption[]
  onSelect: (fact: string, group?: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? allOptions.find((o) => o.value === value),
    [options, allOptions, value],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (opt) =>
        opt.shortLabel.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q),
    )
  }, [options, query])

  const crossCategoryMatches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || filtered.length > 0) return []
    return allOptions
      .filter(
        (opt) =>
          opt.group !== categoryLabel &&
          (opt.shortLabel.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q)),
      )
      .slice(0, 8)
  }, [allOptions, categoryLabel, filtered.length, query])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20)
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v)
          setQuery('')
        }}
        className={cn(
          'w-full px-2.5 py-1.5 rounded-lg border bg-white text-left flex items-center justify-between gap-2 transition-colors',
          open
            ? 'border-orange-400 ring-2 ring-orange-500/15'
            : 'border-gray-200 hover:border-gray-300',
        )}
        title={selected ? `${selected.shortLabel} (${selected.value})` : `Choose from ${categoryLabel}`}
      >
        <span className={cn('truncate', selected ? 'text-gray-900 font-medium' : 'text-gray-400')}>
          {selected ? selected.shortLabel : `Select from ${categoryLabel}…`}
        </span>
        <ChevronDown
          className={cn('w-3.5 h-3.5 text-gray-400 shrink-0 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-gray-200 bg-white shadow-xl overflow-hidden">
          <div className="p-2 border-b border-gray-100 bg-gray-50/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    e.stopPropagation()
                    setOpen(false)
                  }
                }}
                placeholder={`Search ${categoryLabel.toLowerCase()}…`}
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-gray-200 bg-white text-xs focus:outline-none focus:border-orange-400"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto py-1">
            {filtered.length > 0 ? (
              filtered.map((opt) => {
                const isSelected = opt.value === value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onSelect(opt.value, opt.group)
                      setOpen(false)
                    }}
                    className={cn(
                      'w-full px-3 py-2 text-left flex items-start justify-between gap-2 transition-colors',
                      isSelected ? 'bg-orange-50 text-orange-900' : 'hover:bg-gray-50 text-gray-800',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold leading-4 break-words">{opt.shortLabel}</p>
                      <p className="text-[10px] font-mono text-gray-400 truncate mt-0.5">{opt.value}</p>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-orange-600 shrink-0 mt-0.5" />}
                  </button>
                )
              })
            ) : (
              <div className="px-3 py-3 text-center text-[11px] text-gray-400 space-y-2">
                <p>No matches in {categoryLabel}.</p>
                {crossCategoryMatches.length > 0 && (
                  <div className="text-left border-t border-gray-100 pt-2 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-1">
                      Matches in other categories
                    </p>
                    {crossCategoryMatches.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          onSelect(opt.value, opt.group)
                          setOpen(false)
                        }}
                        className="w-full px-2 py-1.5 rounded-lg text-left hover:bg-gray-50 transition-colors"
                      >
                        <p className="text-xs font-semibold text-gray-800 leading-4 break-words">
                          {opt.shortLabel}
                        </p>
                        <p className="text-[10px] text-gray-400">
                          {opt.group} · <span className="font-mono">{opt.value}</span>
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

const FACT_GROUPS = [
  'Assessment scores',
  'Business answers',
  'Activities & sections',
  'Programme & business profile',
  'Other / existing rule facts',
]

const inferFactValueType = (fact: string, known?: FactOption): FactValueType => {
  if (known) return known.valueType
  if (fact.endsWith('.completed') || fact === 'profile.postcodePresent') return 'boolean'
  if (fact === 'assessment.resultCategory') return 'text'
  if (fact.startsWith('assessment.')) return 'number'
  if (fact === 'enrolment.optionDurationDays') return 'number'
  return 'text'
}

/** Build a readable fact list from the selected draft version. */
function buildFacts(version: any): FactOption[] {
  const list: FactOption[] = []
  const seen = new Set<string>()
  const add = (option: FactOption) => {
    if (!option.value || seen.has(option.value)) return
    seen.add(option.value)
    list.push(option)
  }

  add({
    value: 'assessment.total',
    shortLabel: 'Total assessment score',
    group: 'Assessment scores',
    valueType: 'number',
  })
  add({
    value: 'assessment.maxScore',
    shortLabel: 'Maximum possible assessment score',
    group: 'Assessment scores',
    valueType: 'number',
  })
  add({
    value: 'assessment.resultCategory',
    shortLabel: 'Assessment result band',
    group: 'Assessment scores',
    valueType: 'text',
  })

  const sections: any[] = version?.sections ?? []
  const activities: any[] = sections.length
    ? sections.flatMap((section: any) => section.activities ?? [])
    : version?.activities ?? []

  // Assessment category facts (from assessmentConfig.categories or question scoring).
  for (const activity of activities) {
    const categories = activity?.assessmentConfig?.categories
    if (Array.isArray(categories)) {
      for (const category of categories) {
        const key = typeof category?.key === 'string' ? category.key.trim() : ''
        if (!key) continue
        const label = category?.label ? String(category.label) : key
        add({
          value: `assessment.${key}`,
          shortLabel: `Assessment category score: ${label}`,
          group: 'Assessment scores',
          valueType: 'number',
        })
        add({
          value: `assessment.${key}_percent`,
          shortLabel: `Assessment category percentage: ${label}`,
          group: 'Assessment scores',
          valueType: 'number',
        })
      }
    }
  }

  // Business answers (questions in this version).
  for (const activity of activities) {
    for (const question of activity?.questions ?? []) {
      const key = String(question?.questionKey ?? '').trim()
      if (!key) continue
      const type = String(question?.questionType ?? '')
      const valueType: FactValueType =
        type === 'NUMBER' || type === 'RATING'
          ? 'number'
          : type === 'YES_NO'
            ? 'boolean'
            : type === 'MULTI_CHOICE'
              ? 'list'
              : 'text'
      add({
        value: `answer.${key}`,
        shortLabel: `Answer: "${question?.label || key}"`,
        group: 'Business answers',
        valueType,
      })
    }
  }

  // Activity completion facts.
  for (const activity of activities) {
    const key = String(activity?.activityKey ?? '').trim()
    if (!key) continue
    add({
      value: `activity.${key}.completed`,
      shortLabel: `Activity completed: ${activity?.title || key}`,
      group: 'Activities & sections',
      valueType: 'boolean',
    })
  }

  // Section completion facts.
  for (const section of sections) {
    const key = String(section?.sectionKey ?? '').trim()
    if (!key) continue
    add({
      value: `section.${key}.completed`,
      shortLabel: `Section completed: ${section?.title || key}`,
      group: 'Activities & sections',
      valueType: 'boolean',
    })
  }

  // Programme & profile facts.
  add({
    value: 'enrolment.optionDurationDays',
    shortLabel: 'Chosen duration option (days)',
    group: 'Programme & business profile',
    valueType: 'number',
  })
  add({
    value: 'profile.postcodePresent',
    shortLabel: 'Business has a postcode',
    group: 'Programme & business profile',
    valueType: 'boolean',
  })
  add({
    value: 'profile.sectorId',
    shortLabel: 'Business sector',
    group: 'Programme & business profile',
    valueType: 'text',
  })
  add({
    value: 'profile.categoryId',
    shortLabel: 'Business category',
    group: 'Programme & business profile',
    valueType: 'text',
  })
  add({
    value: 'profile.localMallId',
    shortLabel: 'Local mall',
    group: 'Programme & business profile',
    valueType: 'text',
  })

  return list
}

function asFactNodes(conditions: any): any[] {
  if (!conditions || typeof conditions !== 'object') return []
  if (Array.isArray(conditions)) return conditions
  if (Array.isArray((conditions as any).all)) return (conditions as any).all
  if (Array.isArray((conditions as any).any)) return (conditions as any).any
  return []
}

function describeConditions(
  node: any,
  getFact: (fact: string) => FactOption | undefined,
): string {
  if (!node || typeof node !== 'object') return 'Invalid condition'
  if (Array.isArray(node)) {
    return node.map((child) => describeConditions(child, getFact)).join(' AND ')
  }
  if (Array.isArray(node.all)) {
    const parts = node.all.map((child: any) => describeConditions(child, getFact))
    if (parts.length === 0) return 'No conditions'
    return parts.length > 1 ? parts.map((part: string) => `(${part})`).join(' AND ') : parts[0]
  }
  if (Array.isArray(node.any)) {
    const parts = node.any.map((child: any) => describeConditions(child, getFact))
    if (parts.length === 0) return 'No conditions'
    return parts.join(' OR ')
  }
  if (node.not) {
    const children = Array.isArray(node.not) ? node.not : [node.not]
    return `NOT (${children.map((child: any) => describeConditions(child, getFact)).join(' AND ')})`
  }
  const fact = String(node.fact ?? '').trim()
  if (!fact) return 'Unset condition'
  const meta = getFact(fact)
  const label = meta?.shortLabel ?? fact
  const op = getOperator(String(node.op ?? ''))
  if (!operatorNeedsValue(op.value)) {
    return `${label} ${op.value === 'exists' ? 'has a value' : 'is blank'}`
  }
  const valueText = formatConditionValue(node.value, meta?.valueType)
  return `${label} ${op.symbol} ${valueText}`.trim()
}

interface Props {
  versionId: string | null
  onFeedback: (msg: { ok?: string; err?: string }) => void
  /** Name of a rule to open in the edit form after jumping from a validation issue. */
  requestedRuleName?: string | null
  onRequestedRuleHandled?: () => void
}

export default function ProgressionRulesPanel({
  versionId,
  onFeedback,
  requestedRuleName,
  onRequestedRuleHandled,
}: Props) {
  const versionQuery = useAdminVersion(versionId ?? undefined)
  const version = versionQuery.data?.data
  const isDraft = version?.status === 'DRAFT'
  const rules: any[] = version?.progressionRules ?? []

  const { data: plansRes } = useAdminPlans()
  const membershipPlans = (plansRes?.data ?? []).filter((p: any) => !p.archived)
  const { data: accessRes } = useAdminAccessPlans()
  const accessPlans = (accessRes?.data ?? []).filter((p: any) => !p.archived)

  const [name, setName] = useState('')
  const [priority, setPriority] = useState('10')
  const [combinator, setCombinator] = useState<'all' | 'any'>('all')
  const [condRows, setCondRows] = useState<CondRow[]>([
    { fact: 'assessment.total', op: 'gte', value: '50' },
  ])
  const [outcomeType, setOutcomeType] = useState<(typeof OUTCOME_TYPES)[number]>('ACCESS_PASS')
  const [targetAccessPlanId, setTargetAccessPlanId] = useState('')
  const [targetMembershipPlanId, setTargetMembershipPlanId] = useState('')
  const [targetMembershipPlanTier, setTargetMembershipPlanTier] = useState<'' | 'Standard' | 'Pro' | 'ProPlus'>('')
  const [message, setMessage] = useState('')
  const [requiresApproval, setRequiresApproval] = useState(false)
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null)
  const [showRuleModal, setShowRuleModal] = useState(false)

  const createRuleMut = useFoundationalAdminMutation(
    ({ vid, data }: { vid: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.createRule(vid, data),
  )
  const updateRuleMut = useFoundationalAdminMutation(
    ({ ruleId, data }: { ruleId: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.updateRule(ruleId, data),
  )
  const deleteRuleMut = useFoundationalAdminMutation((rid: string) =>
    foundationalAdminApi.deleteRule(rid),
  )

  // Include any existing/custom facts from rules or the form so nothing is lost.
  const factOptions = useMemo(() => {
    const base = buildFacts(version)
    const seen = new Set(base.map((fact) => fact.value))
    const extraFacts = [
      ...condRows.map((row) => row.fact),
      ...rules.flatMap((rule) => asFactNodes(rule.conditions).map((node: any) => String(node?.fact ?? ''))),
    ]
    for (const fact of extraFacts) {
      if (!fact || seen.has(fact)) continue
      seen.add(fact)
      base.push({
        value: fact,
        shortLabel: fact,
        group: 'Other / existing rule facts',
        valueType: inferFactValueType(fact),
      })
    }
    return base
  }, [version, condRows, rules])

  const factByValue = useMemo(
    () => new Map(factOptions.map((fact) => [fact.value, fact])),
    [factOptions],
  )

  const groupedFacts = useMemo(
    () =>
      FACT_GROUPS.map((group) => ({
        group,
        options: factOptions.filter((fact) => fact.group === group),
      })).filter((entry) => entry.options.length > 0),
    [factOptions],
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

  const resetRuleForm = () => {
    setEditingRuleId(null)
    setShowRuleModal(false)
    setName('')
    setMessage('')
    setPriority('10')
    setRequiresApproval(false)
    setCombinator('all')
    setCondRows([{ fact: 'assessment.total', op: 'gte', value: '50' }])
    setOutcomeType('ACCESS_PASS')
    setTargetAccessPlanId('')
    setTargetMembershipPlanId('')
    setTargetMembershipPlanTier('')
  }

  const openNewRuleModal = () => {
    resetRuleForm()
    setShowRuleModal(true)
  }

  const startEditRule = (rule: any) => {
    setEditingRuleId(rule.id)
    setShowRuleModal(true)
    setName(rule.name ?? '')
    setPriority(String(rule.priority ?? 0))
    setMessage(rule.recommendationMessage ?? '')
    setRequiresApproval(Boolean(rule.requiresApproval))
    setOutcomeType(rule.outcomeType ?? 'ACCESS_PASS')
    setTargetAccessPlanId(rule.targetAccessPlanId ?? rule.targetAccessPlan?.id ?? '')
    setTargetMembershipPlanId(rule.targetMembershipPlanId ?? rule.targetMembershipPlan?.id ?? '')
    setTargetMembershipPlanTier(rule.targetMembershipPlanTier ?? '')
    const raw = rule.conditions
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const isAny = Array.isArray((raw as any).any)
      const list = isAny ? (raw as any).any : (raw as any).all
      setCombinator(isAny ? 'any' : 'all')
      if (Array.isArray(list) && list.length > 0) {
        setCondRows(
          list.map((clause: any) => ({
            fact: String(clause.fact ?? ''),
            op: (OPS as readonly string[]).includes(clause.op) ? (clause.op as ConditionOp) : 'eq',
            value: formatConditionValueForInput(clause.value),
          })),
        )
      }
    }
  }

  useEffect(() => {
    if (!requestedRuleName || !versionId) return
    const target = rules.find(
      (rule: any) =>
        String(rule?.name ?? '').trim().toLowerCase() === requestedRuleName.trim().toLowerCase(),
    )
    if (!target) return
    if (isDraft) {
      startEditRule(target)
      window.setTimeout(() => {
        document
          .getElementById('progression-rule-form')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        document.getElementById('progression-rule-name-input')?.focus({ preventScroll: true })
      }, 160)
    }
    onRequestedRuleHandled?.()
    // Only react when the requested rule or the loaded version/rules change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedRuleName, version?.id, rules.length])

  const updateCondCategory = (idx: number, group: string) => {
    const groupEntry = groupedFacts.find((g) => g.group === group)
    const firstOption = groupEntry?.options[0]
    setCondRows((rows) =>
      rows.map((row, index) => {
        if (index !== idx) return row
        const currentMeta = factByValue.get(row.fact)
        if (currentMeta?.group === group) {
          return { ...row, group }
        }
        if (!firstOption) {
          return { ...row, group, fact: '', value: '' }
        }
        let value = row.value
        if (firstOption.valueType === 'boolean' && value !== 'true' && value !== 'false') {
          value = 'true'
        }
        if (!operatorNeedsValue(row.op)) value = ''
        return { ...row, group, fact: firstOption.value, value }
      }),
    )
  }

  const updateCondFact = (idx: number, fact: string, groupOverride?: string) => {
    setCondRows((rows) =>
      rows.map((row, index) => {
        if (index !== idx) return row
        const meta = factByValue.get(fact) ?? {
          value: fact,
          shortLabel: fact,
          group: groupOverride ?? row.group ?? '',
          valueType: inferFactValueType(fact),
        }
        let value = row.value
        if (meta.valueType === 'boolean' && value !== 'true' && value !== 'false') {
          value = 'true'
        }
        if (!operatorNeedsValue(row.op)) value = ''
        return { ...row, group: groupOverride ?? meta.group ?? row.group, fact, value }
      }),
    )
  }

  const updateCondOp = (idx: number, op: ConditionOp) => {
    setCondRows((rows) =>
      rows.map((row, index) => {
        if (index !== idx) return row
        return {
          ...row,
          op,
          value: operatorNeedsValue(op) ? row.value : '',
        }
      }),
    )
  }

  const handleCreate = () => {
    if (!versionId || !name.trim()) return
    const activeRows = condRows.filter((r) => r.fact.trim())
    if (activeRows.length === 0) {
      onFeedback({ err: 'Add at least one IF condition.' })
      return
    }
    for (const row of activeRows) {
      if (operatorNeedsValue(row.op) && !row.value.trim()) {
        onFeedback({ err: `Enter a value for the "${factByValue.get(row.fact)?.shortLabel ?? row.fact}" condition.` })
        return
      }
      if (isNumericOperator(row.op) && Number.isNaN(Number(row.value))) {
        onFeedback({ err: `Enter a number for "${factByValue.get(row.fact)?.shortLabel ?? row.fact}".` })
        return
      }
    }
    const clauses = activeRows.map((r) => {
      const meta = factByValue.get(r.fact.trim())
      let rawValue = r.value
      if (
        inferFactValueType(r.fact.trim(), meta) === 'boolean' &&
        operatorNeedsValue(r.op) &&
        rawValue !== 'true' &&
        rawValue !== 'false'
      ) {
        rawValue = 'true'
      }
      return {
        fact: r.fact.trim(),
        op: r.op,
        ...(operatorNeedsValue(r.op) ? { value: parseConditionValue(r.op, rawValue) } : {}),
      }
    })
    const conditions = { [combinator]: clauses }
    const payload = {
      name: name.trim(),
      priority: Number(priority) || 0,
      isActive: true,
      conditions,
      outcomeType,
      ...(outcomeType === 'ACCESS_PASS'
        ? { targetAccessPlanId: targetAccessPlanId || undefined }
        : {}),
      ...(outcomeType === 'MEMBERSHIP' && targetMembershipPlanId
        ? {
            targetMembershipPlanId,
            ...(targetMembershipPlanTier ? { targetMembershipPlanTier } : {}),
          }
        : {}),
      recommendationMessage: message.trim() || undefined,
      requiresApproval,
    }

    run(async () => {
      if (editingRuleId) {
        await updateRuleMut.mutateAsync({ ruleId: editingRuleId, data: payload })
        resetRuleForm()
        return
      }
      await createRuleMut.mutateAsync({
        vid: versionId,
        data: payload,
      })
      resetRuleForm()
    }, editingRuleId ? 'Progression rule updated.' : 'Progression rule added.')
  }

  if (!versionId) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-xs text-gray-500">
        Select a programme version in the <strong>Content Builder</strong> tab first (step 2), then come back here to
        add progression rules.
      </div>
    )
  }

  const targetSummary =
    outcomeType === 'ACCESS_PASS'
      ? accessPlans.find((p: any) => p.id === targetAccessPlanId)?.name || 'selected Access Pass'
      : outcomeType === 'MEMBERSHIP'
        ? `${membershipPlans.find((p: any) => p.id === targetMembershipPlanId)?.name || 'selected Membership'}${targetMembershipPlanTier ? ` (${targetMembershipPlanTier})` : ''}`
        : outcomeLabel(outcomeType)

  const previewConditions = condRows
    .filter((row) => row.fact.trim())
    .map((row) => {
      const meta = factByValue.get(row.fact)
      const op = getOperator(row.op)
      const valueText = operatorNeedsValue(row.op)
        ? formatConditionValue(parseConditionValue(row.op, row.value), meta?.valueType)
        : ''
      return `${meta?.shortLabel ?? row.fact} ${op.symbol}${valueText ? ` ${valueText}` : ''}`.trim()
    })

  return (
    <div className="space-y-4 text-xs">
      {!isDraft && version && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-blue-800 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          Viewing v{version.versionNumber} ({version.status}). Switch to a draft version in the Content Builder tab to
          add, edit or delete rules.
        </div>
      )}

      {/* Existing rules */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-orange-600" />
              Configured Progression Rules ({rules.length})
              <FieldTooltip
                text="Each rule says: WHEN these answers/scores are true, THEN recommend this next step. Rules only recommend — they never give a free Access Pass or Membership."
                label="What progression rules do"
              />
            </h3>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Rules reference existing Access Passes &amp; Memberships — never auto-grant entitlements.
            </p>
          </div>
          {isDraft && (
            <button
              type="button"
              onClick={openNewRuleModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add rule
            </button>
          )}
        </div>

        {rules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-gray-400 space-y-2.5">
            <p>
              No progression rules on this version yet. Start with the total assessment score if you're not sure.
            </p>
            {isDraft && (
              <button
                type="button"
                onClick={openNewRuleModal}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-50 text-orange-700 font-bold hover:bg-orange-100"
              >
                <Plus className="w-3.5 h-3.5" /> Add first rule
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {rules.map((rule: any) => (
              <div
                key={rule.id}
                className="rounded-xl border border-gray-100 bg-gray-50/70 p-3.5 flex items-start justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="px-2 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold"
                      title="Lower priority numbers are checked first"
                    >
                      Priority {rule.priority}
                    </span>
                    <span className="font-bold text-gray-900">{rule.name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 text-[10px] font-bold">
                      {outcomeLabel(rule.outcomeType)}
                    </span>
                    {rule.requiresApproval && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold">
                        Needs approval first
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] leading-5 text-gray-700">
                    <span className="font-bold text-gray-900">WHEN</span>{' '}
                    {describeConditions(rule.conditions, (fact) => factByValue.get(fact))}
                  </p>
                  <p className="text-[11px] leading-5 text-gray-700">
                    <span className="font-bold text-gray-900">THEN recommend:</span>{' '}
                    <strong>
                      {rule.targetAccessPlan?.name ||
                        (rule.targetMembershipPlan
                          ? `${rule.targetMembershipPlan.name}${rule.targetMembershipPlanTier ? ` · ${rule.targetMembershipPlanTier}` : ''}`
                          : outcomeLabel(rule.outcomeType))}
                    </strong>
                    {rule.recommendationMessage ? ` — "${rule.recommendationMessage}"` : ''}
                  </p>
                </div>
                {isDraft && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditRule(rule)}
                      className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-[11px] font-bold text-gray-600 hover:bg-gray-50"
                      title="Edit this progression rule"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => run(() => deleteRuleMut.mutateAsync(rule.id), 'Progression rule removed.')}
                      className="p-1.5 text-gray-400 hover:text-red-600"
                      title="Delete this rule from the draft"
                      aria-label="Delete rule"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <FormFootnote>
          Rules are checked in priority order (lowest number first) when a participant's answers are evaluated.
          Changes here only affect this draft version — publish it in Content Builder for participants to receive the
          new recommendations.
        </FormFootnote>
      </div>

      {/* Add / edit rule modal */}
      {isDraft && showRuleModal && (
        <FormModal
          size="2xl"
          icon={GitBranch}
          title={editingRuleId ? 'Edit IF / THEN progression rule' : 'Add IF / THEN progression rule'}
          subtitle="Pick from the dropdowns below — no technical codes needed."
          onClose={resetRuleForm}
          footer={
            <>
              <button
                type="button"
                onClick={resetRuleForm}
                className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreate}
                disabled={
                  createRuleMut.isPending ||
                  updateRuleMut.isPending ||
                  !name.trim() ||
                  condRows.filter((row) => row.fact.trim()).length === 0
                }
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold disabled:opacity-50"
              >
                {editingRuleId ? 'Save changes' : 'Add rule'}
              </button>
            </>
          }
        >
          <div id="progression-rule-form" className="space-y-4">
            {/* Step 1: name + priority */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Step 1 — Name this rule</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FormField
                  className="sm:col-span-2"
                  label="Rule name"
                  tooltip="A short internal name so you recognise this rule later, e.g. 'Ready for Gold Pro+'. Participants do not normally see this name."
                  required
                >
                  <input
                    id="progression-rule-name-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ready for Gold Pro+"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200"
                  />
                </FormField>
                <FormField
                  label="Priority"
                  tooltip="Controls the order rules are checked: lower numbers run first (10 before 20). If several rules match, priority decides the main recommendation."
                >
                  <input
                    type="number"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    placeholder="10"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200"
                  />
                </FormField>
              </div>
            </div>

            {/* Step 2: conditions */}
            <div className="space-y-2.5 rounded-xl border border-gray-200 bg-gray-50/50 p-3.5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  Step 2 — When should this rule apply? (IF)
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <FormField
                    label="Match rules"
                    tooltip="ALL means every condition below must be true for the rule to apply. ANY means just one condition needs to be true."
                  >
                    <select
                      value={combinator}
                      onChange={(e) => setCombinator(e.target.value as 'all' | 'any')}
                      className="px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                    >
                      <option value="all">ALL conditions must be true (AND)</option>
                      <option value="any">ANY condition can be true (OR)</option>
                    </select>
                  </FormField>
                  <button
                    type="button"
                    onClick={() => setCondRows((rows) => [...rows, { fact: 'assessment.total', op: 'gte', value: '50' }])}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 font-bold text-gray-700 hover:bg-gray-100"
                    title="Add another condition to this rule"
                  >
                    <Plus className="w-3 h-3" /> Add condition
                  </button>
                </div>
              </div>

              {condRows.length === 0 && (
                <p className="text-[11px] text-gray-500">
                  No conditions yet. Click <strong>Add condition</strong> to choose what this rule checks.
                </p>
              )}

              {condRows.map((row, idx) => {
                const meta = factByValue.get(row.fact)
                const activeGroup =
                  row.group && groupedFacts.some((g) => g.group === row.group)
                    ? row.group
                    : meta?.group ?? groupedFacts[0]?.group ?? 'Assessment scores'
                const activeGroupOptions =
                  groupedFacts.find((g) => g.group === activeGroup)?.options ?? []
                const valueType = inferFactValueType(row.fact, meta)
                const needsValue = operatorNeedsValue(row.op)
                const selectedOp = getOperator(row.op)
                return (
                  <div key={idx} className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-gray-500">Condition {idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => setCondRows((rows) => rows.filter((_, i) => i !== idx))}
                        className="p-1 text-gray-400 hover:text-red-600"
                        title="Remove this condition"
                        aria-label={`Remove condition ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                      <FormField
                        className="md:col-span-3"
                        label="Category"
                        tooltip="First choose the type of data to check — e.g. Assessment scores, Business answers, Activities & sections, or Programme & business profile. This narrows the list next to it."
                      >
                        <select
                          value={activeGroup}
                          onChange={(e) => updateCondCategory(idx, e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                        >
                          {groupedFacts.map((group) => (
                            <option key={group.group} value={group.group}>
                              {group.group} ({group.options.length})
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <FormField
                        className="md:col-span-4"
                        label="What to check"
                        tooltip="Search and pick the specific score, answer, or activity under the selected category. You can also type to search across other categories if needed."
                      >
                        <SearchableFactPicker
                          value={row.fact}
                          options={activeGroupOptions}
                          categoryLabel={activeGroup}
                          allOptions={factOptions}
                          onSelect={(fact, group) => updateCondFact(idx, fact, group)}
                        />
                      </FormField>
                      <FormField
                        className="md:col-span-3"
                        label="Math check"
                        tooltip={`Choose how to compare the value. ${selectedOp.hint || 'Pick a comparison such as ≥ for "at least" or < for "less than".'}`}
                      >
                        <select
                          value={row.op}
                          onChange={(e) => updateCondOp(idx, e.target.value as ConditionOp)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                        >
                          {CONDITION_OPERATORS.map((op) => (
                            <option key={op.value} value={op.value}>
                              {operatorOptionText(op)}
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <FormField
                        className="md:col-span-2"
                        label="Value"
                        tooltip={
                          !needsValue
                            ? 'No value is needed for this check — it simply asks whether an answer or activity exists.'
                            : valueType === 'boolean'
                              ? 'Choose Yes or No. Completed activities and yes/no questions are true or false.'
                              : isListOperator(row.op)
                                ? 'Enter the values to look for, separated by commas (e.g. marketing, finance).'
                                : 'Enter the number to compare against. Example: for "Total assessment score ≥ 50", enter 50.'
                        }
                      >
                        {!needsValue ? (
                          <div className="w-full px-2.5 py-1.5 rounded-lg border border-dashed border-gray-200 bg-gray-50 text-[11px] text-gray-400">
                            No value needed
                          </div>
                        ) : valueType === 'boolean' ? (
                          <select
                            value={row.value || 'true'}
                            onChange={(e) =>
                              setCondRows((rows) =>
                                rows.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)),
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                          >
                            <option value="true">Yes (true)</option>
                            <option value="false">No (false)</option>
                          </select>
                        ) : (
                          <input
                            type={isNumericOperator(row.op) || valueType === 'number' ? 'number' : 'text'}
                            step={isNumericOperator(row.op) || valueType === 'number' ? 'any' : undefined}
                            value={row.value}
                            onChange={(e) =>
                              setCondRows((rows) =>
                                rows.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)),
                              )
                            }
                            placeholder={
                              isListOperator(row.op)
                                ? 'comma-separated values'
                                : valueType === 'number' || isNumericOperator(row.op)
                                  ? 'e.g. 50'
                                  : 'e.g. yes'
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                          />
                        )}
                      </FormField>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Step 3: outcome */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                Step 3 — What should we recommend? (THEN)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FormField
                  label="Outcome type"
                  tooltip="What kind of next step to recommend. Access Pass recommends a product pass; Membership recommends a membership plan; the others flag support or a human follow-up. Nothing is granted for free."
                >
                  <select
                    value={outcomeType}
                    onChange={(e) => setOutcomeType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                  >
                    {OUTCOME_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {outcomeLabel(t)}
                      </option>
                    ))}
                  </select>
                </FormField>

                {outcomeType === 'ACCESS_PASS' && (
                  <FormField
                    className="sm:col-span-2"
                    label="Target Product Access Pass"
                    tooltip="Pick the existing Access Pass the business should consider next. This is only a recommendation — the business still chooses and pays for it."
                  >
                    <select
                      value={targetAccessPlanId}
                      onChange={(e) => setTargetAccessPlanId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                    >
                      <option value="">Select existing Access Pass…</option>
                      {accessPlans.map((plan: any) => (
                        <option key={plan.id} value={plan.id}>
                          {plan.name} ({plan.durationDays}d · £{plan.price})
                        </option>
                      ))}
                    </select>
                  </FormField>
                )}

                {outcomeType === 'MEMBERSHIP' && (
                  <>
                    <div>
                      <FormField
                        label="Target Membership Plan"
                        tooltip="Pick the existing membership plan to recommend. The business still has to sign up and pay — this rule never gives free membership."
                      >
                        <select
                          value={targetMembershipPlanId}
                          onChange={(e) => setTargetMembershipPlanId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                        >
                          <option value="">Select existing Membership…</option>
                          {membershipPlans.map((plan: any) => (
                            <option key={plan.id} value={plan.id}>
                              {plan.name}
                            </option>
                          ))}
                        </select>
                      </FormField>
                    </div>
                    <div>
                      <FormField
                        label="Tier (optional)"
                        tooltip="Optionally recommend a specific membership tier. Leave as 'Any tier' if the plan has no tiers or any tier is fine."
                      >
                        <select
                          value={targetMembershipPlanTier}
                          onChange={(e) => setTargetMembershipPlanTier(e.target.value as any)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                        >
                          <option value="">Any tier</option>
                          <option value="Standard">Standard</option>
                          <option value="Pro">Pro</option>
                          <option value="ProPlus">Pro+</option>
                        </select>
                      </FormField>
                    </div>
                  </>
                )}
              </div>
            </div>

            <FormField
              label="Explanation shown to the business"
              tooltip="Plain-English reason the business sees with the recommendation, e.g. 'Your online presence is strong — a Product Access Pass will help more customers find you.' Leave blank to let the system use a default message."
            >
              <input
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="e.g. Your online presence is strong — a Product Access Pass will help you reach more customers."
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
            </FormField>

            <div className="rounded-xl bg-slate-900 text-slate-100 px-3.5 py-2.5 text-[11px] leading-5">
              <span className="font-bold text-orange-300">IF</span>{' '}
              {previewConditions.length > 0
                ? previewConditions.join(combinator === 'all' ? ' AND ' : ' OR ')
                : '…add a condition…'}{' '}
              <span className="font-bold text-orange-300">THEN recommend</span> {targetSummary || '…choose a target…'}
            </div>

            <CheckboxField
              checked={requiresApproval}
              onChange={setRequiresApproval}
              label="Require admin/AM approval before showing this recommendation to the business"
              tooltip="When ticked, this recommendation stays hidden until an admin or account manager approves it in the Participants tab. Use this for sensitive or expensive next steps."
            />

            <FormFootnote>
              Rules only suggest next steps — they never give a free Access Pass or Membership. A participant sees this
              recommendation after their answers are evaluated and this draft version is published.
            </FormFootnote>
          </div>
        </FormModal>
      )}
    </div>
  )
}
