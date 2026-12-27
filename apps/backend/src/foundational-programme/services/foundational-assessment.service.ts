import { Injectable } from '@nestjs/common';

export interface AssessmentOptionShape {
  value: string;
  score?: number | null;
}

export interface AssessmentQuestionShape {
  questionKey: string;
  questionType: string;
  scoring?: unknown;
  options?: AssessmentOptionShape[];
}

export interface AssessmentActivityShape {
  activityType: string;
  config?: unknown;
  assessmentConfig?: unknown;
  questions?: AssessmentQuestionShape[];
}

export interface AssessmentCategorySummary {
  score: number;
  max: number;
  percent: number;
  band: string | null;
}

export interface AssessmentScoreResult {
  totalScore: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  passScore: number;
  resultCategory: string | null;
  categories: Record<string, AssessmentCategorySummary>;
  /** Scoring used exclusively for quiz pass/fail semantics. */
  isScored: boolean;
}

interface ResultBand {
  id: string;
  label?: string;
  minPercent: number;
  maxPercent: number;
}

interface CategoryConfig {
  key: string;
  label?: string;
  weight?: number;
}

function asRecord(value: unknown): Record<string, any> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, any>;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure configurable scoring engine for ASSESSMENT, QUIZ and FINAL_ASSESSMENT
 * activities. Never hardcodes question types or business rules: scores come
 * from `question.scoring`, option scores and `assessmentConfig`.
 */
@Injectable()
export class FoundationalAssessmentService {
  scoreActivity(
    activity: AssessmentActivityShape,
    answers: Record<string, unknown>,
  ): AssessmentScoreResult {
    const config = asRecord(activity.config) ?? {};
    const assessmentConfig = asRecord(activity.assessmentConfig) ?? {};
    const resultBands: ResultBand[] = Array.isArray(assessmentConfig.resultBands)
      ? assessmentConfig.resultBands
          .map((band: any) => ({
            id: String(band?.id ?? band?.label ?? ''),
            label: band?.label ? String(band.label) : undefined,
            minPercent: Number(band?.minPercent ?? 0),
            maxPercent: Number(band?.maxPercent ?? 100),
          }))
          .filter((band: ResultBand) => band.id !== '')
      : Array.isArray(config.resultBands)
        ? (config.resultBands as ResultBand[]).map((band) => ({
            id: String((band as any)?.id ?? (band as any)?.label ?? ''),
            label: (band as any)?.label ? String((band as any).label) : undefined,
            minPercent: Number((band as any)?.minPercent ?? 0),
            maxPercent: Number((band as any)?.maxPercent ?? 100),
          }))
        : [];

    const categoryConfig: CategoryConfig[] = Array.isArray(assessmentConfig.categories)
      ? assessmentConfig.categories
          .filter((category: any) => category && typeof category.key === 'string')
          .map((category: any) => ({
            key: String(category.key),
            label: category.label ? String(category.label) : undefined,
            weight:
              typeof category.weight === 'number' && Number.isFinite(category.weight)
                ? category.weight
                : 1,
          }))
      : [];

    const categoryWeight = new Map<string, number>();
    for (const category of categoryConfig) {
      categoryWeight.set(category.key, category.weight ?? 1);
    }

    const rawCategories = new Map<string, { score: number; max: number }>();
    const ensureCategory = (key: string) => {
      let entry = rawCategories.get(key);
      if (!entry) {
        entry = { score: 0, max: 0 };
        rawCategories.set(key, entry);
      }
      return entry;
    };
    for (const category of categoryConfig) ensureCategory(category.key);

    let anyScored = false;

    for (const question of activity.questions ?? []) {
      const scoring = asRecord(question.scoring) ?? {};
      const categoryKey =
        typeof scoring.category === 'string' && scoring.category.trim() !== ''
          ? scoring.category.trim()
          : 'general';
      const questionWeight =
        typeof scoring.weight === 'number' && Number.isFinite(scoring.weight)
          ? scoring.weight
          : 1;
      const category = ensureCategory(categoryKey);
      if (!categoryWeight.has(categoryKey)) categoryWeight.set(categoryKey, 1);

      const value = answers[question.questionKey];
      const computed = this.scoreQuestion(question, scoring, value);
      if (!computed || computed.max <= 0) continue;
      anyScored = anyScored || computed.max > 0;
      const factor = questionWeight > 0 ? questionWeight : 1;
      category.score += computed.score * factor;
      category.max += computed.max * factor;
    }

    const categories: Record<string, AssessmentCategorySummary> = {};
    let weightedScore = 0;
    let weightedMax = 0;
    for (const [key, entry] of rawCategories) {
      const percent = entry.max > 0 ? round((entry.score / entry.max) * 100) : 0;
      const band = this.resolveBand(percent, resultBands);
      categories[key] = {
        score: round(entry.score),
        max: round(entry.max),
        percent,
        band: band?.label ?? band?.id ?? null,
      };
      const weight = categoryWeight.get(key) ?? 1;
      const effectiveWeight = weight > 0 ? weight : 1;
      weightedScore += entry.score * effectiveWeight;
      weightedMax += entry.max * effectiveWeight;
    }

    const percent = weightedMax > 0 ? round((weightedScore / weightedMax) * 100) : 0;
    const overallBand = this.resolveBand(percent, resultBands);
    const isQuiz = activity.activityType === 'QUIZ';
    const passScoreRaw =
      toFiniteNumber(
        isQuiz
          ? config.passScore ?? config.quizMinScore ?? assessmentConfig.minimumPassScore
          : assessmentConfig.minimumPassScore ?? config.minimumPassScore,
      ) ?? 0;
    const passScore = Math.min(100, Math.max(0, passScoreRaw));
    const passed = !isQuiz || passScore <= 0 ? true : percent >= passScore;

    return {
      totalScore: round(weightedScore),
      maxScore: round(weightedMax),
      percent,
      passed,
      passScore,
      resultCategory: overallBand?.label ?? overallBand?.id ?? null,
      categories,
      isScored: anyScored,
    };
  }

  private scoreQuestion(
    question: AssessmentQuestionShape,
    scoring: Record<string, any>,
    value: unknown,
  ): { score: number; max: number } | null {
    if (value === undefined || value === null || value === '') return null;

    const optionScores = asRecord(scoring.optionScores);
    if (optionScores) {
      const keys = Object.keys(optionScores).filter((key) => Number.isFinite(Number(optionScores[key])));
      if (keys.length === 0) return null;
      const numericScores = keys.map((key) => Number(optionScores[key]));
      const max = Math.max(...numericScores, 0);
      if (Array.isArray(value)) {
        const score = value.reduce(
          (sum, item) => sum + (Number(optionScores[String(item)]) || 0),
          0,
        );
        return { score, max: numericScores.filter((s) => s > 0).reduce((a, b) => a + b, 0) || max };
      }
      return { score: Number(optionScores[String(value)]) || 0, max };
    }

    const rangeScores = Array.isArray(scoring.rangeScores) ? scoring.rangeScores : null;
    if (rangeScores && rangeScores.length > 0) {
      const numericValue = toFiniteNumber(value);
      if (numericValue === null) return null;
      const ranges = rangeScores
        .map((range: any) => ({
          min: Number(range?.min),
          max: Number(range?.max),
          score: Number(range?.score),
        }))
        .filter(
          (range: any) =>
            Number.isFinite(range.min) &&
            Number.isFinite(range.max) &&
            Number.isFinite(range.score),
        );
      if (ranges.length === 0) return null;
      const max = Math.max(...ranges.map((range: any) => range.score), 0);
      const matched = ranges.find(
        (range: any) => numericValue >= range.min && numericValue <= range.max,
      );
      return { score: matched?.score ?? 0, max };
    }

    const options = question.options ?? [];
    const hasOptionScores = options.some(
      (option) => typeof option.score === 'number' && Number.isFinite(option.score),
    );
    if (hasOptionScores) {
      if (Array.isArray(value)) {
        const selected = value.map(String);
        const achieved = options
          .filter((option) => selected.includes(option.value))
          .reduce((sum, option) => sum + (Number(option.score) || 0), 0);
        const maxFromOptions = options
          .filter((option) => (Number(option.score) || 0) > 0)
          .reduce((sum, option) => sum + (Number(option.score) || 0), 0);
        const declaredMax = toFiniteNumber(scoring.maxScore);
        return {
          score: achieved,
          max: declaredMax !== null && declaredMax > 0 ? declaredMax : maxFromOptions,
        };
      }
      const matched = options.find((option) => option.value === String(value));
      const scores = options.map((option) => Number(option.score) || 0);
      const declaredMax = toFiniteNumber(scoring.maxScore);
      return {
        score: Number(matched?.score) || 0,
        max: declaredMax !== null && declaredMax > 0 ? declaredMax : Math.max(...scores, 0),
      };
    }

    // Fallback: fixed-score style questions.
    const declaredScore = toFiniteNumber(scoring.score);
    const declaredMax = toFiniteNumber(scoring.maxScore) ?? declaredScore;
    if (declaredMax !== null && declaredMax > 0) {
      if (typeof value === 'boolean') {
        return { score: value ? declaredMax : 0, max: declaredMax };
      }
      const numeric = toFiniteNumber(value);
      if (numeric !== null && ['NUMBER', 'RATING'].includes(question.questionType)) {
        return { score: Math.min(Math.max(numeric, 0), declaredMax), max: declaredMax };
      }
      return { score: declaredMax, max: declaredMax };
    }

    return null;
  }

  private resolveBand(percent: number, bands: ResultBand[]): ResultBand | null {
    if (bands.length === 0) return null;
    const matched = bands.find(
      (band) => percent >= band.minPercent && percent <= band.maxPercent,
    );
    if (matched) return matched;
    // If the bands leave gaps, clamp to the nearest band boundary.
    return (
      [...bands]
        .sort((a, b) => b.minPercent - a.minPercent)
        .find((band) => percent >= band.minPercent) ?? null
    );
  }
}
