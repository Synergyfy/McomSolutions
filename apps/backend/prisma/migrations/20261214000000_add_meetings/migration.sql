-- Cross-platform meeting scheduling (business <-> account manager / consultant,
-- account manager <-> consultant). Meetings are link-only scheduling records;
-- busy holds enforce optional reserved slots across both participants.

-- CreateEnum
CREATE TYPE "MeetingType" AS ENUM ('BUSINESS_ACCOUNT_MANAGER', 'BUSINESS_CONSULTANT', 'ACCOUNT_MANAGER_CONSULTANT');

-- CreateEnum
CREATE TYPE "MeetingStatus" AS ENUM ('PENDING', 'ACCEPTED', 'RESCHEDULE_PENDING', 'COMPLETED', 'CANCELLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MeetingParticipantRole" AS ENUM ('BUSINESS_OWNER', 'ACCOUNT_MANAGER', 'CONSULTANT');

-- CreateEnum
CREATE TYPE "MeetingRescheduleStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "MeetingBusyHoldStatus" AS ENUM ('ACTIVE', 'RELEASED');

-- CreateEnum
CREATE TYPE "MeetingBusyHoldSource" AS ENUM ('MEETING', 'RESCHEDULE_PROPOSAL');

-- CreateEnum
CREATE TYPE "MeetingEventType" AS ENUM ('CREATED', 'UPDATED', 'ACCEPTED', 'REJECTED', 'RESCHEDULE_PROPOSED', 'RESCHEDULE_ACCEPTED', 'RESCHEDULE_REJECTED', 'RESCHEDULE_SUPERSEDED', 'CANCELLED', 'COMPLETED');

-- CreateTable
CREATE TABLE "Meeting" (
    "id" TEXT NOT NULL,
    "type" "MeetingType" NOT NULL,
    "businessId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "meetingUrl" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/London',
    "reserveSlot" BOOLEAN NOT NULL DEFAULT false,
    "status" "MeetingStatus" NOT NULL DEFAULT 'PENDING',
    "createdByUserId" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledByUserId" TEXT,
    "cancellationReason" TEXT,
    "completedAt" TIMESTAMP(3),
    "completedByUserId" TEXT,
    "externalRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Meeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingParticipant" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "MeetingParticipantRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeetingParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingRescheduleProposal" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "proposedByUserId" TEXT NOT NULL,
    "proposedStartAt" TIMESTAMP(3) NOT NULL,
    "proposedEndAt" TIMESTAMP(3) NOT NULL,
    "proposedMeetingUrl" TEXT,
    "reason" TEXT,
    "reserveSlot" BOOLEAN NOT NULL DEFAULT false,
    "previousStatus" "MeetingStatus" NOT NULL,
    "status" "MeetingRescheduleStatus" NOT NULL DEFAULT 'PENDING',
    "respondedByUserId" TEXT,
    "responseReason" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetingRescheduleProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingBusyHold" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "status" "MeetingBusyHoldStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "MeetingBusyHoldSource" NOT NULL DEFAULT 'MEETING',
    "rescheduleProposalId" TEXT,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeetingBusyHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingEvent" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "type" "MeetingEventType" NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeetingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Meeting_externalRef_key" ON "Meeting"("externalRef");

-- CreateIndex
CREATE INDEX "Meeting_businessId_startAt_idx" ON "Meeting"("businessId", "startAt");

-- CreateIndex
CREATE INDEX "Meeting_status_startAt_idx" ON "Meeting"("status", "startAt");

-- CreateIndex
CREATE INDEX "Meeting_createdByUserId_idx" ON "Meeting"("createdByUserId");

-- CreateIndex
CREATE INDEX "MeetingParticipant_userId_meetingId_idx" ON "MeetingParticipant"("userId", "meetingId");

-- CreateIndex
CREATE UNIQUE INDEX "MeetingParticipant_meetingId_userId_key" ON "MeetingParticipant"("meetingId", "userId");

-- CreateIndex
CREATE INDEX "MeetingRescheduleProposal_meetingId_status_idx" ON "MeetingRescheduleProposal"("meetingId", "status");

-- At most one pending counterproposal per meeting (enforced at DB level).
CREATE UNIQUE INDEX "meeting_reschedule_one_pending_per_meeting"
    ON "MeetingRescheduleProposal"("meetingId")
    WHERE "status" = 'PENDING';

-- CreateIndex
CREATE INDEX "MeetingBusyHold_userId_status_startAt_endAt_idx" ON "MeetingBusyHold"("userId", "status", "startAt", "endAt");

-- CreateIndex
CREATE INDEX "MeetingBusyHold_meetingId_status_idx" ON "MeetingBusyHold"("meetingId", "status");

-- CreateIndex
CREATE INDEX "MeetingEvent_meetingId_createdAt_idx" ON "MeetingEvent"("meetingId", "createdAt");

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "BusinessProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingParticipant" ADD CONSTRAINT "MeetingParticipant_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingParticipant" ADD CONSTRAINT "MeetingParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingRescheduleProposal" ADD CONSTRAINT "MeetingRescheduleProposal_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingBusyHold" ADD CONSTRAINT "MeetingBusyHold_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingEvent" ADD CONSTRAINT "MeetingEvent_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
