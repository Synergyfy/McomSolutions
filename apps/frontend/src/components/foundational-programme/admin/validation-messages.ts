export type ValidationStep = 'programmes' | 'content' | 'rules'

export type ValidationActionKind =
  | 'add-option'
  | 'edit-option'
  | 'open-programmes'
  | 'add-section'
  | 'add-activity'
  | 'edit-section'
  | 'edit-activity'
  | 'edit-question'
  | 'edit-rule'
  | 'open-rules'

export interface ValidationAction {
  kind: ValidationActionKind
  /** Option name / section title / activity title / rule name when relevant. */
  name?: string
  /** Backend key for sections, activities or questions when available. */
  key?: string
  questionKey?: string
}

export interface FriendlyValidationIssue {
  /** Original message returned by the backend (kept for debugging/tooltips). */
  raw: string
  title: string
  description: string
  /** Which admin step the user needs to visit to fix this. */
  step?: ValidationStep
  actionLabel?: string
  /** Direct action the button should perform. */
  action?: ValidationAction
}

const STEP_LABELS: Record<ValidationStep, string> = {
  programmes: 'Programmes & Options',
  content: 'Content Builder',
  rules: 'Progression Rules',
}

const ACTION_LABELS: Record<ValidationActionKind, string> = {
  'add-option': 'Add participation option',
  'edit-option': 'Fix this option',
  'open-programmes': 'Open Programmes & Options',
  'add-section': 'Add a section',
  'add-activity': 'Add an activity',
  'edit-section': 'Edit this section',
  'edit-activity': 'Edit this activity',
  'edit-question': 'Edit this question',
  'edit-rule': 'Edit this rule',
  'open-rules': 'Open Progression Rules',
}

interface Rule {
  test: RegExp | string
  build: (match: RegExpMatchArray | null, raw: string) => Omit<FriendlyValidationIssue, 'raw'>
}

const RULES: Rule[] = [
  {
    test: 'Programme must have at least one active participation option',
    build: () => ({
      title: 'Add at least one active participation option',
      description:
        'A participation option is the duration and price a business chooses when they join — for example “30 days — £90”. This programme has no active option right now, so businesses would have nothing to pick at checkout and the draft cannot go live. Go to Step 1: Programmes & Options, find your programme, click “Add option” and make sure at least one option is switched to Active.',
      step: 'programmes',
      actionLabel: 'Go to Programmes & Options',
    }),
  },
  {
    test: 'Programme is archived and cannot be published',
    build: () => ({
      title: 'This programme is archived',
      description:
        'Archived programmes are kept for history and cannot go live again. Create a new programme or restore this one before publishing.',
      step: 'programmes',
      actionLabel: 'Go to Programmes & Options',
    }),
  },
  {
    test: /^Option "(.+)" must have a duration greater than zero$/,
    build: (m) => ({
      title: `Option “${m?.[1]}” needs a longer duration`,
      description:
        'The duration is how many days a business gets to finish the programme. Set it to at least 1 day in Programmes & Options.',
      step: 'programmes',
      actionLabel: 'Fix option in Programmes & Options',
    }),
  },
  {
    test: /^Option "(.+)" must have a non-negative price$/,
    build: (m) => ({
      title: `Option “${m?.[1]}” has an invalid price`,
      description:
        'A price cannot be negative. Enter £0 or more (use 0 to make the option free) in Programmes & Options.',
      step: 'programmes',
      actionLabel: 'Fix option in Programmes & Options',
    }),
  },
  {
    test: 'Every active option must have a name',
    build: () => ({
      title: 'Give every active option a name',
      description:
        'Each option shown to businesses needs a short label like “30 days” or “Retail Sprint”. Open Programmes & Options, edit the option and add a name — or switch it to Inactive.',
      step: 'programmes',
      actionLabel: 'Fix options in Programmes & Options',
    }),
  },
  {
    test: /^Option "(.+)" availability window is invalid$/,
    build: (m) => ({
      title: `Option “${m?.[1]}” has wrong availability dates`,
      description:
        'The option’s start date must come before its end date. Open Programmes & Options and correct the dates.',
      step: 'programmes',
      actionLabel: 'Fix option in Programmes & Options',
    }),
  },
  {
    test: 'Version must have at least one active section',
    build: () => ({
      title: 'Add at least one section to this draft',
      description:
        'Sections are the groups of activities participants work through, e.g. “Understanding Your Business”. Use the “Add section” box at the bottom of the left-hand column, then add an activity inside it.',
      step: 'content',
    }),
  },
  {
    test: 'Version must have at least one active activity in an active section',
    build: () => ({
      title: 'Add at least one activity to this draft',
      description:
        'Participants need something to do. Open a section on the left and click “+ Activity” to add one — a section with no activities cannot be published.',
      step: 'content',
    }),
  },
  {
    test: /^Section "(.+?)".*AFTER_SECTION unlock requires a dependency section$/,
    build: (m) => ({
      title: `Section “${m?.[1]}” needs a section to unlock after`,
      description:
        'This section is set to unlock after another section, but none is chosen yet. Edit the section, pick the section that must be completed first, or change “When does it unlock?” to “Always available”.',
      step: 'content',
    }),
  },
  {
    test: /^Section "(.+?)".*AFTER_ACTIVITY unlock requires a dependency activity$/,
    build: (m) => ({
      title: `Section “${m?.[1]}” needs an activity to unlock after`,
      description:
        'This section is set to unlock after a specific activity, but none is chosen yet. Edit the section and pick the activity — or change “When does it unlock?” to “Always available”.',
      step: 'content',
    }),
  },
  {
    test: /^Section "(.+?)".*a section cannot depend on itself$/,
    build: (m) => ({
      title: `Section “${m?.[1]}” is waiting on itself`,
      description:
        'A section cannot unlock after itself. Edit the section and choose a different dependency, or set it to “Always available”.',
      step: 'content',
    }),
  },
  {
    test: /^Section "(.+?)".*section dependencies form a cycle$/,
    build: (m) => ({
      title: `Section “${m?.[1]}” is locked in a loop`,
      description:
        'These sections wait for each other, so participants could never unlock them. Edit one of the sections and change its unlock order so there is a clear first section.',
      step: 'content',
    }),
  },
  {
    test: /^Section "(.+?)".*dependent (section|activity) does not exist in this version$/,
    build: (m) => ({
      title: `Section “${m?.[1]}” points to a missing dependency`,
      description:
        'The section or activity this section waits for was deleted. Edit the section and choose an existing one, or set it to “Always available”.',
      step: 'content',
    }),
  },
  {
    test: /^Activity "(.+?)".*external activities cannot use automatic completion/i,
    build: (m) => ({
      title: `Activity “${m?.[1]}” cannot complete automatically`,
      description:
        'Because this activity happens outside CHS, someone or something needs to confirm it was done. Edit the activity and choose “When evidence is submitted” or a staff/external verification method.',
      step: 'content',
    }),
  },
  {
    test: /^Activity "(.+?)".*requires at least one question$/i,
    build: (m) => ({
      title: `Activity “${m?.[1]}” needs at least one question`,
      description:
        'Question-based activities need a question participants can answer. Select the activity and use the “Add question” form on the right.',
      step: 'content',
    }),
  },
  {
    test: /^Activity "(.+?)".*quiz requires a pass score/i,
    build: (m) => ({
      title: `Quiz “${m?.[1]}” needs a pass score`,
      description:
        'Enter a pass mark between 0 and 100 (for example 70) in the “Quiz pass score (%)” field and click Save activity.',
      step: 'content',
    }),
  },
  {
    test: /^Activity "(.+?)".*quiz pass score must be between 0 and 100/i,
    build: (m) => ({
      title: `Quiz “${m?.[1]}” pass score must be 0–100`,
      description: 'Set the quiz pass score to a percentage between 0 and 100, then save the activity.',
      step: 'content',
    }),
  },
  {
    test: /^Activity "(.+?)".*choice questions require at least one option/i,
    build: (m) => ({
      title: `A choice question in “${m?.[1]}” needs options`,
      description:
        'Open the activity, edit that choice question and add at least one answer line (one option per line), then save.',
      step: 'content',
    }),
  },
  {
    test: /^Activity "(.+?)".*external activities require a valid external URL or clear instructions/i,
    build: (m) => ({
      title: `Activity “${m?.[1]}” is missing a link or instructions`,
      description:
        'Add a full link starting with https:// in “External URL”, or write clear instructions (at least 10 characters) so participants know what to do.',
      step: 'content',
    }),
  },
  {
    test: /^Progression rule "(.+?)".*select a target access pass$/i,
    build: (m) => ({
      title: `Rule “${m?.[1]}” needs an Access Pass`,
      description:
        'This rule recommends an Access Pass but none is selected. Open Progression Rules, edit the rule and pick the Access Pass from “Target Product Access Pass” — or change the outcome type.',
      step: 'rules',
      actionLabel: 'Go to Progression Rules',
    }),
  },
  {
    test: /^Progression rule "(.+?)".*select a target membership plan$/i,
    build: (m) => ({
      title: `Rule “${m?.[1]}” needs a Membership plan`,
      description:
        'This rule recommends a Membership but none is selected. Open Progression Rules, edit the rule and choose the plan from “Target Membership Plan” — or change the outcome type.',
      step: 'rules',
      actionLabel: 'Go to Progression Rules',
    }),
  },
  {
    test: /^Progression rule "(.+?)".*target (access pass|membership plan).*(no longer exists|is archived)$/i,
    build: (m) => ({
      title: `Rule “${m?.[1]}” points to an unavailable plan`,
      description:
        'The plan this rule recommends was archived or removed. Open Progression Rules, edit the rule and choose a different existing plan.',
      step: 'rules',
      actionLabel: 'Go to Progression Rules',
    }),
  },
  {
    test: /^Progression rule "(.+?)".*membership plan does not offer the selected tier$/i,
    build: (m) => ({
      title: `Rule “${m?.[1]}” picked a tier the plan does not offer`,
      description:
        'Open Progression Rules, edit the rule and choose a tier that exists on the membership plan — or set the tier to “Any tier”.',
      step: 'rules',
      actionLabel: 'Go to Progression Rules',
    }),
  },
]

function inferStep(raw: string): ValidationStep | undefined {
  if (/^Progression rule/i.test(raw) || /condition/i.test(raw)) return 'rules'
  if (/^Option |^Programme /i.test(raw) || /participation option/i.test(raw)) return 'programmes'
  if (/^(Section|Activity) /i.test(raw)) return 'content'
  return undefined
}

function inferAction(raw: string, step?: ValidationStep): ValidationAction | undefined {
  if (/at least one active participation option/i.test(raw)) {
    return { kind: 'add-option' }
  }
  const optionMatch = raw.match(/^Option "(.+)"/)
  if (optionMatch) {
    return { kind: 'edit-option', name: optionMatch[1] }
  }
  if (/^Programme is archived/i.test(raw)) {
    return { kind: 'open-programmes' }
  }
  if (/at least one active section/i.test(raw)) {
    return { kind: 'add-section' }
  }
  if (/at least one active activity/i.test(raw)) {
    return { kind: 'add-activity' }
  }
  const questionMatch = raw.match(/^Activity "(.+?)" \(([^)]+)\) → "([^"]+)":/)
  if (questionMatch) {
    return {
      kind: 'edit-question',
      name: questionMatch[1],
      key: questionMatch[2],
      questionKey: questionMatch[3],
    }
  }
  const sectionMatch = raw.match(/^Section "(.+?)" \(([^)]+)\)/)
  if (sectionMatch) {
    return { kind: 'edit-section', name: sectionMatch[1], key: sectionMatch[2] }
  }
  if (/^Section "(.+?)"/i.test(raw)) {
    const match = raw.match(/^Section "(.+?)"/)
    return { kind: 'edit-section', name: match?.[1] }
  }
  const activityMatch = raw.match(/^Activity "(.+?)" \(([^)]+)\)/)
  if (activityMatch) {
    return { kind: 'edit-activity', name: activityMatch[1], key: activityMatch[2] }
  }
  const ruleMatch = raw.match(/^Progression rule "(.+?)"/i)
  if (ruleMatch) {
    return { kind: 'edit-rule', name: ruleMatch[1] }
  }
  if (step === 'programmes') return { kind: 'open-programmes' }
  if (step === 'rules') return { kind: 'open-rules' }
  return undefined
}

/** Turn a backend validation string into a plain-English issue with next steps. */
export function toFriendlyValidationIssue(raw: string): FriendlyValidationIssue {
  const step = inferStep(raw)
  const action = inferAction(raw, step)
  const actionLabel = action ? ACTION_LABELS[action.kind] : undefined

  for (const rule of RULES) {
    if (typeof rule.test === 'string') {
      if (raw === rule.test) {
        return { raw, ...rule.build(null, raw), step: step ?? undefined, action, actionLabel }
      }
      continue
    }
    const match = raw.match(rule.test)
    if (match) {
      return { raw, ...rule.build(match, raw), step: step ?? undefined, action, actionLabel }
    }
  }
  return {
    raw,
    title: 'Something in this draft needs fixing',
    description: `${raw}.${step ? ` Fix this in ${STEP_LABELS[step]}, then click Validate draft again.` : ' Fix this in the draft, then click Validate draft again.'}`,
    step,
    action,
    actionLabel,
  }
}
