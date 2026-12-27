import { FoundationalAssessmentService } from './foundational-assessment.service';

describe('FoundationalAssessmentService', () => {
  const service = new FoundationalAssessmentService();

  it('scores option-based quiz questions and applies a pass score', () => {
    const activity = {
      activityType: 'QUIZ',
      config: { passScore: 60 },
      questions: [
        {
          questionKey: 'q1',
          questionType: 'SINGLE_CHOICE',
          options: [
            { value: 'a', score: 1 },
            { value: 'b', score: 0 },
          ],
        },
        {
          questionKey: 'q2',
          questionType: 'MULTI_CHOICE',
          scoring: { maxScore: 2 },
          options: [
            { value: 'x', score: 1 },
            { value: 'y', score: 1 },
            { value: 'z', score: 0 },
          ],
        },
      ],
    };

    const pass = service.scoreActivity(activity, { q1: 'a', q2: ['x', 'y'] });
    expect(pass.totalScore).toBe(3);
    expect(pass.maxScore).toBe(3);
    expect(pass.percent).toBe(100);
    expect(pass.passed).toBe(true);

    const fail = service.scoreActivity(activity, { q1: 'b', q2: ['x'] });
    expect(fail.totalScore).toBe(1);
    expect(fail.percent).toBe(33.33);
    expect(fail.passed).toBe(false);
    expect(fail.passScore).toBe(60);
  });

  it('supports scoring categories, weights and result bands', () => {
    const activity = {
      activityType: 'ASSESSMENT',
      assessmentConfig: {
        categories: [
          { key: 'online_presence', label: 'Online presence', weight: 2 },
          { key: 'promotion_needs', label: 'Promotion needs', weight: 1 },
        ],
        resultBands: [
          { id: 'developing', label: 'Developing', minPercent: 0, maxPercent: 49 },
          { id: 'ready', label: 'Ready', minPercent: 50, maxPercent: 100 },
        ],
      },
      questions: [
        {
          questionKey: 'q_presence',
          questionType: 'RATING',
          scoring: { category: 'online_presence', optionScores: { '1': 0, '5': 5 } },
        },
        {
          questionKey: 'q_needs',
          questionType: 'YES_NO',
          scoring: { category: 'promotion_needs', optionScores: { true: 1, false: 0 } },
        },
      ],
    };
    const result = service.scoreActivity(activity, { q_presence: 5, q_needs: true });
    expect(result.categories.online_presence.score).toBe(5);
    expect(result.categories.promotion_needs.score).toBe(1);
    // Weighted total: (5*2 + 1*1) / (5*2 + 1*1) = 100%
    expect(result.percent).toBe(100);
    expect(result.resultCategory).toBe('Ready');
    expect(result.categories.online_presence.band).toBe('Ready');
  });

  it('supports range scoring for numeric answers', () => {
    const activity = {
      activityType: 'ASSESSMENT',
      questions: [
        {
          questionKey: 'q_revenue',
          questionType: 'NUMBER',
          scoring: {
            category: 'revenue',
            rangeScores: [
              { min: 0, max: 1000, score: 1 },
              { min: 1001, max: 10000, score: 3 },
            ],
          },
        },
      ],
    };
    const result = service.scoreActivity(activity, { q_revenue: 5000 });
    expect(result.categories.revenue.score).toBe(3);
    expect(result.categories.revenue.max).toBe(3);
    expect(result.percent).toBe(100);
  });

  it('returns an unscored result when no scoring is configured', () => {
    const result = service.scoreActivity(
      {
        activityType: 'INFORMATION_FORM',
        questions: [{ questionKey: 'q_name', questionType: 'SHORT_TEXT' }],
      },
      { q_name: 'Toby Baba Bakery' },
    );
    expect(result.isScored).toBe(false);
    expect(result.totalScore).toBe(0);
    expect(result.maxScore).toBe(0);
    expect(result.percent).toBe(0);
  });
});
