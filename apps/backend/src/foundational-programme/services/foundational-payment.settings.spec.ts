import { BadRequestException } from '@nestjs/common';
import { FoundationalPaymentService } from './foundational-payment.service';

function createService(settings: Record<string, unknown>, enrolment: Record<string, unknown>) {
  const prisma: any = {
    businessProfile: {
      findFirst: jest.fn().mockResolvedValue({ id: 'biz-1' }),
    },
    foundationalProgrammeVersion: {
      findUnique: jest.fn().mockResolvedValue({ settings }),
    },
  };
  const enrolments: any = {
    prepareEnrolmentForPayment: jest.fn().mockResolvedValue(enrolment),
    activateEnrolment: jest.fn().mockResolvedValue({
      ...enrolment,
      status: 'ACTIVE',
      paymentStatus: 'WAIVED',
    }),
  };
  const service = new FoundationalPaymentService(
    { get: jest.fn() } as any,
    prisma,
    enrolments,
    {} as any,
  );
  return { service, prisma, enrolments };
}

const pendingEnrolment = {
  id: 'enr-1',
  businessId: 'biz-1',
  programmeVersionId: 'ver-1',
  programmeName: 'Foundational Access Programme',
  optionName: '60 days',
  durationDays: 60,
  price: 180,
  currency: 'GBP',
  status: 'PENDING_PAYMENT',
  paymentStatus: 'PENDING',
  startsAt: null,
  endsAt: null,
};

describe('FoundationalProgrammeVersion requiresPayment setting', () => {
  it('auto-activates a free/waived enrolment when requiresPayment is false', async () => {
    const { service, enrolments } = createService({ requiresPayment: false }, pendingEnrolment);

    const res = await service.enrolWithoutPayment('user-1', {
      programmeId: 'prog-1',
      optionId: 'opt-1',
    });

    expect(res.data.paymentStatus).toBe('WAIVED');
    expect(enrolments.activateEnrolment).toHaveBeenCalledWith(
      'enr-1',
      expect.objectContaining({
        paymentStatus: 'WAIVED',
        amountPaid: 0,
      }),
    );
  });

  it('rejects unpaid enrolment when requiresPayment is true and the option has a price', async () => {
    const { service, enrolments } = createService({ requiresPayment: true }, pendingEnrolment);

    await expect(
      service.enrolWithoutPayment('user-1', {
        programmeId: 'prog-1',
        optionId: 'opt-1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(enrolments.activateEnrolment).not.toHaveBeenCalled();
  });

  it('rejects PayPal redirect URLs outside the configured FRONTEND_URL origin', () => {
    const service = new FoundationalPaymentService(
      { get: jest.fn((key: string) => (key === 'FRONTEND_URL' ? 'https://app.example.com' : undefined)) } as any,
      {} as any,
      {} as any,
      {} as any,
    ) as any;
    expect(
      service.resolvePayPalRedirectUrl(
        'https://app.example.com/checkout/paypal-return',
        '/checkout/paypal-return?type=foundational',
        'https://app.example.com',
      ),
    ).toBe('https://app.example.com/checkout/paypal-return');
    expect(() =>
      service.resolvePayPalRedirectUrl(
        'https://evil.example.net/steal',
        '/checkout/paypal-return?type=foundational',
        'https://app.example.com',
      ),
    ).toThrow(BadRequestException);
    expect(() =>
      service.resolvePayPalRedirectUrl(
        'javascript:alert(1)',
        '/checkout/paypal-return?type=foundational',
        'https://app.example.com',
      ),
    ).toThrow(BadRequestException);
  });

  it('allows a £0 option even when requiresPayment is true', async () => {
    const { service, enrolments } = createService(
      { requiresPayment: true },
      { ...pendingEnrolment, price: 0 },
    );

    const res = await service.enrolWithoutPayment('user-1', {
      programmeId: 'prog-1',
      optionId: 'opt-1',
    });

    expect(res.data.paymentStatus).toBe('WAIVED');
    expect(enrolments.activateEnrolment).toHaveBeenCalledWith(
      'enr-1',
      expect.objectContaining({ paymentStatus: 'WAIVED', amountPaid: 0 }),
    );
  });
});
