import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { FoundationalVerificationService } from './foundational-verification.service';

describe('Foundational staff permission enforcement', () => {
  it('rejects staff evidence upload without an assignment', async () => {
    const tx: any = {
      foundationalEnrolment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'enr-1',
          status: 'ACTIVE',
          programmeName: 'Programme',
        }),
      },
      foundationalStaffAssignment: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };
    const prisma: any = { $transaction: jest.fn((cb: any) => cb(tx)) };
    const service = new FoundationalVerificationService(prisma, {} as any, {
      notifyEnrolmentOwner: jest.fn(),
      notifyStaffForEnrolment: jest.fn(),
    } as any);

    await expect(
      service.staffSubmitEvidence(
        'enr-1',
        'act-1',
        { userId: 'staff-1', role: Role.AGENT },
        { textResponse: 'Uploaded by staff' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects staff evidence upload without canUploadEvidence', async () => {
    const tx: any = {
      foundationalEnrolment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'enr-1',
          status: 'ACTIVE',
          programmeName: 'Programme',
        }),
      },
      foundationalStaffAssignment: {
        findUnique: jest.fn().mockResolvedValue({
          canView: true,
          canUploadEvidence: false,
        }),
      },
    };
    const prisma: any = { $transaction: jest.fn((cb: any) => cb(tx)) };
    const service = new FoundationalVerificationService(prisma, {} as any, {
      notifyEnrolmentOwner: jest.fn(),
      notifyStaffForEnrolment: jest.fn(),
    } as any);

    await expect(
      service.staffSubmitEvidence(
        'enr-1',
        'act-1',
        { userId: 'staff-1', role: Role.AGENT },
        { textResponse: 'Uploaded by staff' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows staff evidence upload when canUploadEvidence is true', async () => {
    const tx: any = {
      foundationalEnrolment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'enr-1',
          status: 'ACTIVE',
          programmeName: 'Programme',
        }),
      },
      foundationalStaffAssignment: {
        findUnique: jest.fn().mockResolvedValue({
          canView: true,
          canUploadEvidence: true,
        }),
      },
      foundationalEnrolmentActivity: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ea-1',
          enrolmentId: 'enr-1',
          activityId: 'act-1',
          status: 'IN_PROGRESS',
          attemptCount: 0,
          startedAt: new Date(),
          activity: { id: 'act-1', title: 'Task', activityType: 'PRACTICAL_TASK' },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      foundationalActivitySubmission: {
        create: jest.fn().mockResolvedValue({ id: 'sub-1' }),
      },
      foundationalActivityStatusEvent: {
        create: jest.fn().mockResolvedValue({}),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma: any = { $transaction: jest.fn((cb: any) => cb(tx)) };
    const service = new FoundationalVerificationService(prisma, {} as any, {
      notifyEnrolmentOwner: jest.fn(),
      notifyStaffForEnrolment: jest.fn(),
    } as any);

    const res = await service.staffSubmitEvidence(
      'enr-1',
      'act-1',
      { userId: 'staff-1', role: Role.AGENT },
      { textResponse: 'Uploaded by staff' },
    );

    expect(res.data.status).toBe('AWAITING_VERIFICATION');
    expect(tx.foundationalActivitySubmission.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ submittedByUserId: 'staff-1' }),
      }),
    );
  });

  it('rejects staff notes when canAddNotes is false', async () => {
    const tx: any = {
      foundationalEnrolment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'enr-1',
          status: 'ACTIVE',
          userId: 'owner-1',
          business: { userId: 'owner-1' },
          programmeVersion: { settings: {} },
        }),
      },
      foundationalEnrolmentActivity: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ea-1',
          enrolmentId: 'enr-1',
          activityId: 'act-1',
          status: 'IN_PROGRESS',
          submissions: [],
          activity: { title: 'Task', activityType: 'PRACTICAL_TASK', affectsProgression: false },
        }),
      },
      foundationalStaffAssignment: {
        findUnique: jest.fn().mockResolvedValue({
          canView: true,
          canVerify: true,
          canAddNotes: false,
        }),
      },
    };
    const prisma: any = { $transaction: jest.fn((cb: any) => cb(tx)) };
    const service = new FoundationalVerificationService(prisma, {} as any, {
      notifyEnrolmentOwner: jest.fn(),
      notifyStaffForEnrolment: jest.fn(),
    } as any);

    await expect(
      service.manualVerifyActivity(
        'enr-1',
        'act-1',
        { userId: 'staff-1', role: Role.AGENT },
        { notes: 'Internal note' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
