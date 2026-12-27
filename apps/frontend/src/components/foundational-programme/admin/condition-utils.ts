/**
 * Shared condition helpers for question visibility rules and progression rules.
 * The UI shows plain-English labels / math symbols while the stored value remains
 * the backend operator code (eq, gte, lt, ...).
 */

export type ConditionOp =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'includes'
  | 'includes_any'
  | 'includes_all'
  | 'exists'
  | 'not_exists'
  | 'in'

export interface ConditionOperatorOption {
  value: ConditionOp
  symbol: string
  label: string
  /** Short explanation used in tooltips and previews. */
  hint: string
}

export const CONDITION_OPERATORS: ConditionOperatorOption[] = [
  {
    value: 'eq',
    symbol: '=',
    label: 'equals',
    hint: 'The value must be exactly the same as the one you enter.',
  },
  {
    value: 'neq',
    symbol: '≠',
    label: 'does not equal',
    hint: 'The value must be anything other than the one you enter.',
  },
  {
    value: 'gt',
    symbol: '>',
    label: 'is greater than',
    hint: 'For numbers: the participant value must be bigger than this number.',
  },
  {
    value: 'gte',
    symbol: '≥',
    label: 'is greater than or equal to',
    hint: 'For numbers: the participant value must be this number or higher (for example 50 or more).',
  },
  {
    value: 'lt',
    symbol: '<',
    label: 'is less than',
    hint: 'For numbers: the participant value must be smaller than this number.',
  },
  {
    value: 'lte',
    symbol: '≤',
    label: 'is less than or equal to',
    hint: 'For numbers: the participant value must be this number or lower.',
  },
  {
    value: 'includes',
    symbol: 'includes',
    label: 'contains',
    hint: 'A text answer contains this word, or a list answer has this one item.',
  },
  {
    value: 'includes_any',
    symbol: 'contains any of',
    label: 'contains any of',
    hint: 'For list answers: the participant chose at least one of the values you enter (separate them with commas).',
  },
  {
    value: 'includes_all',
    symbol: 'contains all of',
    label: 'contains all of',
    hint: 'For list answers: the participant chose every value you enter (separate them with commas).',
  },
  {
    value: 'in',
    symbol: 'is one of',
    label: 'is one of',
    hint: 'The answer matches any of the values you enter (separate them with commas).',
  },
  {
    value: 'exists',
    symbol: 'is answered',
    label: 'has a value',
    hint: 'True as soon as the participant gives any answer or the data exists. No value needed.',
  },
  {
    value: 'not_exists',
    symbol: 'is blank',
    label: 'is empty / missing',
    hint: 'True when the participant has not answered or the data is empty. No value needed.',
  },
]

export const OPS = CONDITION_OPERATORS.map((o) => o.value)

export function getOperator(op: string): ConditionOperatorOption {
  return (
    CONDITION_OPERATORS.find((operator) => operator.value === op) ?? {
      value: op as ConditionOp,
      symbol: op,
      label: op,
      hint: '',
    }
  )
}

/** e.g. "≥ is greater than or equal to" — shown to users instead of "gte". */
export function operatorLabel(op: string): string {
  const meta = getOperator(op)
  return `${meta.symbol} ${meta.label}`
}

export function operatorOptionText(op: ConditionOperatorOption): string {
  return `${op.symbol}  ${op.label}`
}

export function operatorNeedsValue(op: string): boolean {
  return op !== 'exists' && op !== 'not_exists'
}

export function isListOperator(op: string): boolean {
  return op === 'includes_any' || op === 'includes_all' || op === 'in'
}

export function isNumericOperator(op: string): boolean {
  return op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte'
}

const parseScalar = (raw: string): unknown => {
  const value = raw.trim()
  if (value === 'true') return true
  if (value === 'false') return false
  if (value !== '' && !Number.isNaN(Number(value))) return Number(value)
  return value
}

/**
 * Coerce a typed condition value for the backend (numbers, booleans, arrays).
 */
export function parseConditionValue(op: string, raw: string): unknown {
  if (op === 'exists' || op === 'not_exists') return undefined
  if (isListOperator(op)) {
    return raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map(parseScalar)
  }
  return parseScalar(raw)
}

/** Turn a stored condition value back into text for editing. */
export function formatConditionValueForInput(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map((item) => String(item)).join(', ')
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return String(value)
}

export function formatConditionValue(value: unknown, valueType?: 'number' | 'boolean' | 'text' | 'list'): string {
  if (value === undefined) return ''
  if (Array.isArray(value)) return value.map((item) => formatConditionValue(item, 'text')).join(', ')
  if (valueType === 'boolean' || typeof value === 'boolean') {
    if (value === true || value === 'true') return 'Yes'
    if (value === false || value === 'false') return 'No'
  }
  return String(value)
}
