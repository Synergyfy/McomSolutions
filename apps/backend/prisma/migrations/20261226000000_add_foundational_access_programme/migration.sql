-- CreateEnum
CREATE TYPE "OnboardingRoute" AS ENUM ('FREE_TRIAL', 'FOUNDATIONAL_ACCESS', 'PRODUCT_ACCESS_PASS', 'MEMBERSHIP');

-- CreateEnum
CREATE TYPE "FoundationalProgrammeStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FoundationalVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FoundationalDeliveryMode" AS ENUM ('CHS', 'EXTERNAL', 'HYBRID');

-- CreateEnum
CREATE TYPE "FoundationalActivityType" AS ENUM ('INFORMATION_FORM', 'QUESTIONNAIRE', 'ASSESSMENT', 'QUIZ', 'PRACTICAL_TASK', 'TRAINING', 'WEBINAR', 'EXTERNAL_ACTIVITY', 'CAMPAIGN_ACTIVITY', 'EVENT_ACTIVITY', 'DOCUMENT_SUBMISSION', 'LINK_ACTIVITY', 'REVIEW_ACTIVITY', 'FINAL_ASSESSMENT');

-- CreateEnum
CREATE TYPE "FoundationalDeliveryLocation" AS ENUM ('CHS', 'EXTERNAL', 'HYBRID');

-- CreateEnum
CREATE TYPE "FoundationalCompletionMethod" AS ENUM ('AUTO', 'MANUAL', 'EVIDENCE', 'EXTERNAL_INTEGRATION');

-- CreateEnum
CREATE TYPE "FoundationalVerificationMethod" AS ENUM ('AUTO', 'ADMIN', 'ACCOUNT_MANAGER', 'AGENT', 'EVIDENCE', 'EXTERNAL_INTEGRATION');

-- CreateEnum
CREATE TYPE "FoundationalQuestionType" AS ENUM ('SHORT_TEXT', 'LONG_TEXT', 'SINGLE_CHOICE', 'MULTI_CHOICE', 'YES_NO', 'DROPDOWN', 'DATE', 'NUMBER', 'FILE_UPLOAD', 'URL', 'RATING', 'CONDITIONAL_CHOICE');

-- CreateEnum
CREATE TYPE "FoundationalSectionUnlockMode" AS ENUM ('ALWAYS', 'AFTER_SECTION', 'AFTER_ACTIVITY');

-- CreateEnum
CREATE TYPE "FoundationalEnrolmentStatus" AS ENUM ('PENDING_PAYMENT', 'ENROLLED', 'ACTIVE', 'PAUSED', 'AWAITING_FINAL_REVIEW', 'COMPLETED', 'EXPIRED', 'WITHDRAWN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FoundationalPaymentStatus" AS ENUM ('PENDING', 'PAID', 'WAIVED', 'REFUNDED', 'FAILED');

-- CreateEnum
CREATE TYPE "FoundationalActivityStatus" AS ENUM ('LOCKED', 'AVAILABLE', 'IN_PROGRESS', 'SUBMITTED', 'AWAITING_VERIFICATION', 'CHANGES_REQUESTED', 'COMPLETED', 'REJECTED', 'OVERDUE', 'EXEMPTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FoundationalSubmissionStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED');

-- CreateEnum
CREATE TYPE "FoundationalVerificationDecision" AS ENUM ('APPROVED', 'REJECTED', 'CHANGES_REQUESTED');

-- CreateEnum
CREATE TYPE "FoundationalProgressionOutcomeType" AS ENUM ('ACCESS_PASS', 'MEMBERSHIP', 'TRAINING_SUPPORT', 'REFER_REVIEW', 'FURTHER_DEVELOPMENT');

-- CreateEnum
CREATE TYPE "FoundationalProgressionStatus" AS ENUM ('GENERATED', 'PENDING_REVIEW', 'APPROVED', 'DISMISSED', 'CONVERTED');

-- CreateEnum
CREATE TYPE "FoundationalReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'REFERRED');

-- CreateEnum
CREATE TYPE "TaskAssignmentTargetKind" AS ENUM ('TRIAL', 'MEMBERSHIP_PLAN', 'ACCESS_PLAN');

-- AlterTable
ALTER TABLE "BusinessProfile" ADD COLUMN     "onboarding_state" TEXT,
ADD COLUMN     "pending_route_selection" JSONB,
ADD COLUMN     "profile_setup_completed_at" TIMESTAMP(3),
ADD COLUMN     "selected_route" "OnboardingRoute",
ADD COLUMN     "selected_route_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "foundational_programmes" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "short_description" TEXT,
    "description" TEXT NOT NULL,
    "image_url" TEXT,
    "objectives" JSONB,
    "status" "FoundationalProgrammeStatus" NOT NULL DEFAULT 'DRAFT',
    "delivery_mode" "FoundationalDeliveryMode" NOT NULL DEFAULT 'HYBRID',
    "available_from" TIMESTAMP(3),
    "available_until" TIMESTAMP(3),
    "owner_admin_id" TEXT,
    "current_version_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_programmes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_programme_versions" (
    "id" TEXT NOT NULL,
    "programme_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "FoundationalVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "settings" JSONB,
    "published_at" TIMESTAMP(3),
    "published_by" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_programme_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_programme_options" (
    "id" TEXT NOT NULL,
    "programme_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "available_from" TIMESTAMP(3),
    "available_until" TIMESTAMP(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "options_config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_programme_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_sections" (
    "id" TEXT NOT NULL,
    "version_id" TEXT NOT NULL,
    "section_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_mandatory" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "unlock_mode" "FoundationalSectionUnlockMode" NOT NULL DEFAULT 'ALWAYS',
    "depends_on_section_id" TEXT,
    "depends_on_activity_id" TEXT,
    "availability_rule" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_activities" (
    "id" TEXT NOT NULL,
    "version_id" TEXT NOT NULL,
    "section_id" TEXT NOT NULL,
    "activity_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "instructions" TEXT,
    "activity_type" "FoundationalActivityType" NOT NULL,
    "delivery_location" "FoundationalDeliveryLocation" NOT NULL DEFAULT 'CHS',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_mandatory" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "due_offset_days" INTEGER,
    "estimated_minutes" INTEGER,
    "allow_late_submission" BOOLEAN NOT NULL DEFAULT true,
    "points" INTEGER NOT NULL DEFAULT 0,
    "affects_progression" BOOLEAN NOT NULL DEFAULT false,
    "completion_method" "FoundationalCompletionMethod" NOT NULL DEFAULT 'MANUAL',
    "verification_method" "FoundationalVerificationMethod" NOT NULL DEFAULT 'ADMIN',
    "requires_review" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB,
    "availability_rule" JSONB,
    "assessment_config" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foundational_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_activity_options" (
    "id" TEXT NOT NULL,
    "activity_id" TEXT NOT NULL,
    "option_id" TEXT NOT NULL,

    CONSTRAINT "foundational_activity_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_activity_questions" (
    "id" TEXT NOT NULL,
    "activity_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "question_key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "help_text" TEXT,
    "placeholder" TEXT,
    "question_type" "FoundationalQuestionType" NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "validation" JSONB,
    "scoring" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_activity_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_question_options" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "score" DOUBLE PRECISION,
    "metadata" JSONB,

    CONSTRAINT "foundational_question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_question_conditions" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "source_question_id" TEXT,
    "logic" JSONB NOT NULL,
    "effect" TEXT NOT NULL DEFAULT 'SHOW',

    CONSTRAINT "foundational_question_conditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_progression_rules" (
    "id" TEXT NOT NULL,
    "version_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "conditions" JSONB NOT NULL,
    "outcome_type" "FoundationalProgressionOutcomeType" NOT NULL,
    "target_access_plan_id" TEXT,
    "target_membership_plan_id" TEXT,
    "target_membership_plan_tier" "PlanTier",
    "target_membership_duration_days" INTEGER,
    "recommendation_message" TEXT,
    "requires_approval" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_progression_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_enrolments" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "user_id" TEXT,
    "programme_id" TEXT NOT NULL,
    "programme_version_id" TEXT NOT NULL,
    "option_id" TEXT NOT NULL,
    "programme_name" TEXT NOT NULL,
    "programme_version_number" INTEGER NOT NULL,
    "option_name" TEXT NOT NULL,
    "duration_days" INTEGER NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "payment_status" "FoundationalPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "status" "FoundationalEnrolmentStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "provider" TEXT,
    "provider_payment_id" TEXT,
    "idempotency_key" TEXT,
    "entry_source" TEXT,
    "enrolled_at" TIMESTAMP(3),
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "early_completion" BOOLEAN NOT NULL DEFAULT false,
    "early_completion_at" TIMESTAMP(3),
    "paused_at" TIMESTAMP(3),
    "paused_seconds" INTEGER NOT NULL DEFAULT 0,
    "extended_by_days" INTEGER NOT NULL DEFAULT 0,
    "withdrawn_at" TIMESTAMP(3),
    "final_review_required" BOOLEAN NOT NULL DEFAULT true,
    "final_review_status" "FoundationalReviewStatus",
    "progress_percent" INTEGER NOT NULL DEFAULT 0,
    "mandatory_total" INTEGER NOT NULL DEFAULT 0,
    "mandatory_completed" INTEGER NOT NULL DEFAULT 0,
    "activities_completed" INTEGER NOT NULL DEFAULT 0,
    "last_progress_at" TIMESTAMP(3),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_enrolments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_enrolment_activities" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "activity_id" TEXT NOT NULL,
    "status" "FoundationalActivityStatus" NOT NULL DEFAULT 'LOCKED',
    "due_at" TIMESTAMP(3),
    "started_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "verified_at" TIMESTAMP(3),
    "verified_by_user_id" TEXT,
    "exempted_by_user_id" TEXT,
    "exempt_reason" TEXT,
    "cancelled_reason" TEXT,
    "draft_answers" JSONB,
    "draft_saved_at" TIMESTAMP(3),
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "last_submission_id" TEXT,
    "score" DOUBLE PRECISION,
    "max_score" DOUBLE PRECISION,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foundational_enrolment_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_activity_status_events" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "enrolment_activity_id" TEXT,
    "from_status" TEXT NOT NULL,
    "to_status" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "actor_role" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foundational_activity_status_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_activity_submissions" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "enrolment_activity_id" TEXT NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "status" "FoundationalSubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "answers" JSONB,
    "evidence_urls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attachments_meta" JSONB,
    "text_response" TEXT,
    "external_reference" TEXT,
    "submitted_by_user_id" TEXT,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by_user_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "reviewer_notes" TEXT,
    "score" DOUBLE PRECISION,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foundational_activity_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_activity_verifications" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "enrolment_activity_id" TEXT NOT NULL,
    "submission_id" TEXT,
    "verification_method" "FoundationalVerificationMethod" NOT NULL,
    "decision" "FoundationalVerificationDecision" NOT NULL,
    "verifier_user_id" TEXT,
    "verifier_role" TEXT,
    "notes" TEXT,
    "evidence_urls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "external_reference" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foundational_activity_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_external_events" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "enrolment_activity_id" TEXT,
    "event_type" TEXT NOT NULL,
    "provider" TEXT,
    "provider_event_id" TEXT,
    "launch_ref" TEXT,
    "external_activity_ref" TEXT,
    "payload" JSONB,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foundational_external_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_assessment_results" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "activity_id" TEXT NOT NULL,
    "submission_id" TEXT,
    "total_score" DOUBLE PRECISION,
    "max_score" DOUBLE PRECISION,
    "categories_json" JSONB,
    "result_category" TEXT,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foundational_assessment_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_progression_results" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "rule_id" TEXT,
    "outcome_type" "FoundationalProgressionOutcomeType" NOT NULL,
    "target_access_plan_id" TEXT,
    "target_membership_plan_id" TEXT,
    "target_membership_plan_tier" "PlanTier",
    "message" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "status" "FoundationalProgressionStatus" NOT NULL DEFAULT 'GENERATED',
    "requires_approval" BOOLEAN NOT NULL DEFAULT false,
    "approved_by_user_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "conversion_reference" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_progression_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_reviews" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "review_type" TEXT NOT NULL,
    "status" "FoundationalReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewer_user_id" TEXT,
    "notes" TEXT,
    "requested_changes" TEXT,
    "decided_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "foundational_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "foundational_staff_assignments" (
    "id" TEXT NOT NULL,
    "enrolment_id" TEXT NOT NULL,
    "staff_user_id" TEXT NOT NULL,
    "staff_role" TEXT NOT NULL,
    "can_view" BOOLEAN NOT NULL DEFAULT true,
    "can_verify" BOOLEAN NOT NULL DEFAULT false,
    "can_upload_evidence" BOOLEAN NOT NULL DEFAULT false,
    "can_add_notes" BOOLEAN NOT NULL DEFAULT true,
    "assigned_by_user_id" TEXT,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foundational_staff_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_assignment_targets" (
    "id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "kind" "TaskAssignmentTargetKind" NOT NULL,
    "target_key" TEXT NOT NULL,
    "membership_plan_id" TEXT,
    "membership_plan_tier" "PlanTier",
    "access_plan_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_assignment_targets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "foundational_programmes_slug_key" ON "foundational_programmes"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_programmes_current_version_id_key" ON "foundational_programmes"("current_version_id");

-- CreateIndex
CREATE INDEX "foundational_programmes_status_available_from_idx" ON "foundational_programmes"("status", "available_from");

-- CreateIndex
CREATE INDEX "foundational_programme_versions_programme_id_status_idx" ON "foundational_programme_versions"("programme_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_programme_versions_programme_id_version_number_key" ON "foundational_programme_versions"("programme_id", "version_number");

-- CreateIndex
CREATE INDEX "foundational_programme_options_programme_id_is_active_idx" ON "foundational_programme_options"("programme_id", "is_active");

-- CreateIndex
CREATE INDEX "foundational_sections_version_id_sort_order_idx" ON "foundational_sections"("version_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_sections_version_id_section_key_key" ON "foundational_sections"("version_id", "section_key");

-- CreateIndex
CREATE INDEX "foundational_activities_version_id_section_id_sort_order_idx" ON "foundational_activities"("version_id", "section_id", "sort_order");

-- CreateIndex
CREATE INDEX "foundational_activities_activity_type_idx" ON "foundational_activities"("activity_type");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_activities_version_id_activity_key_key" ON "foundational_activities"("version_id", "activity_key");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_activity_options_activity_id_option_id_key" ON "foundational_activity_options"("activity_id", "option_id");

-- CreateIndex
CREATE INDEX "foundational_activity_questions_activity_id_sort_order_idx" ON "foundational_activity_questions"("activity_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_activity_questions_activity_id_question_key_key" ON "foundational_activity_questions"("activity_id", "question_key");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_question_options_question_id_value_key" ON "foundational_question_options"("question_id", "value");

-- CreateIndex
CREATE INDEX "foundational_question_conditions_question_id_idx" ON "foundational_question_conditions"("question_id");

-- CreateIndex
CREATE INDEX "foundational_progression_rules_version_id_is_active_priorit_idx" ON "foundational_progression_rules"("version_id", "is_active", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_enrolments_provider_payment_id_key" ON "foundational_enrolments"("provider_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_enrolments_idempotency_key_key" ON "foundational_enrolments"("idempotency_key");

-- CreateIndex
CREATE INDEX "foundational_enrolments_business_id_status_idx" ON "foundational_enrolments"("business_id", "status");

-- CreateIndex
CREATE INDEX "foundational_enrolments_programme_id_status_idx" ON "foundational_enrolments"("programme_id", "status");

-- CreateIndex
CREATE INDEX "foundational_enrolments_ends_at_status_idx" ON "foundational_enrolments"("ends_at", "status");

-- CreateIndex
CREATE INDEX "foundational_enrolments_payment_status_idx" ON "foundational_enrolments"("payment_status");

-- CreateIndex
CREATE INDEX "foundational_enrolment_activities_enrolment_id_status_idx" ON "foundational_enrolment_activities"("enrolment_id", "status");

-- CreateIndex
CREATE INDEX "foundational_enrolment_activities_status_due_at_idx" ON "foundational_enrolment_activities"("status", "due_at");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_enrolment_activities_enrolment_id_activity_id_key" ON "foundational_enrolment_activities"("enrolment_id", "activity_id");

-- CreateIndex
CREATE INDEX "foundational_activity_status_events_enrolment_id_created_at_idx" ON "foundational_activity_status_events"("enrolment_id", "created_at");

-- CreateIndex
CREATE INDEX "foundational_activity_status_events_enrolment_activity_id_c_idx" ON "foundational_activity_status_events"("enrolment_activity_id", "created_at");

-- CreateIndex
CREATE INDEX "foundational_activity_submissions_enrolment_id_status_idx" ON "foundational_activity_submissions"("enrolment_id", "status");

-- CreateIndex
CREATE INDEX "foundational_activity_submissions_status_submitted_at_idx" ON "foundational_activity_submissions"("status", "submitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_activity_submissions_enrolment_activity_id_att_key" ON "foundational_activity_submissions"("enrolment_activity_id", "attempt_number");

-- CreateIndex
CREATE INDEX "foundational_activity_verifications_enrolment_activity_id_c_idx" ON "foundational_activity_verifications"("enrolment_activity_id", "created_at");

-- CreateIndex
CREATE INDEX "foundational_activity_verifications_enrolment_id_idx" ON "foundational_activity_verifications"("enrolment_id");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_external_events_launch_ref_key" ON "foundational_external_events"("launch_ref");

-- CreateIndex
CREATE INDEX "foundational_external_events_enrolment_id_event_type_idx" ON "foundational_external_events"("enrolment_id", "event_type");

-- CreateIndex
CREATE INDEX "foundational_external_events_launch_ref_idx" ON "foundational_external_events"("launch_ref");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_external_events_provider_provider_event_id_key" ON "foundational_external_events"("provider", "provider_event_id");

-- CreateIndex
CREATE INDEX "foundational_assessment_results_enrolment_id_activity_id_idx" ON "foundational_assessment_results"("enrolment_id", "activity_id");

-- CreateIndex
CREATE INDEX "foundational_progression_results_enrolment_id_status_idx" ON "foundational_progression_results"("enrolment_id", "status");

-- CreateIndex
CREATE INDEX "foundational_reviews_enrolment_id_review_type_idx" ON "foundational_reviews"("enrolment_id", "review_type");

-- CreateIndex
CREATE INDEX "foundational_staff_assignments_staff_user_id_idx" ON "foundational_staff_assignments"("staff_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "foundational_staff_assignments_enrolment_id_staff_user_id_key" ON "foundational_staff_assignments"("enrolment_id", "staff_user_id");

-- CreateIndex
CREATE INDEX "task_assignment_targets_task_id_idx" ON "task_assignment_targets"("task_id");

-- CreateIndex
CREATE INDEX "task_assignment_targets_membership_plan_id_idx" ON "task_assignment_targets"("membership_plan_id");

-- CreateIndex
CREATE INDEX "task_assignment_targets_access_plan_id_idx" ON "task_assignment_targets"("access_plan_id");

-- CreateIndex
CREATE UNIQUE INDEX "task_assignment_targets_task_id_target_key_key" ON "task_assignment_targets"("task_id", "target_key");

-- CreateIndex
CREATE INDEX "BusinessProfile_profile_setup_completed_at_idx" ON "BusinessProfile"("profile_setup_completed_at");

-- AddForeignKey
ALTER TABLE "foundational_programmes" ADD CONSTRAINT "foundational_programmes_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "foundational_programme_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_programme_versions" ADD CONSTRAINT "foundational_programme_versions_programme_id_fkey" FOREIGN KEY ("programme_id") REFERENCES "foundational_programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_programme_options" ADD CONSTRAINT "foundational_programme_options_programme_id_fkey" FOREIGN KEY ("programme_id") REFERENCES "foundational_programmes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_sections" ADD CONSTRAINT "foundational_sections_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "foundational_programme_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_sections" ADD CONSTRAINT "foundational_sections_depends_on_section_id_fkey" FOREIGN KEY ("depends_on_section_id") REFERENCES "foundational_sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activities" ADD CONSTRAINT "foundational_activities_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "foundational_programme_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activities" ADD CONSTRAINT "foundational_activities_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "foundational_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activity_options" ADD CONSTRAINT "foundational_activity_options_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "foundational_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activity_options" ADD CONSTRAINT "foundational_activity_options_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "foundational_programme_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activity_questions" ADD CONSTRAINT "foundational_activity_questions_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "foundational_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_question_options" ADD CONSTRAINT "foundational_question_options_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "foundational_activity_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_question_conditions" ADD CONSTRAINT "foundational_question_conditions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "foundational_activity_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_question_conditions" ADD CONSTRAINT "foundational_question_conditions_source_question_id_fkey" FOREIGN KEY ("source_question_id") REFERENCES "foundational_activity_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_progression_rules" ADD CONSTRAINT "foundational_progression_rules_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "foundational_programme_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_progression_rules" ADD CONSTRAINT "foundational_progression_rules_target_access_plan_id_fkey" FOREIGN KEY ("target_access_plan_id") REFERENCES "access_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_progression_rules" ADD CONSTRAINT "foundational_progression_rules_target_membership_plan_id_fkey" FOREIGN KEY ("target_membership_plan_id") REFERENCES "membership_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_enrolments" ADD CONSTRAINT "foundational_enrolments_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "BusinessProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_enrolments" ADD CONSTRAINT "foundational_enrolments_programme_id_fkey" FOREIGN KEY ("programme_id") REFERENCES "foundational_programmes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_enrolments" ADD CONSTRAINT "foundational_enrolments_programme_version_id_fkey" FOREIGN KEY ("programme_version_id") REFERENCES "foundational_programme_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_enrolments" ADD CONSTRAINT "foundational_enrolments_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "foundational_programme_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_enrolment_activities" ADD CONSTRAINT "foundational_enrolment_activities_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_enrolment_activities" ADD CONSTRAINT "foundational_enrolment_activities_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "foundational_activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activity_status_events" ADD CONSTRAINT "foundational_activity_status_events_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activity_status_events" ADD CONSTRAINT "foundational_activity_status_events_enrolment_activity_id_fkey" FOREIGN KEY ("enrolment_activity_id") REFERENCES "foundational_enrolment_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activity_submissions" ADD CONSTRAINT "foundational_activity_submissions_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activity_submissions" ADD CONSTRAINT "foundational_activity_submissions_enrolment_activity_id_fkey" FOREIGN KEY ("enrolment_activity_id") REFERENCES "foundational_enrolment_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_activity_verifications" ADD CONSTRAINT "foundational_activity_verifications_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_external_events" ADD CONSTRAINT "foundational_external_events_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_assessment_results" ADD CONSTRAINT "foundational_assessment_results_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_progression_results" ADD CONSTRAINT "foundational_progression_results_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_progression_results" ADD CONSTRAINT "foundational_progression_results_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "foundational_progression_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_reviews" ADD CONSTRAINT "foundational_reviews_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "foundational_staff_assignments" ADD CONSTRAINT "foundational_staff_assignments_enrolment_id_fkey" FOREIGN KEY ("enrolment_id") REFERENCES "foundational_enrolments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignment_targets" ADD CONSTRAINT "task_assignment_targets_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "task_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignment_targets" ADD CONSTRAINT "task_assignment_targets_membership_plan_id_fkey" FOREIGN KEY ("membership_plan_id") REFERENCES "membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_assignment_targets" ADD CONSTRAINT "task_assignment_targets_access_plan_id_fkey" FOREIGN KEY ("access_plan_id") REFERENCES "access_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: every pre-existing business profile is treated as having completed
-- setup so existing accounts never see the new account-first setup gate.
UPDATE "BusinessProfile"
SET "profile_setup_completed_at" = COALESCE("createdAt", NOW()),
    "onboarding_state" = 'DASHBOARD'
WHERE "profile_setup_completed_at" IS NULL;

-- Enforce at most one live enrolment per business per programme. Completed,
-- expired, withdrawn and cancelled rows stay as history and never block
-- re-enrolment (Prisma cannot model partial unique indexes directly).
CREATE UNIQUE INDEX "foundational_enrolments_one_live_per_business"
  ON "foundational_enrolments" ("business_id", "programme_id")
  WHERE "status" IN ('PENDING_PAYMENT', 'ENROLLED', 'ACTIVE', 'PAUSED', 'AWAITING_FINAL_REVIEW');
