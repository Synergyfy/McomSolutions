import { Injectable } from '@nestjs/common';

export type ConditionOperator =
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
  | 'in';

const OPERATORS: ConditionOperator[] = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'includes',
  'includes_any',
  'includes_all',
  'exists',
  'not_exists',
  'in',
];

const VALUE_REQUIRED: ConditionOperator[] = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'includes',
  'includes_any',
  'includes_all',
  'in',
];

export type ConditionNode = ConditionRule | ConditionGroup;

export interface ConditionRule {
  fact: string;
  op: ConditionOperator | string;
  value?: unknown;
}

export interface ConditionGroup {
  all?: ConditionNode[];
  any?: ConditionNode[];
  not?: ConditionNode | ConditionNode[];
}

export type FactsMap = Record<string, unknown>;

/** Reads a dotted fact path from a flat map first, then nested objects. */
export function getFact(facts: FactsMap | null | undefined, path: string): unknown {
  if (!facts || !path) return undefined;
  if (Object.prototype.hasOwnProperty.call(facts, path)) {
    return facts[path];
  }
  let cursor: unknown = facts;
  for (const segment of path.split('.')) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  return cursor;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => valuesEqual(item, b[index]));
  }
  if (
    a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const aKeys = Object.keys(a as Record<string, unknown>);
    const bKeys = Object.keys(b as Record<string, unknown>);
    return (
      aKeys.length === bKeys.length &&
      aKeys.every((key) =>
        valuesEqual(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key],
        ),
      )
    );
  }
  return false;
}

function compareValues(a: unknown, b: unknown): number | null {
  const aNum = typeof a === 'number' ? a : typeof a === 'string' && a.trim() !== '' ? Number(a) : NaN;
  const bNum = typeof b === 'number' ? b : typeof b === 'string' && b.trim() !== '' ? Number(b) : NaN;
  if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
    return aNum === bNum ? 0 : aNum > bNum ? 1 : -1;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    return a === b ? 0 : a > b ? 1 : -1;
  }
  return null;
}

/**
 * Pure evaluator for the Foundational Access Programme condition DSL.
 *
 * Supports nested `all` / `any` / `not` groups and the operators listed in
 * the implementation plan (§4.6). Unknown operators or missing facts evaluate
 * to `false` (fail closed) while `validate()` surfaces configuration errors at
 * publish time.
 */
@Injectable()
export class FoundationalConditionService {
  evaluate(logic: unknown, facts: FactsMap): boolean {
    return this.evaluateNode(logic, facts, 0);
  }

  private evaluateNode(node: unknown, facts: FactsMap, depth: number): boolean {
    if (depth > 20 || !node || typeof node !== 'object' || Array.isArray(node)) return false;
    const record = node as Record<string, unknown>;
    const hasGroupKey = 'all' in record || 'any' in record || 'not' in record;
    if (!hasGroupKey) {
      return this.evaluateRule(record as unknown as ConditionRule, facts);
    }

    if ('all' in record) {
      const children = record.all;
      if (!Array.isArray(children) || children.length === 0) return false;
      if (!children.every((child) => this.evaluateNode(child, facts, depth + 1))) return false;
    }
    if ('any' in record) {
      const children = record.any;
      if (!Array.isArray(children) || children.length === 0) return false;
      if (!children.some((child) => this.evaluateNode(child, facts, depth + 1))) return false;
    }
    if ('not' in record) {
      const children = Array.isArray(record.not) ? record.not : [record.not];
      if (children.length === 0) return false;
      // Negation of the grouped child condition(s): true only when none match.
      if (children.some((child) => this.evaluateNode(child, facts, depth + 1))) return false;
    }
    return true;
  }

  private evaluateRule(rule: ConditionRule, facts: FactsMap): boolean {
    if (!rule.fact || typeof rule.fact !== 'string') return false;
    const factValue = getFact(facts, rule.fact);
    const op = rule.op as ConditionOperator;
    const expected = rule.value;

    switch (op) {
      case 'eq':
        return valuesEqual(factValue, expected);
      case 'neq':
        return !valuesEqual(factValue, expected);
      case 'gt': {
        const cmp = compareValues(factValue, expected);
        return cmp !== null && cmp > 0;
      }
      case 'gte': {
        const cmp = compareValues(factValue, expected);
        return cmp !== null && cmp >= 0;
      }
      case 'lt': {
        const cmp = compareValues(factValue, expected);
        return cmp !== null && cmp < 0;
      }
      case 'lte': {
        const cmp = compareValues(factValue, expected);
        return cmp !== null && cmp <= 0;
      }
      case 'includes': {
        if (Array.isArray(factValue)) {
          return factValue.some((item) => valuesEqual(item, expected));
        }
        if (typeof factValue === 'string' && typeof expected === 'string') {
          return factValue.includes(expected);
        }
        return false;
      }
      case 'includes_any': {
        if (!Array.isArray(factValue) || !Array.isArray(expected)) return false;
        return expected.some((target) =>
          factValue.some((item) => valuesEqual(item, target)),
        );
      }
      case 'includes_all': {
        if (!Array.isArray(factValue) || !Array.isArray(expected)) return false;
        return expected.every((target) =>
          factValue.some((item) => valuesEqual(item, target)),
        );
      }
      case 'exists':
        return (
          factValue !== undefined &&
          factValue !== null &&
          !(typeof factValue === 'string' && factValue.trim() === '') &&
          !(Array.isArray(factValue) && factValue.length === 0)
        );
      case 'not_exists':
        return !this.evaluateRule({ fact: rule.fact, op: 'exists' }, facts);
      case 'in': {
        if (!Array.isArray(expected)) return false;
        return expected.some((item) => valuesEqual(item, factValue));
      }
      default:
        return false;
    }
  }

  /** Returns human-readable configuration errors for publish validation. */
  validate(logic: unknown, path = 'condition'): string[] {
    const errors: string[] = [];
    this.validateNode(logic, path, errors, 0);
    return errors;
  }

  private validateNode(node: unknown, path: string, errors: string[], depth: number): void {
    if (depth > 10) {
      errors.push(`${path}: condition nesting is too deep`);
      return;
    }
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      errors.push(`${path}: condition must be an object`);
      return;
    }
    const record = node as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length === 0) {
      errors.push(`${path}: condition cannot be empty`);
      return;
    }
    const allowed = new Set(['all', 'any', 'not', 'fact', 'op', 'value']);
    for (const key of keys) {
      if (!allowed.has(key)) {
        errors.push(`${path}: unknown condition key "${key}"`);
      }
    }

    const isGroup = 'all' in record || 'any' in record || 'not' in record;
    if (isGroup) {
      if ('fact' in record || 'op' in record || 'value' in record) {
        errors.push(`${path}: a group cannot also have fact/op/value`);
      }
      for (const groupKey of ['all', 'any', 'not'] as const) {
        if (!(groupKey in record)) continue;
        const raw = record[groupKey];
        const children = Array.isArray(raw) ? raw : [raw];
        if (groupKey !== 'not' && children.length === 0) {
          errors.push(`${path}.${groupKey}: must contain at least one condition`);
          continue;
        }
        if (groupKey === 'not' && children.length !== 1) {
          errors.push(`${path}.not: must contain a single condition`);
          continue;
        }
        children.forEach((child, index) =>
          this.validateNode(child, `${path}.${groupKey}[${index}]`, errors, depth + 1),
        );
      }
      return;
    }

    if (typeof record.fact !== 'string' || record.fact.trim() === '') {
      errors.push(`${path}.fact: fact path is required`);
    }
    if (typeof record.op !== 'string' || !OPERATORS.includes(record.op as ConditionOperator)) {
      errors.push(`${path}.op: unsupported operator "${String(record.op)}"`);
      return;
    }
    const op = record.op as ConditionOperator;
    if (VALUE_REQUIRED.includes(op) && record.value === undefined) {
      errors.push(`${path}.value: value is required for "${op}"`);
    }
    if (['includes_any', 'includes_all', 'in'].includes(op) && !Array.isArray(record.value)) {
      errors.push(`${path}.value: "${op}" requires an array value`);
    }
  }
}
