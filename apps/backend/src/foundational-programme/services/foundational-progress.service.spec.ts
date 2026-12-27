import { FoundationalActivityStatus } from '@prisma/client';
import { calculateProgress, ProgressActivityRow } from './foundational-progress.service';

function row(
  id: string,
  status: FoundationalActivityStatus,
  options: {
    mandatory?: boolean;
    sectionKey?: string;
    sectionOrder?: number;
    activityOrder?: number;
    isActive?: boolean;
    sectionMandatory?: boolean;
  } = {},
): ProgressActivityRow {
  const sectionKey = options.sectionKey ?? 'section_1';
  return {
    id,
    activityId: `activity-${id}`,
    status,
    activity: {
      activityKey: `activity_${id}`,
      title: `Activity ${id}`,
      isMandatory: options.mandatory ?? true,
      isActive: options.isActive ?? true,
      sortOrder: options.activityOrder ?? 0,
      sectionId: `section-${sectionKey}`,
      activityType: 'QUESTIONNAIRE',
      section: {
        sectionKey,
        title: sectionKey,
        sortOrder: options.sectionOrder ?? 0,
        isMandatory: options.sectionMandatory ?? true,
        isActive: true,
      },
    },
  };
}

describe('calculateProgress (pure)', () => {
  it('counts only COMPLETED and EXEMPTED toward mandatory progress', () => {
    const summary = calculateProgress([
      row('a', FoundationalActivityStatus.COMPLETED),
      row('b', FoundationalActivityStatus.EXEMPTED),
      row('c', FoundationalActivityStatus.AWAITING_VERIFICATION),
      row('d', FoundationalActivityStatus.LOCKED),
    ]);
    expect(summary.mandatoryTotal).toBe(4);
    expect(summary.mandatoryCompleted).toBe(2);
    expect(summary.progressPercent).toBe(50);
    expect(summary.activitiesCompleted).toBe(1);
  });

  it('excludes optional activities from the denominator but reports them separately', () => {
    const summary = calculateProgress([
      row('a', FoundationalActivityStatus.COMPLETED, { mandatory: true }),
      row('b', FoundationalActivityStatus.AVAILABLE, { mandatory: true }),
      row('c', FoundationalActivityStatus.COMPLETED, { mandatory: false }),
      row('d', FoundationalActivityStatus.AVAILABLE, { mandatory: false }),
    ]);
    expect(summary.mandatoryTotal).toBe(2);
    expect(summary.mandatoryCompleted).toBe(1);
    expect(summary.progressPercent).toBe(50);
    expect(summary.optionalTotal).toBe(2);
    expect(summary.optionalCompleted).toBe(1);
    expect(summary.activitiesCompleted).toBe(2);
  });

  it('ignores inactive definitions', () => {
    const summary = calculateProgress([
      row('a', FoundationalActivityStatus.COMPLETED),
      row('b', FoundationalActivityStatus.LOCKED, { isActive: false }),
    ]);
    expect(summary.mandatoryTotal).toBe(1);
    expect(summary.progressPercent).toBe(100);
  });

  it('computes section status and progress', () => {
    const summary = calculateProgress([
      row('a', FoundationalActivityStatus.COMPLETED, { sectionKey: 's1', sectionOrder: 0 }),
      row('b', FoundationalActivityStatus.AVAILABLE, { sectionKey: 's1', sectionOrder: 0, activityOrder: 1 }),
      row('c', FoundationalActivityStatus.LOCKED, { sectionKey: 's2', sectionOrder: 1 }),
    ]);
    const s1 = summary.sections.find((section) => section.sectionKey === 's1')!;
    const s2 = summary.sections.find((section) => section.sectionKey === 's2')!;
    expect(s1.status).toBe('IN_PROGRESS');
    expect(s1.progressPercent).toBe(50);
    expect(s2.status).toBe('LOCKED');
  });

  it('marks a section COMPLETED when all mandatory activities are satisfied', () => {
    const summary = calculateProgress([
      row('a', FoundationalActivityStatus.COMPLETED, { sectionKey: 's1' }),
      row('b', FoundationalActivityStatus.EXEMPTED, { sectionKey: 's1', activityOrder: 1 }),
    ]);
    expect(summary.sections[0].status).toBe('COMPLETED');
    expect(summary.progressPercent).toBe(100);
  });

  it('picks the next actionable mandatory activity in section/activity order', () => {
    const summary = calculateProgress([
      row('done', FoundationalActivityStatus.COMPLETED, { sectionOrder: 0, activityOrder: 0 }),
      row('next', FoundationalActivityStatus.AVAILABLE, { sectionOrder: 0, activityOrder: 1 }),
      row('later', FoundationalActivityStatus.AVAILABLE, { sectionOrder: 1, activityOrder: 0 }),
    ]);
    expect(summary.nextActivity?.enrolmentActivityId).toBe('next');
  });

  it('returns 0% when there are no mandatory activities', () => {
    const summary = calculateProgress([
      row('a', FoundationalActivityStatus.AVAILABLE, { mandatory: false }),
    ]);
    expect(summary.mandatoryTotal).toBe(0);
    expect(summary.progressPercent).toBe(0);
  });
});
