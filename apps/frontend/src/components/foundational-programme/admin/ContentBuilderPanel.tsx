import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Rocket,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { cn } from '../../../lib/utils'
import { foundationalAdminApi, type AdminFoundationalProgramme } from '../../../services/foundational-programme/admin-api'
import {
  useAdminProgramme,
  useAdminVersion,
  useFoundationalAdminMutation,
} from '../../../services/foundational-programme/admin-hooks'
import FieldTooltip from '../../common/FieldTooltip'
import { CheckboxField, FormField, FormFootnote, FormModal } from './AdminFormUi'
import {
  CONDITION_OPERATORS,
  OPS,
  formatConditionValueForInput,
  operatorNeedsValue,
  operatorOptionText,
  parseConditionValue,
  type ConditionOp,
} from './condition-utils'
import {
  toFriendlyValidationIssue,
  type FriendlyValidationIssue,
  type ValidationAction,
  type ValidationStep,
} from './validation-messages'

const ACTIVITY_TYPES = [
  'INFORMATION_FORM',
  'QUESTIONNAIRE',
  'ASSESSMENT',
  'QUIZ',
  'PRACTICAL_TASK',
  'TRAINING',
  'WEBINAR',
  'EXTERNAL_ACTIVITY',
  'CAMPAIGN_ACTIVITY',
  'EVENT_ACTIVITY',
  'DOCUMENT_SUBMISSION',
  'LINK_ACTIVITY',
  'REVIEW_ACTIVITY',
  'FINAL_ASSESSMENT',
] as const

const QUESTION_TYPES = [
  'SHORT_TEXT',
  'LONG_TEXT',
  'SINGLE_CHOICE',
  'MULTI_CHOICE',
  'YES_NO',
  'DROPDOWN',
  'DATE',
  'NUMBER',
  'FILE_UPLOAD',
  'URL',
  'RATING',
  'CONDITIONAL_CHOICE',
] as const

const CHOICE_TYPES = new Set(['SINGLE_CHOICE', 'MULTI_CHOICE', 'DROPDOWN', 'CONDITIONAL_CHOICE'])
const DELIVERY_LOCATIONS = ['CHS', 'EXTERNAL', 'HYBRID'] as const
const COMPLETION_METHODS = ['AUTO', 'MANUAL', 'EVIDENCE', 'EXTERNAL_INTEGRATION'] as const
const VERIFICATION_METHODS = ['AUTO', 'ADMIN', 'ACCOUNT_MANAGER', 'AGENT', 'EVIDENCE', 'EXTERNAL_INTEGRATION'] as const
const UNLOCK_MODES = ['ALWAYS', 'AFTER_SECTION', 'AFTER_ACTIVITY'] as const

const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  INFORMATION_FORM: 'Information form (read & acknowledge)',
  QUESTIONNAIRE: 'Questionnaire',
  ASSESSMENT: 'Assessment',
  QUIZ: 'Quiz (scored)',
  PRACTICAL_TASK: 'Practical task',
  TRAINING: 'Training',
  WEBINAR: 'Webinar',
  EXTERNAL_ACTIVITY: 'External activity (done elsewhere)',
  CAMPAIGN_ACTIVITY: 'Campaign activity',
  EVENT_ACTIVITY: 'Event activity',
  DOCUMENT_SUBMISSION: 'Document upload',
  LINK_ACTIVITY: 'Open a link',
  REVIEW_ACTIVITY: 'Review / check-in',
  FINAL_ASSESSMENT: 'Final assessment',
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
  SHORT_TEXT: 'Short text answer',
  LONG_TEXT: 'Long text answer',
  SINGLE_CHOICE: 'Pick one option',
  MULTI_CHOICE: 'Pick multiple options',
  YES_NO: 'Yes / No',
  DROPDOWN: 'Dropdown list',
  DATE: 'Date',
  NUMBER: 'Number',
  FILE_UPLOAD: 'File upload',
  URL: 'Web link',
  RATING: 'Rating (e.g. 1–5)',
  CONDITIONAL_CHOICE: 'Conditional choice',
}

const DELIVERY_LABELS: Record<string, string> = {
  CHS: 'Inside CHS (on this platform)',
  EXTERNAL: 'External (somewhere else)',
  HYBRID: 'Hybrid (CHS + external)',
}

const COMPLETION_LABELS: Record<string, string> = {
  AUTO: 'Automatic when submitted',
  MANUAL: 'Staff marks it complete',
  EVIDENCE: 'When evidence is submitted',
  EXTERNAL_INTEGRATION: 'Reported by an external system',
}

const VERIFICATION_LABELS: Record<string, string> = {
  AUTO: 'Automatic check',
  ADMIN: 'Admin verifies',
  ACCOUNT_MANAGER: 'Account manager verifies',
  AGENT: 'Agent verifies',
  EVIDENCE: 'Evidence is checked',
  EXTERNAL_INTEGRATION: 'External system confirms',
}

const UNLOCK_LABELS: Record<string, string> = {
  ALWAYS: 'Always available',
  AFTER_SECTION: 'Unlocks after another section is completed',
  AFTER_ACTIVITY: 'Unlocks after a specific activity is completed',
}

const slugKey = (raw: string, fallback: string) => {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60)
  return cleaned || fallback
}

/**
 * Parse "Label | value | score" lines. Also accepts the shorter "Label | 10"
 * form (second part numeric = score, value auto-generated from label).
 */
const parseQuestionOptionsText = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const parts = line.split('|').map((part) => part.trim())
      const label = parts[0] || ''
      const fallbackValue = slugKey(label, `opt_${index + 1}`)
      let value = fallbackValue
      let scoreRaw = ''
      if (parts.length >= 3) {
        value = parts[1] || fallbackValue
        scoreRaw = parts[2] ?? ''
      } else if (parts.length === 2) {
        if (parts[1] !== '' && Number.isFinite(Number(parts[1]))) {
          scoreRaw = parts[1]
        } else {
          value = parts[1] || fallbackValue
        }
      }
      const score =
        scoreRaw !== '' && Number.isFinite(Number(scoreRaw)) ? Number(scoreRaw) : undefined
      return {
        label,
        value,
        sortOrder: index,
        ...(score !== undefined ? { score } : {}),
      }
    })

interface QuestionCondRow {
  effect: 'SHOW' | 'HIDE' | 'REQUIRE'
  sourceKey: string
  op: ConditionOp
  value: string
}

const questionConditionsToRows = (
  conditions: any[] | undefined,
  questions: any[],
): QuestionCondRow[] => {
  const rows: QuestionCondRow[] = []
  for (const condition of conditions ?? []) {
    const hasEnvelope =
      condition?.logic && typeof condition.logic === 'object' && !Array.isArray(condition.logic)
    const logic = hasEnvelope ? condition.logic : condition
    if (!logic || typeof logic !== 'object' || Array.isArray(logic)) continue
    if (typeof (logic as any).fact !== 'string') continue
    const fact = String((logic as any).fact)
    const sourceById = condition?.sourceQuestionId
      ? questions.find((q: any) => q.id === condition.sourceQuestionId)
      : null
    const sourceByFact = questions.find(
      (q: any) => fact === `answer.${q.questionKey}` || fact.endsWith(`.${q.questionKey}`),
    )
    let sourceKey = fact.startsWith('answer.') ? fact.slice('answer.'.length) : fact
    if (sourceById) sourceKey = sourceById.questionKey
    else if (sourceByFact) sourceKey = sourceByFact.questionKey
    rows.push({
      effect: ['SHOW', 'HIDE', 'REQUIRE'].includes(condition?.effect) ? condition.effect : 'SHOW',
      sourceKey,
      op: (OPS as readonly string[]).includes((logic as any).op) ? (logic as any).op : 'eq',
      value: formatConditionValueForInput((logic as any).value),
    })
  }
  return rows
}

const questionCondRowsToPayload = (rows: QuestionCondRow[], questions: any[]) =>
  rows
    .filter((row) => row.sourceKey.trim())
    .map((row) => {
      const sourceQuestion = questions.find((q: any) => q.questionKey === row.sourceKey.trim())
      let rawValue = row.value
      if (
        sourceQuestion?.questionType === 'YES_NO' &&
        operatorNeedsValue(row.op) &&
        rawValue !== 'true' &&
        rawValue !== 'false'
      ) {
        rawValue = 'true'
      }
      return {
        ...(sourceQuestion ? { sourceQuestionId: sourceQuestion.id } : {}),
        effect: row.effect,
        logic: {
          fact: `answer.${row.sourceKey.trim()}`,
          op: row.op,
          ...(operatorNeedsValue(row.op)
            ? { value: parseConditionValue(row.op, rawValue) }
            : {}),
        },
      }
    })

function QuestionConditionRows({
  rows,
  onChange,
  questions,
}: {
  rows: QuestionCondRow[]
  onChange: (rows: QuestionCondRow[]) => void
  questions: any[]
}) {
  const updateRow = (index: number, patch: Partial<QuestionCondRow>) => {
    onChange(
      rows.map((row, i) => {
        if (i !== index) return row
        const next = { ...row, ...patch }
        if (patch.sourceKey !== undefined) {
          const question = questions.find((item: any) => item.questionKey === patch.sourceKey)
          if (question?.questionType === 'YES_NO' && next.value !== 'true' && next.value !== 'false') {
            next.value = 'true'
          }
          if (!operatorNeedsValue(next.op)) next.value = ''
        }
        return next
      }),
    )
  }

  return (
    <div className="space-y-2">
      {rows.length === 0 && (
        <p className="text-[11px] text-gray-500">
          No conditions yet. Click <strong>Add condition</strong> to choose when this question should be shown, hidden
          or required.
        </p>
      )}
      {rows.map((row, index) => {
        const sourceQuestion = questions.find((q: any) => q.questionKey === row.sourceKey)
        const sourceType = String(sourceQuestion?.questionType ?? '')
        const isBoolean = sourceType === 'YES_NO'
        const isNumber = sourceType === 'NUMBER' || sourceType === 'RATING'
        const needsValue = operatorNeedsValue(row.op)
        return (
          <div key={index} className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-gray-500">Condition {index + 1}</span>
              <button
                type="button"
                onClick={() => onChange(rows.filter((_, i) => i !== index))}
                className="p-1 text-gray-400 hover:text-red-600"
                title="Remove this condition"
                aria-label={`Remove condition ${index + 1}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <FormField
                className="sm:col-span-3"
                label="Effect"
                tooltip="Choose what happens when the earlier answer matches this condition: SHOW this question, HIDE it, or make it REQUIRED before the participant can submit."
              >
                <select
                  value={row.effect}
                  onChange={(e) => updateRow(index, { effect: e.target.value as QuestionCondRow['effect'] })}
                  className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                >
                  <option value="SHOW">SHOW when true</option>
                  <option value="HIDE">HIDE when true</option>
                  <option value="REQUIRE">REQUIRE when true</option>
                </select>
              </FormField>
              <FormField
                className="sm:col-span-4"
                label="Earlier question"
                tooltip="Pick the earlier question whose answer controls this question. You choose from a list — there are no codes to remember."
              >
                <select
                  value={row.sourceKey}
                  onChange={(e) => updateRow(index, { sourceKey: e.target.value })}
                  className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                >
                  <option value="">Select a question…</option>
                  {questions.map((question: any) => (
                    <option key={question.id} value={question.questionKey}>
                      {question.label || question.questionKey} ({question.questionKey})
                    </option>
                  ))}
                  {row.sourceKey &&
                    !questions.some((question: any) => question.questionKey === row.sourceKey) && (
                      <option value={row.sourceKey}>{row.sourceKey} (existing)</option>
                    )}
                </select>
              </FormField>
              <FormField
                className="sm:col-span-2"
                label="Compare"
                tooltip="How to compare the earlier answer with your value. For example choose '= equals' or '≥ is greater than or equal to'."
              >
                <select
                  value={row.op}
                  onChange={(e) => updateRow(index, { op: e.target.value as ConditionOp })}
                  className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                >
                  {CONDITION_OPERATORS.map((op) => (
                    <option key={op.value} value={op.value}>
                      {operatorOptionText(op)}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField
                className="sm:col-span-3"
                label="Value"
                tooltip={
                  !needsValue
                    ? 'No value is needed — this checks whether the earlier question was answered at all.'
                    : isBoolean
                      ? 'Choose the earlier answer that should trigger this: Yes or No.'
                      : 'Enter the answer to compare with. Use commas for multiple-choice lists.'
                }
              >
                {!needsValue ? (
                  <div className="w-full px-2 py-1.5 rounded-lg border border-dashed border-gray-200 bg-gray-50 text-[11px] text-gray-400">
                    No value needed
                  </div>
                ) : isBoolean ? (
                  <select
                    value={row.value || 'true'}
                    onChange={(e) => updateRow(index, { value: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                  >
                    <option value="true">Yes (true)</option>
                    <option value="false">No (false)</option>
                  </select>
                ) : (
                  <input
                    type={isNumber ? 'number' : 'text'}
                    step={isNumber ? 'any' : undefined}
                    value={row.value}
                    onChange={(e) => updateRow(index, { value: e.target.value })}
                    placeholder={row.op === 'includes_any' || row.op === 'includes_all' || row.op === 'in' ? 'a, b' : 'answer value'}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 bg-white"
                  />
                )}
              </FormField>
            </div>
          </div>
        )
      })}
      <button
        type="button"
        onClick={() => onChange([...rows, { effect: 'SHOW', sourceKey: questions[0]?.questionKey ?? '', op: 'eq', value: '' }])}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 font-bold text-gray-700 hover:bg-gray-100"
        title="Add another condition"
      >
        <Plus className="w-3 h-3" /> Add condition
      </button>
    </div>
  )
}

interface Props {
  programmeId: string | null
  programmes: AdminFoundationalProgramme[]
  onSelectProgramme: (id: string) => void
  selectedVersionId: string | null
  onSelectVersion: (id: string | null) => void
  onFeedback: (msg: { ok?: string; err?: string }) => void
  /** Optional navigation helper so validation issues can link to the right tab. */
  onGoToStep?: (step: ValidationStep, action?: ValidationAction) => void
  /** Hide the programme switcher when already scoped inside a programme wizard. */
  hideProgrammeSelector?: boolean
}

export default function ContentBuilderPanel({
  programmeId,
  programmes,
  onSelectProgramme,
  selectedVersionId,
  onSelectVersion,
  onFeedback,
  onGoToStep,
  hideProgrammeSelector = false,
}: Props) {
  const progQuery = useAdminProgramme(programmeId ?? undefined)
  const programme = progQuery.data?.data
  const versions = programme?.versions ?? []

  useEffect(() => {
    if (!programme) return
    if (selectedVersionId && versions.some((v) => v.id === selectedVersionId)) return
    const draft = versions.find((v) => v.status === 'DRAFT')
    onSelectVersion(draft?.id ?? programme.currentVersion?.id ?? versions[0]?.id ?? null)
  }, [programme, versions, selectedVersionId, onSelectVersion])

  const versionQuery = useAdminVersion(selectedVersionId ?? undefined)
  const version = versionQuery.data?.data
  const isDraft = version?.status === 'DRAFT'
  const sections: any[] = version?.sections ?? []

  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null)
  const [activityTab, setActivityTab] = useState<'overview' | 'settings' | 'questions'>('overview')
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({})
  const [showAddSectionModal, setShowAddSectionModal] = useState(false)
  const [showAddQuestionModal, setShowAddQuestionModal] = useState(false)
  const [previewErrors, setPreviewErrors] = useState<string[] | null>(null)

  // New section form
  const [newSectionTitle, setNewSectionTitle] = useState('')
  const [newSectionUnlock, setNewSectionUnlock] = useState<(typeof UNLOCK_MODES)[number]>('ALWAYS')
  const [newSectionDep, setNewSectionDep] = useState('')
  const [newSectionDepActivity, setNewSectionDepActivity] = useState('')
  const [newSectionMandatory, setNewSectionMandatory] = useState(true)

  // Version settings editor
  const [showVersionSettings, setShowVersionSettings] = useState(false)
  const [settingFinalReview, setSettingFinalReview] = useState(true)
  const [settingAllowPause, setSettingAllowPause] = useState(false)
  const [settingAllowReEnrol, setSettingAllowReEnrol] = useState(true)
  const [settingAllowRepeat, setSettingAllowRepeat] = useState(false)
  const [settingConflictPolicy, setSettingConflictPolicy] = useState<'SHOW_ALL' | 'PRIMARY_ONLY' | 'REFER_REVIEW'>('SHOW_ALL')
  const [settingIndependentApproval, setSettingIndependentApproval] = useState(true)
  const [settingRequiresPayment, setSettingRequiresPayment] = useState(true)
  const [settingRequiresApproval, setSettingRequiresApproval] = useState(false)
  const [settingInvitationOnly, setSettingInvitationOnly] = useState(false)
  const [settingExternalEnrolment, setSettingExternalEnrolment] = useState(false)
  const [settingAllowSelfWithdraw, setSettingAllowSelfWithdraw] = useState(false)
  const [settingAllowEarlyCompletion, setSettingAllowEarlyCompletion] = useState(true)
  const [settingEarlyCompletionPolicy, setSettingEarlyCompletionPolicy] = useState<'NONE' | 'MANUAL_REVIEW'>('NONE')
  const [settingProgressMode, setSettingProgressMode] = useState<'MANDATORY_COUNT' | 'ALL_ACTIVITIES' | 'WEIGHTED_POINTS'>('MANDATORY_COUNT')

  useEffect(() => {
    const s = version?.settings as Record<string, any> | undefined
    if (!s) return
    setSettingFinalReview(s.finalReviewRequired !== false)
    setSettingAllowPause(Boolean(s.allowParticipantPause))
    setSettingAllowReEnrol(s.allowReEnrolment !== false)
    setSettingAllowRepeat(Boolean(s.allowRepeatAfterCompletion))
    setSettingConflictPolicy(s.conflictPolicy ?? 'SHOW_ALL')
    setSettingIndependentApproval(s.requireIndependentApproval !== false)
    setSettingRequiresPayment(s.requiresPayment !== false)
    setSettingRequiresApproval(Boolean(s.requiresApproval))
    setSettingInvitationOnly(Boolean(s.invitationOnly))
    setSettingExternalEnrolment(Boolean(s.externalEnrolment))
    setSettingAllowSelfWithdraw(Boolean(s.allowSelfWithdraw))
    setSettingAllowEarlyCompletion(s.allowEarlyCompletion !== false)
    setSettingEarlyCompletionPolicy(s.earlyCompletionPolicy === 'MANUAL_REVIEW' ? 'MANUAL_REVIEW' : 'NONE')
    setSettingProgressMode(
      s.progressMode === 'ALL_ACTIVITIES' || s.progressMode === 'WEIGHTED_POINTS'
        ? s.progressMode
        : 'MANDATORY_COUNT',
    )
  }, [version?.id])

  // New activity form
  const [addingActivitySectionId, setAddingActivitySectionId] = useState<string | null>(null)
  const [newActTitle, setNewActTitle] = useState('')
  const [newActType, setNewActType] = useState<(typeof ACTIVITY_TYPES)[number]>('INFORMATION_FORM')
  const [newActDelivery, setNewActDelivery] = useState<(typeof DELIVERY_LOCATIONS)[number]>('CHS')
  const [newActCompletion, setNewActCompletion] = useState<(typeof COMPLETION_METHODS)[number]>('AUTO')
  const [newActVerification, setNewActVerification] = useState<(typeof VERIFICATION_METHODS)[number]>('AUTO')
  const [newActRequiresReview, setNewActRequiresReview] = useState(false)
  const [newActMandatory, setNewActMandatory] = useState(true)
  const [newActAffectsProgression, setNewActAffectsProgression] = useState(false)
  const [newActExternalUrl, setNewActExternalUrl] = useState('')
  const [newActPassScore, setNewActPassScore] = useState('70')
  const [newActInstructions, setNewActInstructions] = useState('')

  // Selected activity edit state
  const allActivities = sections.flatMap((s: any) =>
    (s.activities ?? []).map((a: any) => ({ ...a, sectionTitle: s.title })),
  )
  const selectedActivity = allActivities.find((a) => a.id === selectedActivityId) ?? allActivities[0] ?? null

  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editInstructions, setEditInstructions] = useState('')
  const [editExternalUrl, setEditExternalUrl] = useState('')
  const [editExternalPlatform, setEditExternalPlatform] = useState('')
  const [editPassScore, setEditPassScore] = useState('')
  const [editDueOffset, setEditDueOffset] = useState('')
  const [editEstimatedMinutes, setEditEstimatedMinutes] = useState('')
  const [editAllowLateSubmission, setEditAllowLateSubmission] = useState(false)
  const [editPoints, setEditPoints] = useState('')
  const [editEvidenceRequired, setEditEvidenceRequired] = useState(false)
  const [editMandatory, setEditMandatory] = useState(true)
  const [editRequiresReview, setEditRequiresReview] = useState(false)
  const [editAffectsProgression, setEditAffectsProgression] = useState(false)
  const [editCompletion, setEditCompletion] = useState<(typeof COMPLETION_METHODS)[number]>('AUTO')
  const [editVerification, setEditVerification] = useState<(typeof VERIFICATION_METHODS)[number]>('AUTO')
  const [editDelivery, setEditDelivery] = useState<(typeof DELIVERY_LOCATIONS)[number]>('CHS')
  const [editResourcesText, setEditResourcesText] = useState('')
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null)
  const [editSectionTitle, setEditSectionTitle] = useState('')
  const [editSectionDescription, setEditSectionDescription] = useState('')
  const [editSectionMandatory, setEditSectionMandatory] = useState(true)
  const [editSectionUnlock, setEditSectionUnlock] = useState<(typeof UNLOCK_MODES)[number]>('ALWAYS')
  const [editSectionDep, setEditSectionDep] = useState('')
  const [editSectionDepActivity, setEditSectionDepActivity] = useState('')
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)
  const [editQuestionLabel, setEditQuestionLabel] = useState('')
  const [editQuestionHelpText, setEditQuestionHelpText] = useState('')
  const [editQuestionType, setEditQuestionType] = useState<(typeof QUESTION_TYPES)[number]>('SHORT_TEXT')
  const [editQuestionRequired, setEditQuestionRequired] = useState(true)
  const [editQuestionOptionsText, setEditQuestionOptionsText] = useState('')
  const [editQuestionConditions, setEditQuestionConditions] = useState<QuestionCondRow[]>([])
  const [editQuestionError, setEditQuestionError] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedActivity) return
    setEditTitle(selectedActivity.title ?? '')
    setEditDescription(selectedActivity.description ?? '')
    setEditInstructions(selectedActivity.instructions ?? '')
    const cfg = (selectedActivity.config ?? {}) as Record<string, any>
    setEditExternalUrl(cfg.externalUrl ?? '')
    setEditExternalPlatform(cfg.externalPlatform ?? '')
    setEditPassScore(cfg.passScore != null ? String(cfg.passScore) : '')
    setEditDueOffset(selectedActivity.dueOffsetDays != null ? String(selectedActivity.dueOffsetDays) : '')
    setEditEstimatedMinutes(
      selectedActivity.estimatedMinutes != null ? String(selectedActivity.estimatedMinutes) : '',
    )
    setEditAllowLateSubmission(Boolean(selectedActivity.allowLateSubmission))
    setEditPoints(selectedActivity.points != null ? String(selectedActivity.points) : '')
    setEditEvidenceRequired(cfg.evidenceRequired === true)
    setEditMandatory(Boolean(selectedActivity.isMandatory))
    setEditRequiresReview(Boolean(selectedActivity.requiresReview))
    setEditAffectsProgression(Boolean(selectedActivity.affectsProgression))
    setEditCompletion(selectedActivity.completionMethod ?? 'AUTO')
    setEditVerification(selectedActivity.verificationMethod ?? 'AUTO')
    setEditDelivery(selectedActivity.deliveryLocation ?? 'CHS')
    const resources = Array.isArray(cfg.resources) ? cfg.resources : []
    setEditResourcesText(
      resources
        .map((resource: any) =>
          typeof resource === 'string'
            ? resource
            : `${resource?.label ?? ''}|${resource?.url ?? ''}`,
        )
        .join('\n'),
    )
  }, [selectedActivity?.id])

  // New question form
  const [qLabel, setQLabel] = useState('')
  const [qKey, setQKey] = useState('')
  const [qType, setQType] = useState<(typeof QUESTION_TYPES)[number]>('SHORT_TEXT')
  const [qRequired, setQRequired] = useState(true)
  const [qOptionsText, setQOptionsText] = useState('')
  const [qCondEnabled, setQCondEnabled] = useState(false)
  const [qCondRows, setQCondRows] = useState<QuestionCondRow[]>([
    { effect: 'SHOW', sourceKey: '', op: 'eq', value: '' },
  ])

  const createVersionMut = useFoundationalAdminMutation((pid: string) =>
    foundationalAdminApi.createVersion(pid),
  )
  const updateVersionMut = useFoundationalAdminMutation(
    ({ vid, settings }: { vid: string; settings: Record<string, unknown> }) =>
      foundationalAdminApi.updateVersion(vid, settings),
  )
  const publishVersionMut = useFoundationalAdminMutation((vid: string) =>
    foundationalAdminApi.publishVersion(vid),
  )
  const createSectionMut = useFoundationalAdminMutation(
    ({ vid, data }: { vid: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.createSection(vid, data),
  )
  const deleteSectionMut = useFoundationalAdminMutation((sid: string) =>
    foundationalAdminApi.deleteSection(sid),
  )
  const updateSectionMut = useFoundationalAdminMutation(
    ({ sid, data }: { sid: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.updateSection(sid, data),
  )
  const createActivityMut = useFoundationalAdminMutation(
    ({ vid, data }: { vid: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.createActivity(vid, data),
  )
  const updateActivityMut = useFoundationalAdminMutation(
    ({ aid, data }: { aid: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.updateActivity(aid, data),
  )
  const deleteActivityMut = useFoundationalAdminMutation((aid: string) =>
    foundationalAdminApi.deleteActivity(aid),
  )
  const createQuestionMut = useFoundationalAdminMutation(
    ({ aid, data }: { aid: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.createQuestion(aid, data),
  )
  const deleteQuestionMut = useFoundationalAdminMutation((qid: string) =>
    foundationalAdminApi.deleteQuestion(qid),
  )
  const updateQuestionMut = useFoundationalAdminMutation(
    ({ qid, data }: { qid: string; data: Record<string, unknown> }) =>
      foundationalAdminApi.updateQuestion(qid, data),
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

  const handlePreview = async () => {
    if (!selectedVersionId) return
    try {
      const res = await foundationalAdminApi.previewVersion(selectedVersionId)
      const errors = res.data?.errors ?? []
      setPreviewErrors(errors)
      if (res.data?.valid) {
        onFeedback({ ok: 'Draft passed all publish checks — it is ready to publish.' })
      } else {
        onFeedback({
          err: `This draft is not ready to publish yet. Fix the ${errors.length} item${errors.length === 1 ? '' : 's'} listed below, then click Validate draft again.`,
        })
      }
    } catch (err: any) {
      onFeedback({ err: err?.response?.data?.message || err?.message || 'Could not check the draft. Please try again.' })
    }
  }

  const handlePublish = async () => {
    if (!selectedVersionId) return
    try {
      await publishVersionMut.mutateAsync(selectedVersionId)
      setPreviewErrors(null)
      onFeedback({ ok: 'Version published and set live for new participants.' })
    } catch (err: any) {
      const raw = err?.response?.data?.message
      const list = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : []
      if (list.length > 0) {
        setPreviewErrors(list)
        onFeedback({
          err: `This draft is not ready to publish yet. Fix the ${list.length} item${list.length === 1 ? '' : 's'} listed below, then try again.`,
        })
      } else {
        onFeedback({
          err: err?.message || 'Could not publish this draft. Please check the draft and try again.',
        })
      }
    }
  }

  const handleAddSection = () => {
    if (!selectedVersionId || !newSectionTitle.trim()) return
    run(async () => {
      await createSectionMut.mutateAsync({
        vid: selectedVersionId,
        data: {
          title: newSectionTitle.trim(),
          sectionKey: slugKey(newSectionTitle, `section_${sections.length + 1}`),
          sortOrder: sections.length,
          isMandatory: newSectionMandatory,
          unlockMode: newSectionUnlock,
          ...(newSectionUnlock === 'AFTER_SECTION' && newSectionDep
            ? { dependsOnSectionId: newSectionDep }
            : {}),
          ...(newSectionUnlock === 'AFTER_ACTIVITY' && newSectionDepActivity
            ? { dependsOnActivityId: newSectionDepActivity }
            : {}),
        },
      })
      setNewSectionTitle('')
      setNewSectionDep('')
      setNewSectionDepActivity('')
      setShowAddSectionModal(false)
    }, 'Section added to draft.')
  }

  const handleAddActivity = (sectionId: string) => {
    if (!selectedVersionId || !newActTitle.trim()) return
    const sec = sections.find((s) => s.id === sectionId)
    const count = (sec?.activities ?? []).length
    const actConfig: Record<string, unknown> = {}
    if (newActExternalUrl.trim()) actConfig.externalUrl = newActExternalUrl.trim()
    if (newActType === 'QUIZ') {
      const score = Number(newActPassScore)
      if (Number.isFinite(score) && score >= 0 && score <= 100) {
        actConfig.passScore = score
      }
    }
    run(async () => {
      const res: any = await createActivityMut.mutateAsync({
        vid: selectedVersionId,
        data: {
          sectionId,
          title: newActTitle.trim(),
          activityKey: `${slugKey(newActTitle, `activity_${count + 1}`)}_${Date.now().toString(36).slice(-3)}`,
          activityType: newActType,
          deliveryLocation: newActDelivery,
          completionMethod: newActCompletion,
          verificationMethod: newActVerification,
          requiresReview: newActRequiresReview,
          isMandatory: newActMandatory,
          affectsProgression: newActAffectsProgression,
          instructions: newActInstructions.trim() || undefined,
          sortOrder: count,
          config: Object.keys(actConfig).length > 0 ? actConfig : undefined,
        },
      })
      if (res?.data?.id) setSelectedActivityId(res.data.id)
      setAddingActivitySectionId(null)
      setNewActTitle('')
      setNewActExternalUrl('')
      setNewActInstructions('')
    }, 'Activity created.')
  }

  const handleSaveActivity = () => {
    if (!selectedActivity) return
    const existingConfig = (selectedActivity.config ?? {}) as Record<string, unknown>
    const nextConfig: Record<string, unknown> = {
      ...existingConfig,
      ...(editExternalUrl.trim() ? { externalUrl: editExternalUrl.trim() } : { externalUrl: undefined }),
      ...(editExternalPlatform.trim()
        ? { externalPlatform: editExternalPlatform.trim() }
        : { externalPlatform: undefined }),
    }
    if (selectedActivity.activityType === 'QUIZ') {
      if (editPassScore.trim() !== '' && Number.isFinite(Number(editPassScore))) {
        nextConfig.passScore = Number(editPassScore)
      } else {
        delete nextConfig.passScore
      }
    }
    if (editEvidenceRequired) {
      nextConfig.evidenceRequired = true
    } else {
      delete nextConfig.evidenceRequired
    }
    const resources = editResourcesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [first, second] = line.split('|').map((part) => part.trim())
        if (second !== undefined) return { label: first || second, url: second || first }
        return { label: first, url: first }
      })
      .filter((resource) => /^https?:\/\//i.test(resource.url))
    if (resources.length > 0) {
      nextConfig.resources = resources
    } else {
      delete nextConfig.resources
    }
    run(async () => {
      await updateActivityMut.mutateAsync({
        aid: selectedActivity.id,
        data: {
          title: editTitle.trim(),
          description: editDescription.trim(),
          instructions: editInstructions.trim() || undefined,
          deliveryLocation: editDelivery,
          completionMethod: editCompletion,
          verificationMethod: editVerification,
          requiresReview: editRequiresReview,
          isMandatory: editMandatory,
          affectsProgression: editAffectsProgression,
          dueOffsetDays: editDueOffset.trim() !== '' ? Number(editDueOffset) : undefined,
          estimatedMinutes:
            editEstimatedMinutes.trim() !== '' && Number.isFinite(Number(editEstimatedMinutes))
              ? Number(editEstimatedMinutes)
              : undefined,
          allowLateSubmission: editAllowLateSubmission,
          points:
            editPoints.trim() !== '' && Number.isFinite(Number(editPoints))
              ? Number(editPoints)
              : undefined,
          config: nextConfig,
        },
      })
    }, 'Activity saved.')
  }

  const handleSaveQuestionEdit = (q: any) => {
    let options: Array<Record<string, unknown>> | undefined
    if (CHOICE_TYPES.has(editQuestionType)) {
      options = parseQuestionOptionsText(editQuestionOptionsText)
      if (options.length === 0) {
        setEditQuestionError('Choice questions require at least one option.')
        return
      }
    } else if ((q.options ?? []).length > 0) {
      options = []
    }

    const conditions = questionCondRowsToPayload(
      editQuestionConditions,
      (selectedActivity?.questions ?? []).filter((item: any) => item.id !== q.id),
    )

    setEditQuestionError(null)
    run(async () => {
      await updateQuestionMut.mutateAsync({
        qid: q.id,
        data: {
          label: editQuestionLabel.trim(),
          helpText: editQuestionHelpText.trim(),
          questionType: editQuestionType,
          isRequired: editQuestionRequired,
          ...(options !== undefined ? { options } : {}),
          conditions,
        },
      })
      setEditingQuestionId(null)
    }, 'Question updated.')
  }

  const handleAddQuestion = () => {
    if (!selectedActivity || !qLabel.trim()) return
    const key = qKey.trim() || slugKey(qLabel, `q_${(selectedActivity.questions?.length ?? 0) + 1}`)
    const options = CHOICE_TYPES.has(qType) ? parseQuestionOptionsText(qOptionsText) : undefined
    if (CHOICE_TYPES.has(qType) && (!options || options.length === 0)) {
      onFeedback({ err: 'Add at least one choice option (one per line) for this question type.' })
      return
    }
    const conditions = qCondEnabled
      ? questionCondRowsToPayload(qCondRows, selectedActivity.questions ?? [])
      : undefined
    if (qCondEnabled && (!conditions || conditions.length === 0)) {
      onFeedback({ err: 'Choose an earlier question for the condition, or untick conditional visibility.' })
      return
    }

    run(async () => {
      await createQuestionMut.mutateAsync({
        aid: selectedActivity.id,
        data: {
          questionKey: key,
          label: qLabel.trim(),
          questionType: qType,
          isRequired: qRequired,
          sortOrder: selectedActivity.questions?.length ?? 0,
          ...(options && options.length > 0 ? { options } : {}),
          ...(conditions ? { conditions } : {}),
        },
      })
      setQLabel('')
      setQKey('')
      setQOptionsText('')
      setQCondEnabled(false)
      setQCondRows([{ effect: 'SHOW', sourceKey: '', op: 'eq', value: '' }])
      setShowAddQuestionModal(false)
    }, 'Question added.')
  }

  const startEditingQuestion = (q: any, questions: any[]) => {
    setEditingQuestionId(q.id)
    setEditQuestionLabel(q.label ?? '')
    setEditQuestionHelpText(q.helpText ?? '')
    setEditQuestionType(q.questionType ?? 'SHORT_TEXT')
    setEditQuestionRequired(Boolean(q.isRequired))
    setEditQuestionOptionsText(
      (q.options ?? [])
        .map(
          (opt: any) =>
            `${opt.label ?? ''} | ${opt.value ?? ''} | ${
              opt.score !== null && opt.score !== undefined ? opt.score : ''
            }`,
        )
        .join('\n'),
    )
    setEditQuestionConditions(questionConditionsToRows(q.conditions, questions))
    setEditQuestionError(null)
  }

  const focusElement = (id: string) => {
    window.setTimeout(() => {
      const el = document.getElementById(id)
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const focusable = el.matches('input, select, textarea, button')
        ? (el as HTMLElement)
        : el.querySelector<HTMLElement>('input, select, textarea, button')
      focusable?.focus({ preventScroll: true })
    }, 120)
  }

  const handleValidationAction = (issue: FriendlyValidationIssue) => {
    const action = issue.action
    if (!action) return

    if (action.kind === 'open-programmes') {
      onGoToStep?.('programmes', action)
      return
    }
    if (action.kind === 'edit-rule' || action.kind === 'open-rules') {
      onGoToStep?.('rules', action)
      return
    }

    if (action.kind === 'add-section') {
      setShowAddSectionModal(true)
      return
    }

    if (action.kind === 'add-activity') {
      const firstSection = sections[0]
      if (!firstSection) {
        setShowAddSectionModal(true)
        return
      }
      setAddingActivitySectionId(firstSection.id)
      return
    }

    if (action.kind === 'edit-section') {
      const section = sections.find(
        (item: any) =>
          (action.key && item.sectionKey === action.key) ||
          (action.name && item.title?.trim().toLowerCase() === action.name.trim().toLowerCase()),
      )
      if (!section) return
      setEditingSectionId(section.id)
      setEditSectionTitle(section.title ?? '')
      setEditSectionDescription(section.description ?? '')
      setEditSectionMandatory(Boolean(section.isMandatory))
      setEditSectionUnlock(section.unlockMode ?? 'ALWAYS')
      setEditSectionDep(section.dependsOnSectionId ?? '')
      setEditSectionDepActivity(section.dependsOnActivityId ?? '')
      return
    }

    if (action.kind === 'edit-activity' || action.kind === 'edit-question') {
      const activity = allActivities.find(
        (item: any) =>
          (action.key && item.activityKey === action.key) ||
          (action.name && item.title?.trim().toLowerCase() === action.name.trim().toLowerCase()),
      )
      if (!activity) return
      setSelectedActivityId(activity.id)

      if (action.kind === 'edit-question' && action.questionKey) {
        const question = (activity.questions ?? []).find(
          (item: any) => item.questionKey === action.questionKey,
        )
        if (question) {
          setActivityTab('questions')
          startEditingQuestion(question, activity.questions ?? [])
          return
        }
      }
      setActivityTab('overview')
      focusElement('activity-editor')
    }
  }

  if (programmes.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
        Create a programme in the Programmes tab first.
      </div>
    )
  }

  const editingSectionObj = editingSectionId
    ? sections.find((s: any) => s.id === editingSectionId) ?? null
    : null
  const addingActivitySectionObj = addingActivitySectionId
    ? sections.find((s: any) => s.id === addingActivitySectionId) ?? null
    : null
  const editingQuestionObj = editingQuestionId
    ? (selectedActivity?.questions ?? []).find((q: any) => q.id === editingQuestionId) ?? null
    : null

  return (
    <div className="space-y-4">
      {/* Compact Toolbar: Version switcher + Actions */}
      <div className="rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-sm space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {!hideProgrammeSelector && (
              <div className="inline-flex items-center gap-1.5">
                <select
                  value={programmeId ?? ''}
                  onChange={(e) => {
                    onSelectProgramme(e.target.value)
                    onSelectVersion(null)
                    setPreviewErrors(null)
                  }}
                  aria-label="Programme"
                  className="px-2.5 py-1.5 rounded-xl border border-gray-200 text-xs font-bold bg-white"
                >
                  {programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <FieldTooltip
                  text="Choose which programme you are editing. Switching only changes what is shown on this screen — it does not change any participant's enrolment."
                  label="About Programme"
                />
              </div>
            )}

            <div className="inline-flex items-center gap-1.5">
              <span className="font-semibold text-gray-500">Version:</span>
              <select
                value={selectedVersionId ?? ''}
                onChange={(e) => {
                  onSelectVersion(e.target.value)
                  setPreviewErrors(null)
                }}
                aria-label="Version"
                className="px-2.5 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold bg-gray-50"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} · {v.status}
                  </option>
                ))}
              </select>
              <FieldTooltip
                text="Choose a version to view. DRAFT versions can be edited safely. PUBLISHED and ARCHIVED versions are locked snapshots so participants who already joined keep the exact content they started with."
                label="About Version"
              />
            </div>

            {version && (
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase',
                  isDraft
                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                    : version.status === 'PUBLISHED'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-gray-100 text-gray-600',
                )}
              >
                {isDraft ? 'Editable draft' : `${version.status} · read-only`}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {programmeId && (
              <button
                type="button"
                disabled={createVersionMut.isPending}
                title="Copies the live version into a new editable draft. Nothing changes for participants until you publish it."
                onClick={() =>
                  run(async () => {
                    const res: any = await createVersionMut.mutateAsync(programmeId)
                    if (res?.data?.id) onSelectVersion(res.data.id)
                  }, 'New draft version created from live content.')
                }
                className="px-2.5 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> New draft
              </button>
            )}
            {isDraft && selectedVersionId && (
              <>
                <button
                  type="button"
                  onClick={() => setShowVersionSettings(true)}
                  title="Open settings that control joining, payment, completion, progress and progression rule conflicts for this version."
                  className="px-2.5 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> Version settings
                </button>
                <button
                  type="button"
                  onClick={handlePreview}
                  title="Runs publish checks on the draft and lists anything missing. It does not publish anything."
                  className="px-2.5 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" /> Validate
                </button>
                <button
                  type="button"
                  disabled={publishVersionMut.isPending}
                  title="Makes this draft the live version for new participants and locks it read-only. Existing participants stay on the version they joined."
                  onClick={handlePublish}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Rocket className="w-3.5 h-3.5" /> Publish draft
                </button>
              </>
            )}
          </div>
        </div>
        <FormFootnote>
          Changes save to the selected draft immediately. Participants only see them after you click{' '}
          <strong>Publish draft</strong>; existing participants keep the version they joined with.
        </FormFootnote>
      </div>

      {!isDraft && version && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-800 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          Published and archived versions are immutable so existing enrolments keep their history. Click <strong>New draft version</strong> to make edits.
        </div>
      )}

      {previewErrors && previewErrors.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold text-sm text-amber-950">
                  Things to fix before publishing ({previewErrors.length})
                </p>
                <p className="mt-0.5 text-[11px] leading-4 text-amber-800">
                  Nothing has been published yet. Fix each item below, then click <strong>Validate draft</strong>{' '}
                  again until it passes.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handlePreview}
              className="px-3 py-1.5 rounded-xl border border-amber-300 bg-white font-bold text-amber-900 hover:bg-amber-100"
            >
              Check again
            </button>
          </div>
          <div className="space-y-2">
            {previewErrors.map((raw, i) => {
              const issue = toFriendlyValidationIssue(raw)
              const action = issue.action
              const needsParentTab =
                action &&
                (action.kind === 'open-programmes' ||
                  action.kind === 'edit-rule' ||
                  action.kind === 'open-rules')
              const canJump = Boolean(action) && (!needsParentTab || Boolean(onGoToStep))
              return (
                <div
                  key={`${raw}-${i}`}
                  title={issue.raw !== issue.title ? `Original check: ${issue.raw}` : undefined}
                  className="rounded-xl border border-amber-200 bg-white/80 p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-[10px] font-black text-amber-800">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-amber-950">{issue.title}</p>
                      <p className="mt-1 text-[11px] leading-5 text-amber-900">{issue.description}</p>
                    </div>
                  </div>
                  {canJump && (
                    <button
                      type="button"
                      onClick={() => handleValidationAction(issue)}
                      title="Takes you straight to where you can fix this"
                      className="shrink-0 self-start rounded-xl border border-amber-300 bg-amber-100 px-3 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-200"
                    >
                      {issue.actionLabel ?? 'Fix this'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {versionQuery.isLoading ? (
        <div className="py-12 text-center text-sm text-gray-400">
          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Loading version…
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left outline: Collapsible Sections + Activities */}
          <div className="lg:col-span-4 rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Layers className="w-4 h-4 text-orange-600 shrink-0" />
                <h4 className="text-xs font-bold text-gray-900 truncate">
                  Outline ({sections.length} {sections.length === 1 ? 'section' : 'sections'})
                </h4>
              </div>
              {isDraft && (
                <button
                  type="button"
                  onClick={() => setShowAddSectionModal(true)}
                  title="Add a new section to this draft version"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-bold shrink-0"
                >
                  <Plus className="w-3 h-3" /> Section
                </button>
              )}
            </div>

            {sections.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-400 space-y-2">
                <p>No sections yet.</p>
                {isDraft && (
                  <button
                    type="button"
                    onClick={() => setShowAddSectionModal(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-50 text-orange-700 font-bold hover:bg-orange-100"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add first section
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {sections.map((section: any) => {
                  const isCollapsed = Boolean(collapsedSections[section.id])
                  const sectionActivities: any[] = section.activities ?? []
                  return (
                    <div key={section.id} id={`section-card-${section.id}`} className="p-3 space-y-2">
                      <div className="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedSections((prev) => ({
                              ...prev,
                              [section.id]: !prev[section.id],
                            }))
                          }
                          className="flex items-start gap-1.5 text-left min-w-0 flex-1 group"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5 text-gray-400 mt-0.5 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-gray-400 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-900 truncate group-hover:text-orange-700">
                              {section.title}
                            </p>
                            <p className="text-[10px] text-gray-400 flex flex-wrap items-center gap-1 mt-0.5">
                              <span>
                                {sectionActivities.length}{' '}
                                {sectionActivities.length === 1 ? 'activity' : 'activities'}
                              </span>
                              {!section.isMandatory && <span>· optional</span>}
                              {section.unlockMode && section.unlockMode !== 'ALWAYS' && (
                                <span>· gated</span>
                              )}
                            </p>
                          </div>
                        </button>

                        {isDraft && (
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setAddingActivitySectionId(section.id)}
                              className="p-1.5 rounded-lg text-orange-600 hover:bg-orange-50"
                              title="Add a new activity inside this section"
                              aria-label={`Add activity to ${section.title}`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSectionId(section.id)
                                setEditSectionTitle(section.title ?? '')
                                setEditSectionDescription(section.description ?? '')
                                setEditSectionMandatory(Boolean(section.isMandatory))
                                setEditSectionUnlock(section.unlockMode ?? 'ALWAYS')
                                setEditSectionDep(section.dependsOnSectionId ?? '')
                                setEditSectionDepActivity(section.dependsOnActivityId ?? '')
                              }}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                              title="Edit this section's title, unlock rule and whether it is mandatory"
                              aria-label={`Edit section ${section.title}`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => run(() => deleteSectionMut.mutateAsync(section.id), 'Section deleted.')}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                              title="Delete this section and its activities from the draft"
                              aria-label="Delete section"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {!isCollapsed && (
                        <div className="pl-4 space-y-1">
                          {sectionActivities.length === 0 ? (
                            <p className="text-[11px] text-gray-400 italic py-1">
                              No activities yet.
                            </p>
                          ) : (
                            sectionActivities.map((act: any) => {
                              const isSelected = selectedActivity?.id === act.id
                              return (
                                <div
                                  key={act.id}
                                  onClick={() => setSelectedActivityId(act.id)}
                                  className={cn(
                                    'cursor-pointer rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 transition-all',
                                    isSelected
                                      ? 'border-orange-300 bg-orange-50/70'
                                      : 'border-transparent hover:bg-gray-50 hover:border-gray-100',
                                  )}
                                >
                                  <div className="min-w-0">
                                    <p
                                      className={cn(
                                        'text-xs font-semibold truncate',
                                        isSelected ? 'text-orange-900' : 'text-gray-800',
                                      )}
                                    >
                                      {act.title}
                                    </p>
                                    <p className="text-[10px] text-gray-400 truncate">
                                      {ACTIVITY_TYPE_LABELS[act.activityType] ?? act.activityType} ·{' '}
                                      {(act.questions ?? []).length}Q
                                    </p>
                                  </div>
                                  {isDraft && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        run(() => deleteActivityMut.mutateAsync(act.id), 'Activity deleted.')
                                      }}
                                      className="p-1 text-gray-300 hover:text-red-600 shrink-0"
                                      title="Delete this activity and its questions from the draft"
                                      aria-label="Delete activity"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              )
                            })
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Right pane: Selected Activity workspace with sub-tabs */}
          <div className="lg:col-span-8">
            {!selectedActivity ? (
              <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center text-xs text-gray-500">
                Select an activity on the left (or add a section and activity) to edit its instructions, verification settings, and questions.
              </div>
            ) : (
              <div
                id="activity-editor"
                className="rounded-2xl border border-gray-100 bg-white shadow-sm text-xs"
              >
                {/* Activity Header */}
                <div className="px-5 pt-4 pb-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-orange-600 truncate">
                      {selectedActivity.sectionTitle} · {ACTIVITY_TYPE_LABELS[selectedActivity.activityType] ?? selectedActivity.activityType}
                    </p>
                    <h4 className="text-sm font-bold text-gray-900 mt-0.5 truncate">
                      {selectedActivity.title}
                    </h4>
                  </div>
                  {isDraft && activityTab !== 'questions' && (
                    <button
                      type="button"
                      onClick={handleSaveActivity}
                      disabled={updateActivityMut.isPending}
                      title="Saves these activity details on the draft version. Publish the draft to make them live."
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold disabled:opacity-50 shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" /> Save activity
                    </button>
                  )}
                  {isDraft && activityTab === 'questions' && (
                    <button
                      type="button"
                      onClick={() => setShowAddQuestionModal(true)}
                      title="Add a new question to this activity"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add question
                    </button>
                  )}
                </div>

                {/* Activity Sub-tabs */}
                <div
                  className="px-5 border-b border-gray-100 flex items-center gap-1 overflow-x-auto bg-gray-50/40"
                  role="tablist"
                  aria-label="Activity editor sections"
                >
                  {[
                    { id: 'overview' as const, label: 'Overview & Content', icon: FileText },
                    { id: 'settings' as const, label: 'Settings & Verification', icon: SlidersHorizontal },
                    {
                      id: 'questions' as const,
                      label: `Questions (${(selectedActivity.questions ?? []).length})`,
                      icon: HelpCircle,
                    },
                  ].map((tab) => {
                    const active = activityTab === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActivityTab(tab.id)}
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

                {/* Sub-tab 1: Overview & Content */}
                {activityTab === 'overview' && (
                  <div className="p-5 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FormField
                        className={selectedActivity.activityType === 'QUIZ' ? '' : 'sm:col-span-2'}
                        label="Title"
                        tooltip="The name participants see in their task list. Changing it affects this draft version only."
                      >
                        <input
                          id="activity-title-input"
                          disabled={!isDraft}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                        />
                      </FormField>
                      {selectedActivity.activityType === 'QUIZ' && (
                        <FormField
                          label="Quiz pass score (%)"
                          tooltip="Minimum percentage (0–100) needed to pass this quiz. A lower score means the quiz is not marked complete."
                        >
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={!isDraft}
                            value={editPassScore}
                            onChange={(e) => setEditPassScore(e.target.value)}
                            placeholder="e.g. 70"
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                          />
                        </FormField>
                      )}
                    </div>

                    <FormField
                      label="Description"
                      tooltip="A short summary participants see before opening the activity. Helps them understand what it is at a glance."
                    >
                      <textarea
                        rows={2}
                        disabled={!isDraft}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                      />
                    </FormField>

                    <FormField
                      label="Instructions"
                      tooltip="Detailed steps shown inside the activity. Tell participants exactly what to do, what to bring and what to submit."
                    >
                      <textarea
                        rows={3}
                        disabled={!isDraft}
                        value={editInstructions}
                        onChange={(e) => setEditInstructions(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                      />
                    </FormField>

                    {(editDelivery !== 'CHS' || selectedActivity.activityType === 'LINK_ACTIVITY') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <FormField
                          label="External URL"
                          tooltip="The web address participants open to do this activity outside CHS. It should start with https://."
                        >
                          <input
                            disabled={!isDraft}
                            value={editExternalUrl}
                            onChange={(e) => setEditExternalUrl(e.target.value)}
                            placeholder="https://…"
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                          />
                        </FormField>
                        {editDelivery !== 'CHS' && (
                          <FormField
                            label="External platform"
                            tooltip="Optional name of the outside tool or place, e.g. Zoom, Typeform or Challenge Hub. Shown to participants so they know where they are going."
                          >
                            <input
                              disabled={!isDraft}
                              value={editExternalPlatform}
                              onChange={(e) => setEditExternalPlatform(e.target.value)}
                              placeholder="e.g. Zoom, Typeform, Challenge Hub"
                              className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                            />
                          </FormField>
                        )}
                      </div>
                    )}

                    <FormField
                      label="Activity resources"
                      tooltip="Optional links to helpful files or pages. Put one per line as Label|https://… and participants will see them as resource links inside the activity."
                    >
                      <textarea
                        rows={2}
                        disabled={!isDraft}
                        value={editResourcesText}
                        onChange={(e) => setEditResourcesText(e.target.value)}
                        placeholder="Template guide|https://example.com/guide"
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50 font-mono text-[11px]"
                      />
                    </FormField>

                    <FormFootnote>
                      Saves these activity changes to the draft version. Participants keep seeing the last published
                      version until you click <strong>Publish draft</strong>.
                    </FormFootnote>
                  </div>
                )}

                {/* Sub-tab 2: Settings & Verification */}
                {activityTab === 'settings' && (
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <FormField
                        label="Delivery location"
                        tooltip="Where participants do this activity: inside CHS, somewhere external (a link or offline), or a mix of both (hybrid)."
                      >
                        <select
                          disabled={!isDraft}
                          value={editDelivery}
                          onChange={(e) => setEditDelivery(e.target.value as any)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white disabled:bg-gray-50"
                        >
                          {DELIVERY_LOCATIONS.map((d) => (
                            <option key={d} value={d}>
                              {DELIVERY_LABELS[d] ?? d}
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <FormField
                        label="Completion method"
                        tooltip="What marks this activity as done: automatic when submitted, staff manually, when evidence is uploaded, or when an outside system reports it."
                      >
                        <select
                          disabled={!isDraft}
                          value={editCompletion}
                          onChange={(e) => setEditCompletion(e.target.value as any)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white disabled:bg-gray-50"
                        >
                          {COMPLETION_METHODS.map((c) => (
                            <option key={c} value={c}>
                              {COMPLETION_LABELS[c] ?? c}
                            </option>
                          ))}
                        </select>
                      </FormField>
                      <FormField
                        label="Verification method"
                        tooltip="Who or what checks the activity is really done before it counts: automatic check, admin, account manager, agent, evidence review, or an external system."
                      >
                        <select
                          disabled={!isDraft}
                          value={editVerification}
                          onChange={(e) => setEditVerification(e.target.value as any)}
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white disabled:bg-gray-50"
                        >
                          {VERIFICATION_METHODS.map((v) => (
                            <option key={v} value={v}>
                              {VERIFICATION_LABELS[v] ?? v}
                            </option>
                          ))}
                        </select>
                      </FormField>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <FormField
                        label="Due offset (days from start)"
                        tooltip="How many days after a participant enrols this activity is due. Leave blank for no due date; for example 7 means due one week after they start."
                      >
                        <input
                          type="number"
                          disabled={!isDraft}
                          value={editDueOffset}
                          onChange={(e) => setEditDueOffset(e.target.value)}
                          placeholder="Optional (e.g. 7)"
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                        />
                      </FormField>
                      <FormField
                        label="Estimated minutes"
                        tooltip="Rough time this activity takes, in minutes. Shown to participants to help them plan their workload."
                      >
                        <input
                          type="number"
                          min={0}
                          disabled={!isDraft}
                          value={editEstimatedMinutes}
                          onChange={(e) => setEditEstimatedMinutes(e.target.value)}
                          placeholder="Optional"
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                        />
                      </FormField>
                      <FormField
                        label="Points"
                        tooltip="Points awarded when this activity is completed. Used for weighted progress and assessment scores."
                      >
                        <input
                          type="number"
                          min={0}
                          disabled={!isDraft}
                          value={editPoints}
                          onChange={(e) => setEditPoints(e.target.value)}
                          placeholder="0"
                          className="w-full px-3 py-2 rounded-xl border border-gray-200 disabled:bg-gray-50"
                        />
                      </FormField>
                    </div>

                    <div className="rounded-xl border border-gray-100 bg-gray-50/50 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <CheckboxField
                        checked={editMandatory}
                        onChange={setEditMandatory}
                        disabled={!isDraft}
                        label="Mandatory"
                        tooltip="Tick if every participant must complete this activity. Mandatory activities count towards progress and completion."
                      />
                      <CheckboxField
                        checked={editRequiresReview}
                        onChange={setEditRequiresReview}
                        disabled={!isDraft}
                        label="Requires verification review"
                        tooltip="Tick if a staff member must approve the submission before it counts as complete. It will appear in the Reviews tab."
                      />
                      <CheckboxField
                        checked={editAffectsProgression}
                        onChange={setEditAffectsProgression}
                        disabled={!isDraft}
                        label="Answers affect progression rules"
                        tooltip="Tick to let answers or scores from this activity feed the Progression Rules tab. Untick to ignore it when recommending next steps."
                      />
                      <CheckboxField
                        checked={editAllowLateSubmission}
                        onChange={setEditAllowLateSubmission}
                        disabled={!isDraft}
                        label="Allow late submission"
                        tooltip="Tick to let participants submit after the due date. Untick to lock submissions once the due date has passed."
                      />
                      <CheckboxField
                        checked={editEvidenceRequired}
                        onChange={setEditEvidenceRequired}
                        disabled={!isDraft}
                        label="Evidence required"
                        tooltip="Tick if participants must upload a file or link as proof. They will not be able to submit without it."
                      />
                    </div>

                    <FormFootnote>
                      Saves these activity settings to the draft version. Click <strong>Save activity</strong> above to
                      keep your changes.
                    </FormFootnote>
                  </div>
                )}

                {/* Sub-tab 3: Questions */}
                {activityTab === 'questions' && (
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-gray-500 flex items-center gap-1.5">
                        Participants answer these questions in order inside this activity.
                        <FieldTooltip
                          text="These are the questions participants answer inside this activity, in the order shown. Add a question or edit an existing one using the buttons."
                          label="About activity questions"
                        />
                      </p>
                    </div>

                    {(selectedActivity.questions ?? []).length === 0 ? (
                      <div className="rounded-xl border border-dashed border-gray-200 p-6 text-center text-gray-400 space-y-2">
                        <p>
                          No questions configured yet. Leave empty for a read-only information activity, or add your
                          first question.
                        </p>
                        {isDraft && (
                          <button
                            type="button"
                            onClick={() => setShowAddQuestionModal(true)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-50 text-orange-700 font-bold hover:bg-orange-100"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add first question
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(selectedActivity.questions ?? []).map((q: any, idx: number) => (
                          <div
                            key={q.id}
                            id={`question-card-${q.id}`}
                            className="rounded-xl border border-gray-100 bg-gray-50/60 px-3.5 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-gray-900 truncate">
                                <span className="text-gray-400 mr-1.5">{idx + 1}.</span>
                                {q.label}{' '}
                                {q.isRequired && <span className="text-orange-600">*</span>}
                              </p>
                              <p className="text-[11px] text-gray-500 mt-0.5">
                                {QUESTION_TYPE_LABELS[q.questionType] ?? q.questionType}
                                {(q.options ?? []).length > 0 && ` · ${q.options.length} options`}
                                {(q.conditions ?? []).length > 0 && ` · ${q.conditions.length} condition(s)`}
                              </p>
                            </div>
                            {isDraft && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => startEditingQuestion(q, selectedActivity.questions ?? [])}
                                  className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-[11px] font-bold text-gray-600 hover:bg-gray-50"
                                  title="Edit this question's wording, answer type and conditions"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => run(() => deleteQuestionMut.mutateAsync(q.id), 'Question removed.')}
                                  className="p-1.5 text-gray-400 hover:text-red-600"
                                  title="Delete this question from the draft"
                                  aria-label="Delete question"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: Version Settings */}
      {isDraft && selectedVersionId && showVersionSettings && (
        <FormModal
          size="xl"
          icon={SlidersHorizontal}
          title="Version Rules & Completion Settings"
          subtitle="Control how participants join this version, how progress is measured, and what happens on completion."
          onClose={() => setShowVersionSettings(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowVersionSettings(false)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updateVersionMut.isPending}
                title="Saves these switches to the draft version above."
                onClick={() =>
                  run(async () => {
                    await updateVersionMut.mutateAsync({
                      vid: selectedVersionId,
                      settings: {
                        finalReviewRequired: settingFinalReview,
                        allowParticipantPause: settingAllowPause,
                        allowReEnrolment: settingAllowReEnrol,
                        allowRepeatAfterCompletion: settingAllowRepeat,
                        conflictPolicy: settingConflictPolicy,
                        requireIndependentApproval: settingIndependentApproval,
                        requiresPayment: settingRequiresPayment,
                        requiresApproval: settingRequiresApproval,
                        invitationOnly: settingInvitationOnly,
                        externalEnrolment: settingExternalEnrolment,
                        allowSelfWithdraw: settingAllowSelfWithdraw,
                        allowEarlyCompletion: settingAllowEarlyCompletion,
                        earlyCompletionPolicy: settingEarlyCompletionPolicy,
                        progressMode: settingProgressMode,
                      },
                    })
                    setShowVersionSettings(false)
                  }, 'Version settings saved.')
                }
                className="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold disabled:opacity-50"
              >
                {updateVersionMut.isPending ? 'Saving…' : 'Save settings'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                Enrolment &amp; access
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-gray-100 bg-gray-50/50 p-3">
                <CheckboxField
                  checked={settingRequiresPayment}
                  onChange={setSettingRequiresPayment}
                  label="Requires payment at enrolment (off = free/waived)"
                  tooltip="When ticked, participants must pay for the option they choose before starting. Untick for free programmes or admin-waived access."
                />
                <CheckboxField
                  checked={settingRequiresApproval}
                  onChange={setSettingRequiresApproval}
                  label="Requires staff approval before activation"
                  tooltip="New enrolments wait for an admin or account manager to approve them before the participant gets access."
                />
                <CheckboxField
                  checked={settingInvitationOnly}
                  onChange={setSettingInvitationOnly}
                  label="Invitation / staff-enrolled only"
                  tooltip="Hides this programme from public sign-up. Only staff can enrol businesses by invitation."
                />
                <CheckboxField
                  checked={settingExternalEnrolment}
                  onChange={setSettingExternalEnrolment}
                  label="External enrolment only (staff-enrolled)"
                  tooltip="Businesses cannot sign themselves up. Staff must enrol them manually from the Participants tab."
                />
                <CheckboxField
                  checked={settingAllowReEnrol}
                  onChange={setSettingAllowReEnrol}
                  label="Allow re-enrolment after expiry / withdrawal"
                  tooltip="Lets a business join the programme again after their enrolment expires or is withdrawn. Untick to block repeat attempts."
                />
                <CheckboxField
                  checked={settingAllowRepeat}
                  onChange={setSettingAllowRepeat}
                  label="Allow repeat after completion"
                  tooltip="Lets a business who already finished the programme enrol again in a later cohort. Untick to stop repeat completions."
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                Participation &amp; review
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-gray-100 bg-gray-50/50 p-3">
                <CheckboxField
                  checked={settingFinalReview}
                  onChange={setSettingFinalReview}
                  label="Final review required before completion"
                  tooltip="When ticked, a staff member must approve the participant's final review before the programme counts as completed. Untick to complete automatically when all required work is done."
                />
                <CheckboxField
                  checked={settingIndependentApproval}
                  onChange={setSettingIndependentApproval}
                  label="Block self-approval on submissions"
                  tooltip="Stops the same staff member who submitted evidence from approving it. Keeps verification fair and independent."
                />
                <CheckboxField
                  checked={settingAllowPause}
                  onChange={setSettingAllowPause}
                  label="Allow participant self-pause / resume"
                  tooltip="Lets participants pause their own programme clock and restart it later. Untick if only admins should pause or resume."
                />
                <CheckboxField
                  checked={settingAllowSelfWithdraw}
                  onChange={setSettingAllowSelfWithdraw}
                  label="Allow participant self-withdrawal"
                  tooltip="Lets participants leave the programme themselves from their dashboard. Untick if only staff can withdraw someone."
                />
                <CheckboxField
                  checked={settingAllowEarlyCompletion}
                  onChange={setSettingAllowEarlyCompletion}
                  label="Record / allow early completion"
                  tooltip="Lets the programme finish before the chosen duration ends once all required activities are done. The early finish is recorded on the enrolment."
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                Progress &amp; rule policies
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FormField
                  label="Early completion policy"
                  tooltip="What happens when a participant finishes early: 'None' just records it and completes the programme; 'Require final review' sends it to staff for approval first."
                >
                  <select
                    value={settingEarlyCompletionPolicy}
                    onChange={(e) => setSettingEarlyCompletionPolicy(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                  >
                    <option value="NONE">None (record only)</option>
                    <option value="MANUAL_REVIEW">Require final review</option>
                  </select>
                </FormField>
                <FormField
                  label="Progress mode"
                  tooltip="How the progress percentage is calculated: Mandatory count = only required activities; All activities = every activity including optional; Weighted points = by the points each activity is worth."
                >
                  <select
                    value={settingProgressMode}
                    onChange={(e) => setSettingProgressMode(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                  >
                    <option value="MANDATORY_COUNT">Mandatory count</option>
                    <option value="ALL_ACTIVITIES">All activities</option>
                    <option value="WEIGHTED_POINTS">Weighted points</option>
                  </select>
                </FormField>
                <FormField
                  label="Rule conflict"
                  tooltip="What to do when more than one progression rule matches: Show all sorted by priority, show only the first (primary) match, or refer to staff for review."
                >
                  <select
                    value={settingConflictPolicy}
                    onChange={(e) => setSettingConflictPolicy(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white"
                  >
                    <option value="SHOW_ALL">Show all (sorted)</option>
                    <option value="PRIMARY_ONLY">Primary only</option>
                    <option value="REFER_REVIEW">Refer to review</option>
                  </select>
                </FormField>
              </div>
            </div>

            <FormFootnote>
              These settings apply to this draft version and future evaluations. Existing enrolments keep the settings
              from the version they joined.
            </FormFootnote>
          </div>
        </FormModal>
      )}

      {/* MODAL 2: Add Section */}
      {isDraft && showAddSectionModal && (
        <FormModal
          icon={Layers}
          title="Add section"
          subtitle="Group related activities together in this draft version."
          onClose={() => setShowAddSectionModal(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowAddSectionModal(false)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddSection}
                disabled={createSectionMut.isPending || !newSectionTitle.trim()}
                title="Adds this section to the end of the draft version."
                className="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold disabled:opacity-50"
              >
                {createSectionMut.isPending ? 'Adding…' : 'Add section'}
              </button>
            </>
          }
        >
          <FormField
            label="Section title"
            tooltip="The heading participants see for this group of activities, e.g. 'Understanding Your Business'. Sections appear in the order shown on the left."
            required
          >
            <input
              id="new-section-title-input"
              value={newSectionTitle}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="e.g. Understanding Your Business"
              className="w-full px-3 py-2 rounded-xl border border-gray-200"
            />
          </FormField>
          <FormField
            label="When does it unlock?"
            tooltip="Choose when participants can open this section: 'Always available' shows it straight away; the other options hold it back until another section or an activity is completed."
          >
            <select
              value={newSectionUnlock}
              onChange={(e) => setNewSectionUnlock(e.target.value as any)}
              className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
            >
              {UNLOCK_MODES.map((m) => (
                <option key={m} value={m}>
                  {UNLOCK_LABELS[m] ?? m}
                </option>
              ))}
            </select>
          </FormField>
          {newSectionUnlock === 'AFTER_SECTION' && (
            <FormField
              label="Depends on section"
              tooltip="Pick the section that must be completed before this new section unlocks."
            >
              <select
                value={newSectionDep}
                onChange={(e) => setNewSectionDep(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                <option value="">Choose section…</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          {newSectionUnlock === 'AFTER_ACTIVITY' && (
            <FormField
              label="Depends on activity"
              tooltip="Pick the activity that must be completed before this new section unlocks."
            >
              <select
                value={newSectionDepActivity}
                onChange={(e) => setNewSectionDepActivity(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                <option value="">Choose activity…</option>
                {allActivities.map((a: any) => (
                  <option key={a.id} value={a.id}>
                    {a.sectionTitle}: {a.title}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <CheckboxField
            checked={newSectionMandatory}
            onChange={setNewSectionMandatory}
            label="Mandatory section"
            tooltip="When ticked, all required activities in this section count towards programme completion. Untick to make it optional."
          />
          <FormFootnote>
            Adds a new section to the end of this draft version. It stays invisible to participants until you add
            activities and publish the draft.
          </FormFootnote>
        </FormModal>
      )}

      {/* MODAL 3: Edit Section */}
      {isDraft && editingSectionObj && (
        <FormModal
          icon={Pencil}
          title={`Edit section · ${editingSectionObj.title}`}
          subtitle="Update section title, description, unlock rules, and completion requirement."
          onClose={() => setEditingSectionId(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setEditingSectionId(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    await updateSectionMut.mutateAsync({
                      sid: editingSectionObj.id,
                      data: {
                        title: editSectionTitle.trim(),
                        description: editSectionDescription.trim(),
                        isMandatory: editSectionMandatory,
                        unlockMode: editSectionUnlock,
                        dependsOnSectionId:
                          editSectionUnlock === 'AFTER_SECTION' ? editSectionDep : '',
                        dependsOnActivityId:
                          editSectionUnlock === 'AFTER_ACTIVITY' ? editSectionDepActivity : '',
                      },
                    })
                    setEditingSectionId(null)
                  }, 'Section updated.')
                }
                disabled={updateSectionMut.isPending || !editSectionTitle.trim()}
                className="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold disabled:opacity-50"
              >
                {updateSectionMut.isPending ? 'Saving…' : 'Save section'}
              </button>
            </>
          }
        >
          <FormField
            label="Section title"
            tooltip="The heading participants see for this group of activities, e.g. 'Understanding Your Business'. Keep it short and clear."
            required
          >
            <input
              value={editSectionTitle}
              onChange={(e) => setEditSectionTitle(e.target.value)}
              placeholder="Section title"
              className="w-full px-3 py-2 rounded-xl border border-gray-200"
            />
          </FormField>
          <FormField
            label="Description (optional)"
            tooltip="A sentence shown under the section title explaining what this section covers. Leave blank if the title is enough."
          >
            <input
              value={editSectionDescription}
              onChange={(e) => setEditSectionDescription(e.target.value)}
              placeholder="Description (optional)"
              className="w-full px-3 py-2 rounded-xl border border-gray-200"
            />
          </FormField>
          <FormField
            label="When does it unlock?"
            tooltip="Controls when participants can open this section: 'Always available' shows it straight away; the other options hold it back until another section or a specific activity is completed."
          >
            <select
              value={editSectionUnlock}
              onChange={(e) => setEditSectionUnlock(e.target.value as any)}
              className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
            >
              {UNLOCK_MODES.map((m) => (
                <option key={m} value={m}>
                  {UNLOCK_LABELS[m] ?? m}
                </option>
              ))}
            </select>
          </FormField>
          {editSectionUnlock === 'AFTER_SECTION' && (
            <FormField
              label="Depends on section"
              tooltip="Pick the section that must be completed before this one unlocks. Only used when unlock mode is 'Unlocks after another section'."
            >
              <select
                value={editSectionDep}
                onChange={(e) => setEditSectionDep(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                <option value="">Choose section…</option>
                {sections
                  .filter((s) => s.id !== editingSectionObj.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
              </select>
            </FormField>
          )}
          {editSectionUnlock === 'AFTER_ACTIVITY' && (
            <FormField
              label="Depends on activity"
              tooltip="Pick the activity that must be completed before this section unlocks. Only used when unlock mode is 'Unlocks after a specific activity'."
            >
              <select
                value={editSectionDepActivity}
                onChange={(e) => setEditSectionDepActivity(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                <option value="">Choose activity…</option>
                {allActivities.map((a: any) => (
                  <option key={a.id} value={a.id}>
                    {a.sectionTitle}: {a.title}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <CheckboxField
            checked={editSectionMandatory}
            onChange={setEditSectionMandatory}
            label="Mandatory section"
            tooltip="When ticked, all required activities in this section count towards programme completion. Untick to make it optional."
          />
          <FormFootnote>
            Saves these changes to this section in the draft version. Published versions stay locked so existing
            participants' history does not change.
          </FormFootnote>
        </FormModal>
      )}

      {/* MODAL 4: Add Activity */}
      {isDraft && addingActivitySectionObj && (
        <FormModal
          size="lg"
          icon={Plus}
          title={`Add activity to “${addingActivitySectionObj.title}”`}
          subtitle="Configure the activity type, delivery, and verification — then add questions in the editor."
          onClose={() => setAddingActivitySectionId(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setAddingActivitySectionId(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleAddActivity(addingActivitySectionObj.id)}
                disabled={createActivityMut.isPending || !newActTitle.trim()}
                title="Creates this activity in the section. Add questions in the panel on the right afterwards."
                className="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold disabled:opacity-50"
              >
                {createActivityMut.isPending ? 'Adding…' : 'Add activity'}
              </button>
            </>
          }
        >
          <FormField
            label="Activity title"
            tooltip="The name participants see in their task list, e.g. 'Upload your business plan'. Keep it short and action-focused."
            required
          >
            <input
              id={`new-activity-title-input-${addingActivitySectionObj.id}`}
              value={newActTitle}
              onChange={(e) => setNewActTitle(e.target.value)}
              placeholder="e.g. Upload your business plan"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField
              label="Activity type"
              tooltip="What kind of activity this is. It changes what participants do: a quiz asks questions and checks a pass mark, a document upload asks for a file, an external activity opens a link."
            >
              <select
                value={newActType}
                onChange={(e) => setNewActType(e.target.value as any)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                {ACTIVITY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ACTIVITY_TYPE_LABELS[t] ?? t}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label="Where it happens"
              tooltip="Inside CHS keeps the work on this platform. External sends participants to a link or offline task. Hybrid means part is on CHS and part is elsewhere."
            >
              <select
                value={newActDelivery}
                onChange={(e) => setNewActDelivery(e.target.value as any)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                {DELIVERY_LOCATIONS.map((d) => (
                  <option key={d} value={d}>
                    {DELIVERY_LABELS[d] ?? d}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label="How it completes"
              tooltip="What marks this activity as done: automatic when submitted, staff manually, when evidence is uploaded, or when an outside system reports completion."
            >
              <select
                value={newActCompletion}
                onChange={(e) => setNewActCompletion(e.target.value as any)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                {COMPLETION_METHODS.map((c) => (
                  <option key={c} value={c}>
                    {COMPLETION_LABELS[c] ?? c}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label="Who verifies it"
              tooltip="Who or what checks the work is really done before it counts: automatic check, admin, account manager, agent, evidence review, or an external system."
            >
              <select
                value={newActVerification}
                onChange={(e) => setNewActVerification(e.target.value as any)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                {VERIFICATION_METHODS.map((v) => (
                  <option key={v} value={v}>
                    {VERIFICATION_LABELS[v] ?? v}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          {(newActDelivery !== 'CHS' || newActType === 'LINK_ACTIVITY') && (
            <FormField
              label="External link"
              tooltip="The web address participants open to do this activity outside CHS. It must start with https://."
            >
              <input
                value={newActExternalUrl}
                onChange={(e) => setNewActExternalUrl(e.target.value)}
                placeholder="https://…"
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
              />
            </FormField>
          )}
          {newActType === 'QUIZ' && (
            <FormField
              label="Quiz pass score (%)"
              tooltip="The minimum percentage (0–100) a participant needs to pass this quiz. Scoring below this means the quiz is not marked complete."
            >
              <input
                type="number"
                min={0}
                max={100}
                value={newActPassScore}
                onChange={(e) => setNewActPassScore(e.target.value)}
                placeholder="e.g. 70"
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
              />
            </FormField>
          )}
          <FormField
            label="Instructions (optional)"
            tooltip="Step-by-step guidance shown inside the activity. Tell participants what to do, what to bring and what a good submission looks like."
          >
            <textarea
              rows={2}
              value={newActInstructions}
              onChange={(e) => setNewActInstructions(e.target.value)}
              placeholder="Explain what the participant needs to do…"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
            />
          </FormField>
          <div className="flex flex-wrap items-center gap-4">
            <CheckboxField
              checked={newActMandatory}
              onChange={setNewActMandatory}
              label="Mandatory"
              tooltip="Tick if every participant must complete this activity. Mandatory activities count towards progress and completion."
            />
            <CheckboxField
              checked={newActRequiresReview}
              onChange={setNewActRequiresReview}
              label="Requires human review"
              tooltip="Tick if a staff member must check the submission before it counts as complete. It will appear in the Reviews tab."
            />
            <CheckboxField
              checked={newActAffectsProgression}
              onChange={setNewActAffectsProgression}
              label="Answers affect progression rules"
              tooltip="Tick if answers or scores from this activity should be used by Progression Rules. Untick to ignore it when recommending next steps."
            />
          </div>
          <FormFootnote>
            Creates the activity in this section of the draft version. Next, add questions or detailed instructions in
            the editor. Participants only see it after you publish the draft.
          </FormFootnote>
        </FormModal>
      )}

      {/* MODAL 5: Add Question */}
      {isDraft && selectedActivity && showAddQuestionModal && (
        <FormModal
          size="lg"
          icon={HelpCircle}
          title={`Add question · ${selectedActivity.title}`}
          subtitle="Configure the question wording, answer format, options, and conditional logic."
          onClose={() => setShowAddQuestionModal(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowAddQuestionModal(false)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddQuestion}
                disabled={createQuestionMut.isPending || !qLabel.trim()}
                title="Adds this question to the end of the current activity in the draft."
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white font-bold disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Add question
              </button>
            </>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField
              className="sm:col-span-2"
              label="Question label"
              tooltip="The question participants read, e.g. 'Do you have a business website?'. Keep it short and direct."
              required
            >
              <input
                value={qLabel}
                onChange={(e) => setQLabel(e.target.value)}
                placeholder="e.g. Do you have a business website?"
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
              />
            </FormField>
            <FormField
              label="Question code (optional)"
              tooltip="A short unique code rules can use to refer to this answer, e.g. website_has_site. Leave blank and we will make one from the question text."
            >
              <input
                value={qKey}
                onChange={(e) => setQKey(e.target.value)}
                placeholder="Auto-created"
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white font-mono"
              />
            </FormField>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:flex-wrap">
            <FormField
              label="Answer type"
              tooltip="What kind of answer you expect: short text, long text, pick one, pick many, yes/no, date, number, file upload, web link, rating or dropdown."
            >
              <select
                value={qType}
                onChange={(e) => setQType(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-gray-200 bg-white"
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_LABELS[t] ?? t}
                  </option>
                ))}
              </select>
            </FormField>
            <CheckboxField
              className="sm:mb-2"
              checked={qRequired}
              onChange={setQRequired}
              label="Required"
              tooltip="Tick to make this question compulsory before the participant can submit the activity."
            />
            <CheckboxField
              className="sm:mb-2"
              checked={qCondEnabled}
              onChange={setQCondEnabled}
              label="Conditional visibility"
              tooltip="Tick to show, hide or require this question only when an earlier question's answer matches a rule. Leave unticked to always show the question normally."
            />
          </div>

          {CHOICE_TYPES.has(qType) && (
            <FormField
              label="Choice options"
              tooltip="One choice per line. Format: Label | stored value | score. Only the label is required — 'Yes | 10' adds a score and auto-creates a stored value."
            >
              <textarea
                rows={3}
                value={qOptionsText}
                onChange={(e) => setQOptionsText(e.target.value)}
                placeholder={'Yes, we have a website | 10\nNo website yet | 0'}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white font-mono"
              />
            </FormField>
          )}

          {qCondEnabled && (
            <div className="space-y-2 rounded-xl bg-gray-50/70 border border-gray-200 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-gray-600">
                Trigger this question when…
                <FieldTooltip
                  text="Choose an earlier question from the list and how its answer should compare. No codes to type — we build the rule for you."
                  label="About conditional visibility"
                />
              </p>
              {(selectedActivity.questions ?? []).length === 0 ? (
                <p className="text-[11px] text-gray-500">
                  This is the first question in this activity. Add another question first if you want to make this one
                  depend on an earlier answer.
                </p>
              ) : (
                <QuestionConditionRows
                  rows={qCondRows}
                  onChange={setQCondRows}
                  questions={selectedActivity.questions ?? []}
                />
              )}
            </div>
          )}

          <FormFootnote>
            Adds this question to the current activity in the draft version. Participants answer questions in the order
            shown; publish the draft when you are ready for them to see it.
          </FormFootnote>
        </FormModal>
      )}

      {/* MODAL 6: Edit Question */}
      {isDraft && selectedActivity && editingQuestionObj && (
        <FormModal
          size="lg"
          icon={Pencil}
          title="Edit question"
          subtitle={`Key: ${editingQuestionObj.questionKey}`}
          onClose={() => setEditingQuestionId(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setEditingQuestionId(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 font-bold text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSaveQuestionEdit(editingQuestionObj)}
                disabled={updateQuestionMut.isPending || !editQuestionLabel.trim()}
                title="Saves these question changes to the draft version."
                className="px-4 py-2 rounded-xl bg-orange-600 text-white font-bold disabled:opacity-50"
              >
                {updateQuestionMut.isPending ? 'Saving…' : 'Save question'}
              </button>
            </>
          }
        >
          <FormField
            label="Question label"
            tooltip="The question text participants read, e.g. 'Do you have a business website?'. Keep it clear and direct."
            required
          >
            <input
              value={editQuestionLabel}
              onChange={(e) => setEditQuestionLabel(e.target.value)}
              placeholder="Question label"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
            />
          </FormField>
          <FormField
            label="Help text (optional)"
            tooltip="Extra hint shown underneath the question to help participants answer, e.g. 'Include your main website address'. Leave blank if not needed."
          >
            <input
              value={editQuestionHelpText}
              onChange={(e) => setEditQuestionHelpText(e.target.value)}
              placeholder="Help text (optional)"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
            />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <FormField
              label="Answer type"
              tooltip="What kind of answer participants give. Choice types show a list of options; a file upload asks for proof; a number only accepts digits."
            >
              <select
                value={editQuestionType}
                onChange={(e) => setEditQuestionType(e.target.value as any)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white"
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_LABELS[t] ?? t}
                  </option>
                ))}
              </select>
            </FormField>
            <CheckboxField
              className="sm:mb-2"
              checked={editQuestionRequired}
              onChange={setEditQuestionRequired}
              label="Required"
              tooltip="Tick to make this question compulsory before the participant can submit the activity."
            />
          </div>
          {CHOICE_TYPES.has(editQuestionType) && (
            <FormField
              label="Choice options"
              tooltip="One choice per line in the format Label | stored value | score. Only the label is required — 'Yes | 10' adds a score and creates the stored value automatically; 'Yes | yes | 10' sets all three."
            >
              <textarea
                rows={3}
                value={editQuestionOptionsText}
                onChange={(e) => setEditQuestionOptionsText(e.target.value)}
                placeholder={'Yes | yes | 10\nNo | no | 0'}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white font-mono"
              />
            </FormField>
          )}
          <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/70 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-gray-600">
              Show / hide / require this question based on earlier answers
              <FieldTooltip
                text="Optional. Choose an earlier question and a comparison, and this question will only show, hide or become required when that answer matches. Leave empty to always show it normally."
                label="About question conditions"
              />
            </p>
            <QuestionConditionRows
              rows={editQuestionConditions}
              onChange={setEditQuestionConditions}
              questions={(selectedActivity.questions ?? []).filter(
                (item: any) => item.id !== editingQuestionObj.id,
              )}
            />
          </div>
          {editQuestionError && (
            <p className="text-[11px] font-semibold text-red-600">{editQuestionError}</p>
          )}
          <FormFootnote>
            Saves these changes to this question in the draft version. Answers already submitted are kept; new
            participants see the updated question once you publish the draft.
          </FormFootnote>
        </FormModal>
      )}
    </div>
  )
}
