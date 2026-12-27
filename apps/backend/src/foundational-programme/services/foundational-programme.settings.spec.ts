import { ForbiddenException } from '@nestjs/common';
import { FoundationalEnrolmentService } from './foundational-enrolment.service';
import { FoundationalProgrammeService } from './foundational-programme.service';

function programmeFixture(id: string, settings: Record<string, unknown>) {
  return {
    id,
    slug: id,
    name: `Programme ${id}`,
    shortDescription: 'Short',
    description: 'Description',
    imageUrl: null,
    objectives: null,
    deliveryMode: 'HYBRID',
    availableFrom: null,
    availableUntil: null,
    options: [
      {
        id: `${id}-opt`,
        name: '30 days',
        durationDays: 30,
        price: 90,
        currency: 'GBP',
        availableFrom: null,
        availableUntil: null,
        sortOrder: 0,
        optionsConfig: null,
      },
    ],
    currentVersion: { settings },
  };
}

function enrolmentServiceWithEnrolmentSettings(settings: Record<string, unknown>) {
  const tx: any = {
    foundationalEnrolment: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({
        id: 'enr-1',
        ...data,
      })),
    },
    foundationalProgramme: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'prog-1',
        status: 'PUBLISHED',
        availableFrom: null,
        availableUntil: null,
        currentVersion: {
          id: 'ver-1',
          versionNumber: 1,
          status: 'PUBLISHED',
          settings,
        },
      }),
    },
    foundationalProgrammeOption: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'opt-1',
        durationDays: 30,
        availableFrom: null,
        availableUntil: null,
      }),
    },
  };
  const prisma: any = {
    $transaction: jest.fn(async (cb: any) => cb(tx)),
  };
  const service = new FoundationalEnrolmentService(
    prisma,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );
  return { service, tx };
}

describe('Foundational programme enrolment gate settings', () => {
  it('blocks self-serve enrolment when externalEnrolment is enabled', async () => {
    const { service } = enrolmentServiceWithEnrolmentSettings({
      externalEnrolment: true,
    });

    await expect(
      service.prepareEnrolmentForPayment({
        businessId: 'biz-1',
        programmeId: 'prog-1',
        optionId: 'opt-1',
        entrySource: 'direct',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks self-serve enrolment when invitationOnly is enabled', async () => {
    const { service } = enrolmentServiceWithEnrolmentSettings({
      invitationOnly: true,
    });

    await expect(
      service.prepareEnrolmentForPayment({
        businessId: 'biz-1',
        programmeId: 'prog-1',
        optionId: 'opt-1',
        entrySource: 'direct',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows staff/admin enrolment for external programmes', async () => {
    const { service, tx } = enrolmentServiceWithEnrolmentSettings({
      externalEnrolment: true,
    });

    const result = await service.prepareEnrolmentForPayment({
      businessId: 'biz-1',
      userId: 'admin-1',
      programmeId: 'prog-1',
      optionId: 'opt-1',
      entrySource: 'admin_grant',
    });

    expect(result.id).toBe('enr-1');
    expect(tx.foundationalEnrolment.create).toHaveBeenCalled();
  });
});

describe('Foundational public catalogue restriction settings', () => {
  it('hides invitation/external-only programmes and exposes requiresPayment', async () => {
    const prisma: any = {
      foundationalProgramme: {
        findMany: jest.fn().mockResolvedValue([
          programmeFixture('open', { requiresPayment: false }),
          programmeFixture('external', { externalEnrolment: true }),
          programmeFixture('invite', { invitationOnly: true }),
        ]),
      },
    };
    const service = new FoundationalProgrammeService(prisma, {} as any);

    const res = await service.getPublicCatalog();

    expect(res.data).toHaveLength(1);
    expect((res.data as any[])[0].id).toBe('open');
    expect((res.data as any[])[0].requiresPayment).toBe(false);
    expect((res.data as any[])[0]).not.toHaveProperty('currentVersion');
  });
});
