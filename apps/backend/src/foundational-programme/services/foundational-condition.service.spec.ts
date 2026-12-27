import { FoundationalConditionService } from './foundational-condition.service';

describe('FoundationalConditionService', () => {
  const service = new FoundationalConditionService();
  const facts = {
    'answer.website_has_site': true,
    'answer.needs_support': ['marketing', 'visibility'],
    'answer.score': 7,
    'answer.name': 'Toby Baba Bakery',
    'assessment.online_presence': 5,
    'profile.sectorId': 'bakery',
  };

  it('evaluates primitive operators', () => {
    expect(service.evaluate({ fact: 'answer.website_has_site', op: 'eq', value: true }, facts)).toBe(true);
    expect(service.evaluate({ fact: 'answer.website_has_site', op: 'neq', value: false }, facts)).toBe(true);
    expect(service.evaluate({ fact: 'answer.score', op: 'gt', value: 5 }, facts)).toBe(true);
    expect(service.evaluate({ fact: 'answer.score', op: 'gte', value: 7 }, facts)).toBe(true);
    expect(service.evaluate({ fact: 'answer.score', op: 'lt', value: 7 }, facts)).toBe(false);
    expect(service.evaluate({ fact: 'answer.score', op: 'lte', value: 7 }, facts)).toBe(true);
    expect(service.evaluate({ fact: 'answer.name', op: 'exists' }, facts)).toBe(true);
    expect(service.evaluate({ fact: 'answer.missing', op: 'not_exists' }, facts)).toBe(true);
    expect(service.evaluate({ fact: 'profile.sectorId', op: 'in', value: ['bakery', 'retail'] }, facts)).toBe(true);
  });

  it('evaluates collection and string operators', () => {
    expect(
      service.evaluate({ fact: 'answer.needs_support', op: 'includes', value: 'marketing' }, facts),
    ).toBe(true);
    expect(
      service.evaluate(
        { fact: 'answer.needs_support', op: 'includes_any', value: ['visibility', 'finance'] },
        facts,
      ),
    ).toBe(true);
    expect(
      service.evaluate(
        { fact: 'answer.needs_support', op: 'includes_all', value: ['marketing', 'visibility'] },
        facts,
      ),
    ).toBe(true);
    expect(
      service.evaluate(
        { fact: 'answer.needs_support', op: 'includes_all', value: ['marketing', 'finance'] },
        facts,
      ),
    ).toBe(false);
    expect(service.evaluate({ fact: 'answer.name', op: 'includes', value: 'Bakery' }, facts)).toBe(true);
  });

  it('evaluates nested all / any / not groups', () => {
    const logic = {
      all: [
        { fact: 'answer.website_has_site', op: 'eq', value: true },
        {
          any: [
            { fact: 'answer.needs_support', op: 'includes_any', value: ['marketing', 'visibility'] },
            { fact: 'assessment.online_presence', op: 'gte', value: 9 },
          ],
        },
        {
          not: { fact: 'assessment.online_presence', op: 'lt', value: 3 },
        },
      ],
    };
    expect(service.evaluate(logic, facts)).toBe(true);
    expect(
      service.evaluate(
        { all: [{ fact: 'answer.website_has_site', op: 'eq', value: false }] },
        facts,
      ),
    ).toBe(false);
  });

  it('fails closed on unknown operators, missing groups and malformed nodes', () => {
    expect(service.evaluate({ fact: 'answer.score', op: 'unknown', value: 1 }, facts)).toBe(false);
    expect(service.evaluate({ all: [] }, facts)).toBe(false);
    expect(service.evaluate(null, facts)).toBe(false);
    expect(service.evaluate({}, facts)).toBe(false);
  });

  it('validates DSL shape for publish checks', () => {
    expect(service.validate({ fact: 'answer.x', op: 'eq', value: 1 })).toEqual([]);
    expect(
      service.validate({
        all: [
          { fact: 'answer.x', op: 'in', value: ['a'] },
          { any: [{ fact: 'answer.y', op: 'exists' }] },
        ],
      }),
    ).toEqual([]);
    const errors = service.validate({
      all: [
        { fact: 'answer.x', op: 'bad', value: 1 },
        { op: 'eq', value: 2 },
        { fact: 'answer.y', op: 'in', value: 'not-array' },
      ],
    });
    expect(errors.join(' ')).toContain('unsupported operator');
    expect(errors.join(' ')).toContain('fact path is required');
    expect(errors.join(' ')).toContain('requires an array value');
    expect(service.validate({ all: [] }).join(' ')).toContain('at least one condition');
  });
});
