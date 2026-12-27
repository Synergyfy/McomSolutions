# Foundational Access Programme — Implementation Plan

**Status:** Draft v1.0 — ready for product/engineering review  
**Date:** 26 December 2026  
**Feature:** Foundational Access Programme (one programme, four access routes, progressive onboarding)  
**Visual companion:** [`docs/foundational-access-programme-architecture.html`](./foundational-access-programme-architecture.html)

**Sources reviewed (Google Docs, 24 Dec 2026):**

1. `MCOM EcoSystem` — `1MTMPMUikYUIXNxVBCNY79q1REzVQoN1IfrkfRCGe8hs`
   - Tab: **Foundational Access Programme** (purpose, objectives, how it works)
   - Sub-tabs: **Foundational Access Programme — Revised Storyline & Customer Journey**, **Complete Developer Functional Specification**, **Business Registration, Access Selection, Onboarding and Training**
2. `Meeting — 24 Dec 2026 09:34 WAT` — `1XZ-BQSmeJFNaNS80Lg-CD8jLEI3zIrOUdL8FFjAsAvs`
   - Tabs: **Quick notes**, **Full notes**, **Transcript** (03:22:13)

**Codebase baseline:** `central-hub-solution` monorepo (`apps/backend` NestJS + Prisma/PostgreSQL, `apps/frontend` React 19/Vite/Tailwind v4/React Query/Zustand). This plan was written against the current `apps/backend/prisma/schema.prisma` and source tree. It deliberately **does not depend on** the uncommitted admin-config cleanup currently in the working tree (`remove_registration_and_profile_configs`) — those changes are compatible and should land first or alongside Phase 0.

---

## 0. Read This First — Plain-English Summary

> **What problem does this solve?**
> Today a business that wants to join CHS must fill in a long business profile **before** it can even see what CHS offers or choose how to pay. For many businesses that is too much too early, and it makes the ecosystem look like a subscription wall.
>
> The **Foundational Access Programme** gives a business a structured, time-boxed (30/60/90 days, or any duration admins configure) programme of activities that helps CHS:
> 1. learn about the business,
> 2. help the business build its foundation, and
> 3. recommend the right next step (a Product Access Pass, a Membership, or more support).
>
> It is **not** a product pass and **not** a membership. Those systems stay exactly as they are.

**What changes in one breath:**

1. **People can create a CHS account with just Google or email + OTP + password.** No business name, postcode, logo or Google listing at registration.
2. **After registration they choose one of four routes:** Free Trial, Foundational Access Programme, Product Access Pass, or Membership. (They can also pick a route on the public pricing page *before* registering; we carry that choice into signup.)
3. **Before the full dashboard unlocks**, they answer a short, resumable business setup (business name, postcode, sector, optional logo). Until then the dashboard is visibly locked behind a setup dialog/page — they can sign out and resume later without losing payment or registration.
4. **Foundational Access Programme gets its own configurable engine:** admin can create a versioned programme, add dynamic duration/price options, sections, 14 activity types, conditional questions, internal/external/hybrid delivery, evidence checks, assessments, and IF/THEN progression rules that point at the *existing* access passes and memberships.
5. **Businesses do the programme in the dashboard:** saved progress, internal activities, external activities (clicking an external link never counts as completion — evidence/manual verification does), review feedback, and a final outcome page with recommendations.
6. **Existing standard “programme tasks” get smarter:** admins can target task lists to Free Trial, specific membership plans/tiers, or specific access passes, and see completion analytics split per group. Existing tasks without targets behave exactly as today.
7. **Nothing existing is replaced or removed:** Free Trial, Product Access Pass, Membership, existing 90-day `BusinessProgramme`, current task engine, payment rails and SSO entitlements all keep working.

**Why this is safe (no regression) in one line:** every database change is additive; every new behaviour is behind a flag or new route; existing rows are backfilled so current users never see the new gates; and the new programme never writes to access-pass/membership entitlement tables.

---

## 1. What We Are Building

### 1.1 Definition

> The Foundational Access Programme is a configurable business-development programme. A business pays for a participation period (e.g. 30/60/90 days — all dynamic), completes assigned activities inside and/or outside CHS, submits evidence where required, is assessed, and receives next-step recommendations. Its record is kept on the business’s CHS account.

It is also an **information-gathering and engagement product**:

- It gathers business data progressively (profile, needs, online presence, budget/qualification, etc.).
- It routes the business towards the right existing commercial option (Product Access Pass or Membership) or further support.
- It can be delivered through CHS, external platforms/campaigns/webinars, or a hybrid of both.

### 1.2 What It Is NOT

| It is not… | Because… |
|---|---|
| A product entitlement or MCOM product unlock | Programme participation **never** creates `PlatformPackage`, `AccessPurchase`, or membership entitlements. Recommendations are not entitlements. |
| A replacement for Product Access Pass | Access passes remain their own fixed-duration product-entitlement product (`AccessPlan` / `AccessPurchase`). |
| A replacement for Membership | Membership tiers/variants (`MembershipPlan` / `MembershipPlanTier`) remain the only paid membership engine. |
| A replacement for Free Trial | Trial config (`ProgrammeSetting`: `trial_access_days`, `verification_required`, `verification_fee_amount`) and its verification-fee payment stay unchanged. |
| A rebrand of the existing 90-day `BusinessProgramme` | The legacy 90-day programme (`ProgrammePhase`, `BusinessProgramme`, `ProgrammeTaskStatus`, `/programme/my-programme`) keeps running untouched. The new feature gets its own module, tables and routes. |
| Two programmes (DIY vs Business) | The meeting resolved this (transcript 01:29:34): there is **one** Foundational Access Programme. No `pathway`/DIY/business split. |

### 1.3 The Four Customer-Facing Routes

| Route | What it is | What it activates | What the dashboard shows |
|---|---|---|---|
| **1. Free Trial** | Configured trial duration + verification fee rules (e.g. 14 days, £1 verification). Existing system. | Trial access flags on `BusinessProfile` (`hasPaidVerificationFee`, `verificationFeePaidAt`, `trialAccessDays`, `trialAccessExpiresAt`). | Trial banner/countdown, trial-permitted features, standard tasks targeted to **Trial**. |
| **2. Foundational Access Programme** | Paid, time-boxed structured programme with activities, verification, assessment, recommendations. **New.** | A `FoundationalEnrolment` row only. No product entitlements. | Programme dashboard, activities, progress, reviews, final recommendations. Product areas stay locked unless separately entitled. |
| **3. Product Access Pass** | Fixed-duration pass that grants selected MCOM products. Existing. | `AccessPurchase` + provisioned `PlatformPackage` rows via `AccessService`. | Entitled products for pass duration, standard tasks targeted to that **Access Pass**. |
| **4. Membership** | Tier + variant membership (Bronze/Silver/Gold/Platinum × Standard/Pro/Pro+). Existing. | Membership fields on `BusinessProfile`, billing/recurring rows, membership-included app entitlements via SSO. | Membership benefits/products, standard tasks targeted to that **Membership plan/tier**. |

### 1.4 The Three Commercial Concepts (Keep Them Separate)

| Concept | Question it answers | System of record |
|---|---|---|
| **Foundational Access Programme** | “What does this business need, and what should it do next?” | New `Foundational*` tables |
| **Product Access Pass** | “Which MCOM products can this business use, and until when?” | Existing `AccessPlan`, `AccessPurchase`, `AccessPlanAppBundle`, `PlatformPackage` |
| **Membership** | “What wider business relationship/benefits has this business paid for?” | Existing `MembershipPlan*`, `BusinessProfile` membership fields, `BillingTransaction`, SSO entitlements |

**Plain-English rule:** a pass expires on its own date; a programme expires on its own date; a membership expires on its own date. None of them can expire or extend another.

### 1.5 Decisions From the Meeting vs Items Still Open

**Locked in by the 24 Dec meeting / docs:**

- One Foundational Access Programme; no separate DIY/Business pathways.
- Separate from Product Access Pass; both coexist and can be linked; either can be bought independently; both can be held at once.
- Durations must be **dynamic data**, not hardcoded: 30/60/90 are seeded defaults; admins can add 15/45/10/7/etc.
- Delivery can be CHS-only, external-only, or hybrid. External completion cannot be inferred from clicking a link.
- An Account Manager/Agent with permission can review/verify external completion; admin has central control. API/webhook integrations are future-ready, not assumed.
- Standard task lists must support assignment filtering by route/plan: Free Trial, specific Access Pass(es), specific Membership plan(s)/tier(s), with results tracked separately per group.
- Foundational programme tasks belong to the Foundational Access Programme; members and pass holders use the standard task engine (with route-targeted tasks), not the foundational programme (unless business rules later require assigning it).
- Direct Membership entry stays available without forcing a programme first (unless a future rule enables that).
- Registration is account-first: Google or email + OTP (+ personal details & password for email). No business profile required at registration.
- After registration, the user chooses one of the four routes (unless pre-selected from the pricing page).
- Entering the dashboard before business setup is locked behind a setup experience; setup is saved and resumable; postcode resolves local area/Local Mall for entitled routes.
- Google sign-in is authentication only — it does **not** search/claim/import a Google Business Profile. Business claiming becomes a later task/workflow.
- Product/pass dates and programme participation dates are independent.
- Copy uses “Business”, not “Customer”, for business-facing text.
- Meeting next step: remove non-functional registration-flow configuration UI (already in progress in current uncommitted admin cleanup).

**Open decisions — implementation defaults are configurable (see §13):**

| Area | Default in this plan until confirmed |
|---|---|
| Final prices | Seeded as £90 / £180 / £270 for 30/60/90 days, editable in Admin; treated as draft data, not code. |
| Compulsory or optional? | Optional fourth route. Existing three routes still work directly. |
| Activities per duration | Same activity set by default; optional per-option restriction join exists (`FoundationalActivityOption`). |
| Early-completion benefit | No automatic refund in v1. Record `earlyCompletion` + policy flag (`NONE` default). Manual credit/refund via existing payment tooling if policy chosen later. |
| Final review | Configurable per programme version (`finalReviewRequired`, default `true` safe human check; can be turned off). |
| Participant self-pause | Admin/AM pause in v1; programme-level flag `allowParticipantPause` (default `false`). |
| Evidence review | Manual review is default for external/manual activities; internal forms auto-complete. |
| Agent/AM verification | Permission-based, assigned enrolments only; independent-approval rule blocks self-approval. |
| Assessment scoring & progression rules | Fully configurable; ship with one example rule set referencing existing plans, not hardcoded business rules. |
| Multi-rule conflicts | Show all sorted by priority by default (`conflictPolicy = SHOW_ALL`); admin can set `PRIMARY_ONLY` or `REFER_REVIEW`. |
| Expiry/re-enrolment | Expired keeps history; re-enrolment allowed by programme flag (`allowReEnrolment`, default `true`) after expired/withdrawn; completed repeat configurable. |
| Currency | GBP only initially (matches existing platform). |
| Settlement/refund mechanism | Out of v1 scope; do not auto-refund. |

---

## 2. Codebase Audit — What Already Exists (And What Must Stay Safe)

### 2.1 Relevant Existing Code Map

| Area | Existing files / models | Current behaviour | Plan action |
|---|---|---|---|
| **Auth & registration** | `src/auth/auth.service.ts` (`registerBusiness`, `registerCustomer`, `sendOtp`, `verifyOtp`, `login`), `auth.controller.ts`, `business.service.ts` (`handleGoogleCallback`), `frontend/src/pages/getstarted/BusinessOnboarding.tsx` (~8.8k lines) | Business registration (`POST /auth/register`) requires UK postcode, resolves location, creates `User` + `BusinessProfile` + `Wallet` in one transaction. OTP verify returns `{valid}` only. Google login refuses unknown business emails (`NO_ACCOUNT`); Google business claim is a separate onboarding path coupled to registration. | **Keep old endpoints intact.** Add new account-first endpoint + onboarding state module; build new onboarding UI alongside legacy, behind flag. Add OTP proof token. Extend Google callback with account-first register mode. |
| **Business profile** | `BusinessProfile` model; `PUT /business/profile`; `src/geography/location-assignment.service.ts`; `DashboardBusinessProfile` | Profile always exists for a business user; fields collected during onboarding; postcode maps to city/borough/high street/local mall/sector/category. | Add `profileSetupCompletedAt` + route-selection fields. New shell profiles allowed (incomplete). Reuse location assignment and upload pipeline. Guard public/directory/SSO surfaces until setup completes. |
| **Public pricing page** | `apps/frontend/src/pages/PricingPage.tsx` (legacy 485-line file, currently unmounted); `App.tsx` redirects `/pricing` → `/register` | Visiting `/pricing` immediately redirects to `/register`. | Replace/repurpose `PricingPage.tsx` into the real 4-route public pricing page and remove the redirect in `App.tsx`. |
| **Membership** | `MembershipPlan`, `MembershipPlanTier`, `MembershipPaymentOption`, `MembershipTierFeature`, `MembershipTierEntitlement`, `MembershipPlanAppBundle`, `MembershipPlanWhitelabelAccess`, `MembershipInstallmentSubscription`, `RecurringSubscription`; `PricingService`; payment endpoints `/payment/stripe|paypal|wallet`; checkout UI | Paid memberships activate profile membership fields, billing transactions, entitlements; admin CRUD via `/admin/plans`; SSO entitlement resolution reads active membership. | **Untouched** except providing plan pickers to onboarding and progression rules. New programme reads membership plan IDs for rule targets only. |
| **Access passes** | `AccessPlan`, `AccessPlanAppBundle`, `AccessPlanWhitelabelAccess`, `AccessPurchase`, `AccessPassCode`; `AccessService`; payment endpoints `/payment/access/*`; `AccessPlansPanel`, `DashboardAccessPasses` | One-time fixed-duration pass; activation provisions `PlatformPackage` + `AccessPurchase`; membership conflict handling (`PENDING_ACTIVATION`/choice); access codes gift/redeem. | **Untouched** except onboarding route activation calls same endpoints and progression rules reference `AccessPlan` IDs. |
| **Free Trial / dashboard gate** | `ProgrammeSetting` (`trial_access_days`, `verification_fee_amount`, `verification_required`); `ProgrammeService.getSettings`; `Dashboard.tsx` gate logic; verification payment endpoints `/payment/verification-fee/*` | Dashboard access requires active membership OR active trial OR active access pass. Unverified businesses get a blocking verification-fee modal. Expired users see access-expired modal. | Add a **fourth** dashboard-gate branch for active Foundational enrolment (limited access, no product tabs). Exempt active foundational participants from the trial verification-fee modal. Backfill existing profiles so old users unaffected. |
| **Standard task engine** | `TaskDefinition`, `UserTaskAssignment` (`TaskAccessScope`: ALL/PAID/TRIAL; `TaskAudience`; `TaskSubmissionType`; reward coupons), `TaskService` (`getMyTasks` auto-assigns eligible active definitions on load, `assignTask`, `getProgrammeUsersProgress`, tonight expiry cron), `TaskController`, admin `TaskEngineSection.tsx`, `ProgrammeProgressPanel.tsx`, frontend `DashboardDelegatedTasks.tsx` | Tasks are auto-assigned by audience + coarse `accessScope`; deadlines per `deadlineDays`; completion proof/coupons; pause via `ProgrammeService`; analytics per user/task but not split by plan/group. | Extend additively with `TaskAssignmentTarget` join table (`TRIAL`, `MEMBERSHIP_PLAN` [+ optional `PlanTier`], `ACCESS_PLAN`). Legacy tasks without targets behave identically. Add admin targeting UI + per-group analytics. Refactor access resolution into reusable service. |
| **Legacy 90-day programme** | `ProgrammePhase`, `BusinessProgramme`, `ProgrammeTaskStatus`, `ReadinessGate`, `SupportAgent`; `ProgrammeService`; `/admin/programme/*`, `/programme/my-programme`, `/programme/my-tasks`; `ProgrammeManagementPanel`, `ProgrammeProgressPanel` | Fixed phase/mission journey with auto-enrol on `/programme/my-programme`; pause/resume clock; task completion cross-syncs into `BusinessProgramme.completedMissions`. | **Do not touch or reuse its tables/routes.** New feature uses `/foundational-programme/*` and `/admin/foundational-programmes/*`. Preserve `TaskService.syncToBusinessProgramme`. |
| **Payments** | `PaymentService`, `PaymentController` (Stripe/PayPal/Wallet; idempotency; `PaymentOutbox`; `BillingTransaction`; `PaymentOutbox`), webhooks `/payment/stripe/webhook`, `/payment/paypal/webhook` | Provider initiate/confirm flows already handle membership/access/platform/verification; `providerPaymentId` unique; replay handling. | Add Foundational payment endpoints/methods mirroring access-pass flow; reuse provider SDK plumbing, idempotency, `BillingTransaction`, outbox patterns. Do not alter existing payment paths. |
| **Notifications / uploads** | `Notification` model, `NotificationService`/module, mail service, Cloudinary upload `POST /upload` (`business.controller.ts` upload routes) | In-app notifications + email; secure file upload returns URL. | Reuse for programme events and evidence uploads (store metadata/URLs in new tables, validate ownership/type/size). |
| **SSO / entitlements** | `SsoService.resolveEntitlements` (reads membership + `PlatformPackage`), `ssoUserInfoSelect`, whitelabel checks | Products derive entitlement from membership/packages; access pass expiration handled naturally. | **No logic change.** Ensure Foundational enrolment never writes entitlement data; optionally expose a read-only programme summary in userinfo later (out of v1 scope). |

### 2.2 Critical Collisions To Avoid

1. **The word “programme” is already taken.** `ProgrammeModule`, `BusinessProgramme`, `ProgrammeService`, `/programme/*` and “Activity Programme” admin tab refer to the existing 90-day journey/task system. The new feature is always named **Foundational Access Programme** — module folder `foundational-programme/`, tables `foundational_*`, routes `/foundational-programme/*` and `/admin/foundational-programmes/*`, admin tab label **Foundational Access**.
2. **`MembershipTier` enum vs UI tier names.** DB `PlanTier` is `Standard | Pro | ProPlus`; profile `MembershipTier` uses `Free | Normal | Pro | ProPlus` (“Normal” renders as Standard). Target filters and progression rules should reference `MembershipPlan` ID + `PlanTier` (matching engine maps profile fields/plan tiers), so UI labels stay readable.
3. **Existing payment methods require `businessProfile`.** Every `/payment/*` flow resolves `req.user.businessId` (from JWT / profile lookup). That is why account-first registration creates a **shell `BusinessProfile`** immediately (see §5.1) instead of leaving business users without a profile row.
4. **Existing widgets assume complete profiles (name, postcode, sector).** New gate + nullable setup fields + fixed base defaults on shell profile prevent crashes. Public listings/directories and SSO must hide shell profiles until setup is complete.
5. **Existing `POST /auth/register` validates postcode.** Keep it unchanged for legacy flow/tests; add new account-first endpoint.

### 2.3 Requirement → Gap → Change Summary

| Requirement (docs/meeting) | Current state | Change |
|---|---|---|
| Account creation with Google or email OTP only | `registerBusiness` requires postcode & creates full profile; Google business login refuses unknown accounts | New `POST /auth/register/account` + Google `register-business` mode + shell profile; token; new onboarding state |
| 4 route choice after registration / pre-selection from pricing page | No route chooser; `/pricing` redirects to `/register`; legacy onboarding collects everything first | New onboarding state + `/onboarding/route` screen + public `/pricing` and `/foundational-access` pages |
| Business setup after route activation, locked/resumable dashboard | Profile created during registration; dashboard assumes profile | `profileSetupCompletedAt`, setup API/gate, dashboard overlay, resume |
| Configurable Foundational programme, dynamic durations/prices | Does not exist | New versioned config tables + admin builder + public catalogue |
| Sections, 14 activity types, 12 question types, conditional logic | Does not exist (legacy phases are fixed) | New content models + dynamic form/question renderer + condition evaluator |
| Internal/external/hybrid delivery, evidence verification | Task engine has simple external link/text/image tasks but only coarse task model | Dedicated foundational activities + submissions/verifications + external launch logging + evidence |
| Statuses, progress, early completion, expiry, pause, resume | Legacy 90-day has limited mission statuses; task engine has PENDING/IN_PROGRESS/COMPLETED/EXPIRED | New explicit enrolment/activity state machines + backend progress calculator + cron sweep |
| Assessment + conditional recommendation rules → existing passes/memberships | Does not exist | Assessment scoring + progression rule DSL + results referencing existing `AccessPlan`/`MembershipPlan` IDs |
| Standard task targeting by specific trial/membership/access pass + separated analytics | `TaskDefinition.accessScope` only ALL/PAID/TRIAL | `TaskAssignmentTarget` + eligibility service + admin targeting UI + breakdown analytics |
| Keep pass/membership/trial untouched; independent dates | Already distinct tables | No entitlement changes; dashboard gate only adds foundational branch; dates stored separately |
| Business/AM/Agent/Admin permissions + review | Task engine admin only; AM assignment exists on business profile | New staff assignment table + permission checks + admin review queue |
| Remove non-functional registration flow UI | Uncommitted cleanup removes `registration_flow` / `business_profile_config` config panel | Keep that cleanup; new flow doesn’t reuse those configs |

---

## 3. Architecture

### 3.1 Architectural Principles (Non-Negotiable Rules)

1. **Additive only.** No destructive changes to `MembershipPlan*`, `AccessPlan*`, `AccessPurchase`, `PlatformPackage`, `BillingTransaction`, `Programme*` legacy, or payment endpoints. New Prisma models/enums plus nullable/defaulted columns on `BusinessProfile`.
2. **One source of truth per concept.** Accounts/business = `User` + `BusinessProfile`; payments = existing payment services + `BillingTransaction`; product entitlement = existing membership/access logic; programme config/participation = new `Foundational*` tables.
3. **Version pinning.** Admin edits happen on a draft version. Publishing creates an immutable published version. Every enrolment pins the `FoundationalProgrammeVersion` it joined with. Old participants are never silently changed.
4. **Completion ≠ verification.** Submitting answers/evidence changes state to `SUBMITTED`/`AWAITING_VERIFICATION`; only an authorised verifier or configured auto-rule produces `COMPLETED`. Awaiting verification does not count as progress.
5. **External link clicks are never completion.** Launch is logged for audit; completion requires integration confirmation, evidence approval, or authorised manual verification.
6. **Recommendations ≠ entitlements.** Progression results only render recommendations; purchasing goes through existing Product Access Pass or Membership checkout/activation.
7. **Progress is calculated server-side.** Frontend only renders server-computed progress and states.
8. **Dates are independent.** Foundational enrolment start/end are stored only on `FoundationalEnrolment`; access pass dates only on `AccessPurchase`/`PlatformPackage`; membership expiry only on profile/recurring rows.
9. **Feature-flagged rollout.** `ACCOUNT_FIRST_ONBOARDING_ENABLED` and `FOUNDATIONAL_PROGRAMME_ENABLED` (env/ConfigService, default `false`) let us deploy code before exposing UI; the new programme admin/public UI checks flags. Legacy onboarding remains available until new flow passes QA.
10. **Server-side authorization always.** Guard every admin/staff/business route; never trust a client-sent `enrolmentId`/`status`/price/entitlement.

### 3.2 Target System Map

```
                          ┌──────────────────────────────────────────────────────┐
PUBLIC WEB                │  Public Pricing Page   /   Foundational Access Page  │
(no login)                │  (four routes, 30/60/90 options, "get started")     │
                          └──────────────────────────┬───────────────────────────┘
                                                     │ route/option intent
                                                     ▼
                     ┌────────────────────────────────────────────────────────────┐
                     │                   AUTH + ONBOARDING                        │
                     │ Google / Email+OTP → account → route selection → payment   │
                     │ → progressive business setup (locked dashboard gate)        │
                     └───────┬──────────────────┬─────────────────┬───────────────┘
                             │                  │                 │
                 ┌───────────▼──────┐  ┌────────▼────────┐  ┌─────▼──────────────┐
                 │  FREE TRIAL      │  │ FOUNDATIONAL    │  │ PRODUCT ACCESS PASS │
                 │  (existing)      │  │ ACCESS (NEW)    │  │ + MEMBERSHIP        │
                 │  verification    │  │ enrolment,      │  │ (existing)          │
                 │  fee + trial     │  │ activities,     │  │ access/entitlements │
                 │  flags           │  │ verification,   │  │ + standard tasks    │
                 └───────┬──────────┘  │ assessment,     │  └─────┬──────────────┘
                         │             │ recommendations │        │
                         │             └───┬───────┬─────┘        │
                         │                 │       │              │
                         ▼                 ▼       ▼              ▼
                ┌─────────────────────────────────────────────────────────────────┐
                │                 BUSINESS DASHBOARD (CHS)                        │
                │  setup gate → route-specific home → activities/tasks → outcome  │
                │  product tabs only when entitled (unchanged permission checks)  │
                └──────────────────────────┬──────────────────────────────────────┘
                                           │
     ┌─────────────────────────────────────┼──────────────────────────────────────┐
     │                                     │                                      │
     ▼                                     ▼                                      ▼
┌───────────────────────┐   ┌────────────────────────────┐   ┌───────────────────────┐
│ STANDARD TASK ENGINE  │   │ FOUNDATIONAL PROGRAMME     │   │ EXISTING COMMERCE     │
│ TaskDefinition        │   │ ENGINE (NEW MODULE)        │   │ PaymentService        │
│ + TaskAssignmentTarget│   │ builder/versions/enrolment │   │ AccessService         │
│ eligibility+analytics │   │ activity/verify/assess/    │   │ PricingService        │
│ (legacy intact)       │   │ progression/progress/cron  │   │ Entitlements via SSO  │
└───────────────────────┘   └──────────────┬─────────────┘   └───────────┬───────────┘
                                           │                              │
                                           ▼                              ▼
                          ┌─────────────────────────────────────────────────────────┐
                          │ PostgreSQL (additive)        Notifications · Uploads     │
                          │ NEW foundational_* tables    BullMQ · AuditLog · Mail     │
                          │ + task_assignment_targets    Stripe · PayPal · Wallet     │
                          │ + profile setup fields       (all existing infrastructure) │
                          └─────────────────────────────────────────────────────────┘
```

### 3.3 Backend Module Map

**New module: `apps/backend/src/foundational-programme/`**

| File | Responsibility |
|---|---|
| `foundational-programme.module.ts` | Imports Prisma, Payment/Notification/Upload/Programme helpers as needed; exports eligibility shared service. |
| `foundational-programme.public.controller.ts` | `GET /foundational-programme/catalog` (published programmes/options). |
| `foundational-programme-admin.controller.ts` | Admin CRUD: programmes, options, versions, publish, sections, activities, questions, progression rules, analytics. |
| `foundational-programme-user.controller.ts` | Business: my enrolment, activity detail/start/draft/submit/evidence/external-launch, results/recommendations. |
| `foundational-programme-admin-enrolments.controller.ts` | Admin/AM participation: list/detail, pause/resume/extend/withdraw/complete, exemptions, staff assignment, final review, submissions queue, verification. |
| `foundational-programme.integration.controller.ts` | External completion/webhook/launch validation endpoints (signature guarded). |
| `services/foundational-programme.service.ts` | Programme + version + content CRUD/validation/publish snapshots. |
| `services/foundational-enrolment.service.ts` | Create enrolment, payment confirmation hooks, transitions, pause/resume/extend/withdraw, expiry sweep, re-enrol rules. |
| `services/foundational-activity.service.ts` | Availability/section unlocking, start/draft/submit, draft validation, attempt creation. |
| `services/foundational-condition.service.ts` | Pure evaluator for question visibility / activity availability / section conditions. |
| `services/foundational-progress.service.ts` | Single `recalculateProgress(tx, enrolmentId)` + section progress + next activity. |
| `services/foundational-verification.service.ts` | Reviewer queue, approve/request-changes/reject, exemption, staff permission checks, evidence validation. |
| `services/foundational-assessment.service.ts` | Score questions/options → category results → `FoundationalAssessmentResult`. |
| `services/foundational-progression.service.ts` | Evaluate IF/THEN rules in priority order, conflict policy, persist `FoundationalProgressionResult`. |
| `services/foundational-notification.service.ts` | Event → in-app notification/email/queue helpers, idempotent keys. |
| `dto/*` | DTOs with `class-validator` + Swagger decorators (following `.agent` conventions). |

**New module or module addition: `apps/backend/src/onboarding/`**

- `onboarding.controller.ts` — `/onboarding/state`, `/onboarding/route-selection`, `/onboarding/setup`.
- `onboarding.service.ts` — stage computation, pending route persistence, setup completion, route config responses.
- `onboarding.module.ts`.

**Modified existing backend files (surgical):**

- `src/auth/auth.controller.ts` / `auth.service.ts` / DTOs — new account-first registration endpoint; OTP verified token; Google register mode; `/auth/me` & `login` add `onboardingStage`, `profileSetupCompleted`, preserve `isOnboarded` semantics; optionally add `foundationalAccess` summary.
- `src/business/business.controller.ts` / `business.service.ts` — guard directories/SSO/public listings against incomplete shell profiles; reuse upload; maybe route setup through onboarding service.
- `src/payment/payment.controller.ts` / `payment.service.ts` — add foundational initiate/confirm/capture/wallet endpoints + service methods reusing provider helpers (`BillingTransaction` metadata `{ kind: 'foundational', enrolmentId }`) and outbox patterns.
- `src/task/task.service.ts`, `task.controller.ts`, `dto/task.dto.ts` — `targets` support, eligibility refactor, breakdown analytics, bulk assign eligibility fix.
- `src/common/` or new `src/programme-access/eligibility.service.ts` — shared access resolver extracted from `TaskService.resolveUserAccess` (pure refactor, existing tests must stay green).
- `src/auth/sso.service.ts` — only if adding optional read-only programme summary (not required for v1); ensure no entitlement changes. Guard shell profiles in `ssoUserInfoSelect`/build identity.
- `src/app.module.ts` — register new modules.

**Explicitly NOT modified:** `access/*`, `pricing/*`, `MembershipPlan*` admin logic, `ProgrammeService` legacy routes/tables, SSO entitlement resolution, existing payment flows.

### 3.4 Frontend Module Map

New code lives beside existing code; reuse existing styles/components (Tailwind v4, `motion`, React Query, `apiClient`, `CHSLogo`, category selectors, postcode/upload/crop components).

```
apps/frontend/src/
├── pages/
│   ├── PricingPage.tsx                     # repurpose to real 4-route public pricing page
│   ├── FoundationalAccessPublicPage.tsx    # public programme page
│   ├── onboarding/
│   │   ├── AccountFirstRegister.tsx        # Google / email+OTP + personal details
│   │   ├── RouteSelection.tsx              # 4 route cards -> plan/option selection
│   │   ├── RoutePaymentStep.tsx            # wraps existing payment modals / routers
│   │   ├── BusinessSetupGate.tsx           # locked-dashboard modal + resumable setup form
│   │   └── OnboardingRouter.tsx            # reads /onboarding/state -> routes user
│   ├── dashboard/
│   │   ├── FoundationalOverviewPage.tsx
│   │   ├── FoundationalActivitiesPage.tsx
│   │   ├── FoundationalActivityDetailPage.tsx
│   │   └── FoundationalOutcomePage.tsx
│   └── admin/
│       └── FoundationalProgrammeAdmin.tsx  # shell with sub-tabs
├── components/
│   ├── foundational-programme/
│   │   ├── ActivityRenderer.tsx            # dispatches question/activity types
│   │   ├── DynamicQuestionField.tsx        # 12 question types + conditional visibility
│   │   ├── ExternalActivityCard.tsx        # link launch + evidence upload + status
│   │   ├── VerificationReviewPanel.tsx
│   │   ├── RecommendationCards.tsx          # deep links to existing checkout
│   │   ├── ProgressRing.tsx / SectionAccordion.tsx
│   │   └── admin/                          # program builder sub-panels
│   │       ├── ProgrammeBasicsPanel.tsx
│   │       ├── OptionsPricingPanel.tsx
│   │       ├── SectionsActivitiesBuilder.tsx
│   │       ├── ActivityQuestionEditor.tsx
│   │       ├── ProgressionRulesBuilder.tsx
│   │       ├── ParticipantsPanel.tsx
│   │       ├── ReviewQueuePanel.tsx
│   │       └── ProgrammeAnalyticsPanel.tsx
│   └── admin/task-engine/                  # extend TaskEngineSection with Targets UI + breakdown
├── services/
│   ├── onboarding/{types.ts,api.ts,hooks.ts}
│   └── foundational-programme/{types.ts,api.ts,hooks.ts,admin-hooks.ts}
├── lib/
│   └── onboardingRoute.ts / foundationalProgramme.ts (labels, formatting, query keys)
```

Modified existing frontend files (small, gated changes):

- `App.tsx` — new routes (`/pricing` real page, `/foundational-access`, `/onboarding/*`, dashboard foundational path handling, admin nested path support).
- `pages/LoginPage.tsx` — after login, consult `onboardingStage` before generic dashboard redirect; preserve affiliate/customer logic.
- `pages/Dashboard.tsx` — add foundational nav item/panel; add setup gate overlay; extend access gating branches (foundational-only access; product tabs locked; trial verification modal skip for foundational); keep existing trial/membership/access-pass logic intact.
- `components/AdminLayout.tsx`, `pages/AdminDashboard.tsx` — add **Foundational Access** nav item + panel switch (behind flag). Keep “Activity Programme” / “Programme Progress” tabs untouched.
- `components/admin/TaskEngineSection.tsx` — “Assign to” picker (Free Trial / membership plans + variants / access passes) and per-group results breakdown.
- `pages/getstarted/BusinessOnboarding.tsx` — keep mounted behind legacy flag; new flow components replace it after cutover. Do not rewrite 8.8k lines in place.

---

## 4. Data Model (Prisma)

> All new tables use `@@map("snake_case")` and follow `.agent` conventions (`id`, `createdAt`, `updatedAt`, `@@index`). Existing model additions are nullable/defaulted so migrations are non-destructive.

### 4.1 Additive Changes to Existing Models

**`BusinessProfile`** (existing table `business_profiles`):

```prisma
// ── Account-first onboarding (new) ──
profileSetupCompletedAt DateTime?         @map("profile_setup_completed_at")
selectedRoute           OnboardingRoute?  @map("selected_route")
selectedRouteAt         DateTime?         @map("selected_route_at")
pendingRouteSelection   Json?             @map("pending_route_selection") // { route, membershipPlanId?, membershipTier?, billing?, paymentPlan?, accessPlanId?, programmeId?, optionId? }
onboardingState         String?           @map("onboarding_state") // denormalised mirror for fast queries; values defined in §5.1

foundationalEnrolments  FoundationalEnrolment[]
```

- Migration backfills **all pre-existing rows**: `profile_setup_completed_at = COALESCE(created_at, NOW())`, `onboarding_state = 'DASHBOARD'`. Therefore existing accounts are never asked to redo setup.
- New shell profiles are created with `profile_setup_completed_at = NULL`, `onboarding_state = 'ACCOUNT_ONLY'`.
- Rows where `profileSetupCompletedAt IS NULL` are considered **draft profiles** and excluded from public business directories, marketplace listings, partner/SSO identity provisioning (or returned without business fields), and local mall displays.

**`TaskDefinition`** (existing `task_definitions`):

```prisma
assignmentTargets TaskAssignmentTarget[]
```

- Existing `accessScope` (`ALL | PAID | TRIAL`) remains. Semantics:
  - If a task has **no** `TaskAssignmentTarget` rows → eligibility behaves **exactly as today** (`accessScope` check).
  - If it has target rows → eligibility is determined by the targets; `accessScope` is ignored for eligibility (stored as `ALL` by default in UI when targets are chosen; preserve value for legacy clients).

**`User`** — **no schema or relation additions required.** Staff assignment and actor IDs (`submittedByUserId`, `reviewedByUserId`, `verifierUserId`, `staffUserId`, `ownerAdminId`) are intentionally stored as loose `String` / `String?` references (matching the existing `AuditLog` and `BusinessProfile.acquisitionVerifiedByUserId` precedent in `schema.prisma`) so audit trails are never broken by user deletion.

**`Notification`**: no schema change; store `data: { eventKey, enrolmentId, activityId, link }` for deep links/idempotency checks.

**`AuditLog`**: reuse existing table for admin/AM actions; new `FoundationalActivityStatusEvent`/`FoundationalSubmission`/`FoundationalVerification` cover programme audit.

### 4.2 New Enums

```prisma
enum OnboardingRoute {
  FREE_TRIAL
  FOUNDATIONAL_ACCESS
  PRODUCT_ACCESS_PASS
  MEMBERSHIP
}

enum FoundationalProgrammeStatus { DRAFT PUBLISHED PAUSED ARCHIVED }
enum FoundationalVersionStatus   { DRAFT PUBLISHED ARCHIVED }
enum FoundationalDeliveryMode    { CHS EXTERNAL HYBRID }

enum FoundationalActivityType {
  INFORMATION_FORM
  QUESTIONNAIRE
  ASSESSMENT
  QUIZ
  PRACTICAL_TASK
  TRAINING
  WEBINAR
  EXTERNAL_ACTIVITY
  CAMPAIGN_ACTIVITY
  EVENT_ACTIVITY
  DOCUMENT_SUBMISSION
  LINK_ACTIVITY
  REVIEW_ACTIVITY
  FINAL_ASSESSMENT
}

enum FoundationalDeliveryLocation { CHS EXTERNAL HYBRID }
enum FoundationalCompletionMethod { AUTO MANUAL EVIDENCE EXTERNAL_INTEGRATION }
enum FoundationalVerificationMethod {
  AUTO
  ADMIN
  ACCOUNT_MANAGER
  AGENT
  EVIDENCE
  EXTERNAL_INTEGRATION
}

enum FoundationalQuestionType {
  SHORT_TEXT
  LONG_TEXT
  SINGLE_CHOICE
  MULTI_CHOICE
  YES_NO
  DROPDOWN
  DATE
  NUMBER
  FILE_UPLOAD
  URL
  RATING
  CONDITIONAL_CHOICE
}

enum FoundationalSectionUnlockMode { ALWAYS AFTER_SECTION AFTER_ACTIVITY }

enum FoundationalEnrolmentStatus {
  PENDING_PAYMENT
  ENROLLED
  ACTIVE
  PAUSED
  AWAITING_FINAL_REVIEW
  COMPLETED
  EXPIRED
  WITHDRAWN
  CANCELLED
}

enum FoundationalPaymentStatus { PENDING PAID WAIVED REFUNDED FAILED }

enum FoundationalActivityStatus {
  LOCKED
  AVAILABLE
  IN_PROGRESS
  SUBMITTED
  AWAITING_VERIFICATION
  CHANGES_REQUESTED
  COMPLETED
  REJECTED
  OVERDUE
  EXEMPTED
  CANCELLED
}

enum FoundationalSubmissionStatus { SUBMITTED APPROVED REJECTED CHANGES_REQUESTED }

enum FoundationalVerificationDecision { APPROVED REJECTED CHANGES_REQUESTED }

enum FoundationalProgressionOutcomeType {
  ACCESS_PASS
  MEMBERSHIP
  TRAINING_SUPPORT
  REFER_REVIEW
  FURTHER_DEVELOPMENT
}

enum FoundationalProgressionStatus { GENERATED PENDING_REVIEW APPROVED DISMISSED CONVERTED }

enum FoundationalReviewStatus { PENDING APPROVED CHANGES_REQUESTED REFERRED }

enum TaskAssignmentTargetKind { TRIAL MEMBERSHIP_PLAN ACCESS_PLAN }
```

### 4.3 New Models (Proposed Prisma Schema)

```prisma
// ─── PROGRAMME CONFIGURATION & VERSIONING ─────────────────────────────────────

model FoundationalProgramme {
  id              String                        @id @default(cuid())
  slug            String                        @unique
  name            String
  shortDescription String?                      @map("short_description")
  description     String
  imageUrl        String?                       @map("image_url")
  objectives      Json?                         // string[]
  status          FoundationalProgrammeStatus    @default(DRAFT)
  deliveryMode    FoundationalDeliveryMode      @default(HYBRID) @map("delivery_mode")
  availableFrom   DateTime?                     @map("available_from")
  availableUntil  DateTime?                     @map("available_until")
  ownerAdminId    String?                       @map("owner_admin_id") // User id (loose, display)
  currentVersionId String?                      @unique @map("current_version_id")
  currentVersion  FoundationalProgrammeVersion? @relation("CurrentVersion", fields: [currentVersionId], references: [id], onDelete: SetNull)
  versions        FoundationalProgrammeVersion[] @relation("ProgrammeVersions")
  options         FoundationalProgrammeOption[]
  enrolments      FoundationalEnrolment[]
  createdAt       DateTime                      @default(now()) @map("created_at")
  updatedAt       DateTime                      @updatedAt @map("updated_at")

  @@index([status, availableFrom])
  @@map("foundational_programmes")
}

model FoundationalProgrammeVersion {
  id             String                       @id @default(cuid())
  programmeId    String                       @map("programme_id")
  programme      FoundationalProgramme        @relation("ProgrammeVersions", fields: [programmeId], references: [id], onDelete: Cascade)
  versionNumber  Int                          @map("version_number")
  status         FoundationalVersionStatus    @default(DRAFT)
  // Snapshot of editable settings for this version
  settings       Json?                        // { finalReviewRequired, allowParticipantPause, allowReEnrolment, allowEarlyCompletion, earlyCompletionPolicy, requiresPayment, requiresApproval, invitationOnly, externalEnrolment, conflictPolicy, progressMode, ... }
  publishedAt    DateTime?                    @map("published_at")
  publishedBy    String?                      @map("published_by")
  createdBy       String?                     @map("created_by")
  currentForProgramme FoundationalProgramme?  @relation("CurrentVersion")
  sections       FoundationalSection[]
  activities     FoundationalActivity[]
  progressionRules FoundationalProgressionRule[]
  enrolments     FoundationalEnrolment[]
  createdAt      DateTime                     @default(now()) @map("created_at")
  updatedAt      DateTime                     @updatedAt @map("updated_at")

  @@unique([programmeId, versionNumber])
  @@index([programmeId, status])
  @@map("foundational_programme_versions")
}

model FoundationalProgrammeOption {
  id             String                  @id @default(cuid())
  programmeId    String                  @map("programme_id")
  programme      FoundationalProgramme   @relation(fields: [programmeId], references: [id], onDelete: Cascade)
  name           String                  // e.g. "30 days", "60 days", "90 days"
  durationDays   Int                     @map("duration_days")
  price          Float
  currency       String                  @default("GBP")
  isActive       Boolean                 @default(true) @map("is_active")
  availableFrom  DateTime?               @map("available_from")
  availableUntil DateTime?               @map("available_until")
  sortOrder      Int                     @default(0) @map("sort_order")
  // Per-option rules (all configurable, none hardcoded)
  optionsConfig  Json?                   // { allowEarlyCompletion, extensionsAllowed, maxExtensionDays, expiryBehaviour, earlyCompletionPolicy, ... }
  activities     FoundationalActivityOption[]
  enrolments     FoundationalEnrolment[]
  createdAt      DateTime                @default(now()) @map("created_at")
  updatedAt      DateTime                @updatedAt @map("updated_at")

  @@index([programmeId, isActive])
  @@map("foundational_programme_options")
}

// ─── CONTENT BUILDER ────────────────────────────────────────────────────────

model FoundationalSection {
  id             String                          @id @default(cuid())
  versionId      String                          @map("version_id")
  version        FoundationalProgrammeVersion    @relation(fields: [versionId], references: [id], onDelete: Cascade)
  sectionKey     String                          @map("section_key") // stable key for condition DSL & version cloning
  title          String
  description    String?
  sortOrder      Int                             @default(0) @map("sort_order")
  isMandatory    Boolean                         @default(true) @map("is_mandatory")
  isActive       Boolean                         @default(true) @map("is_active")
  unlockMode     FoundationalSectionUnlockMode   @default(ALWAYS) @map("unlock_mode")
  dependsOnSectionId String?                     @map("depends_on_section_id")
  dependsOnSection   FoundationalSection?        @relation("SectionDependency", fields: [dependsOnSectionId], references: [id], onDelete: SetNull)
  dependents         FoundationalSection[]       @relation("SectionDependency")
  dependsOnActivityId String?                    @map("depends_on_activity_id")
  availabilityRule Json?                         @map("availability_rule") // optional condition DSL over answers/results
  activities     FoundationalActivity[]
  createdAt      DateTime                        @default(now()) @map("created_at")
  updatedAt      DateTime                        @updatedAt @map("updated_at")

  @@unique([versionId, sectionKey])
  @@index([versionId, sortOrder])
  @@map("foundational_sections")
}

model FoundationalActivity {
  id                 String                        @id @default(cuid())
  versionId          String                        @map("version_id")
  version            FoundationalProgrammeVersion  @relation(fields: [versionId], references: [id], onDelete: Cascade)
  sectionId          String                        @map("section_id")
  section            FoundationalSection           @relation(fields: [sectionId], references: [id], onDelete: Cascade)
  activityKey        String                        @map("activity_key") // stable key for condition DSL & version cloning
  title              String
  description        String?
  instructions       String?
  activityType       FoundationalActivityType      @map("activity_type")
  deliveryLocation   FoundationalDeliveryLocation  @default(CHS) @map("delivery_location")
  sortOrder          Int                           @default(0) @map("sort_order")
  isMandatory        Boolean                       @default(true) @map("is_mandatory")
  isActive           Boolean                       @default(true) @map("is_active")
  dueOffsetDays      Int?                          @map("due_offset_days") // relative to enrolment start
  estimatedMinutes   Int?                          @map("estimated_minutes")
  allowLateSubmission Boolean                        @default(true) @map("allow_late_submission")
  points             Int                           @default(0)
  affectsProgression Boolean                        @default(false) @map("affects_progression")
  completionMethod   FoundationalCompletionMethod  @default(MANUAL) @map("completion_method")
  verificationMethod FoundationalVerificationMethod @default(ADMIN) @map("verification_method")
  requiresReview     Boolean                       @default(false) @map("requires_review")
  config             Json?                         // type-specific: externalUrl, externalPlatform, instructions, evidenceRequired, quizMinScore, passCriteria, etc.
  availabilityRule   Json?                         @map("availability_rule") // condition DSL for conditional activity
  assessmentConfig   Json?                         @map("assessment_config") // scoring categories/weights/result bands
  options            FoundationalActivityOption[]
  questions          FoundationalActivityQuestion[]
  updatedAt          DateTime                      @updatedAt @map("updated_at")
  createdAt          DateTime                      @default(now()) @map("created_at")
  enrolmentActivities FoundationalEnrolmentActivity[]

  @@unique([versionId, activityKey])
  @@index([versionId, sectionId, sortOrder])
  @@index([activityType])
  @@map("foundational_activities")
}

// Restrict an activity to specific participation options (optional). No rows = available for all options.
model FoundationalActivityOption {
  id          String                       @id @default(cuid())
  activityId  String                       @map("activity_id")
  activity    FoundationalActivity         @relation(fields: [activityId], references: [id], onDelete: Cascade)
  optionId    String                       @map("option_id")
  option      FoundationalProgrammeOption  @relation(fields: [optionId], references: [id], onDelete: Cascade)

  @@unique([activityId, optionId])
  @@map("foundational_activity_options")
}

model FoundationalActivityQuestion {
  id           String                     @id @default(cuid())
  activityId   String                     @map("activity_id")
  activity     FoundationalActivity       @relation(fields: [activityId], references: [id], onDelete: Cascade)
  sortOrder    Int                        @default(0) @map("sort_order")
  questionKey  String                     @map("question_key") // stable key for answers/rules (e.g. q_website)
  label        String
  helpText     String?                    @map("help_text")
  placeholder  String?
  questionType FoundationalQuestionType   @map("question_type")
  isRequired   Boolean                    @default(true) @map("is_required")
  validation   Json?                      // { minLength, maxLength, min, max, pattern, maxFiles, allowedMime, allowedExtensions }
  scoring      Json?                      // { category, score, weight } or per-option scores in options
  options      FoundationalQuestionOption[]
  conditions   FoundationalQuestionCondition[] @relation("TargetQuestionConditions")
  sourceConditions FoundationalQuestionCondition[] @relation("SourceQuestionConditions")
  createdAt    DateTime                   @default(now()) @map("created_at")
  updatedAt    DateTime                   @updatedAt @map("updated_at")

  @@unique([activityId, questionKey])
  @@index([activityId, sortOrder])
  @@map("foundational_activity_questions")
}

model FoundationalQuestionOption {
  id         String                     @id @default(cuid())
  questionId String                     @map("question_id")
  question   FoundationalActivityQuestion @relation(fields: [questionId], references: [id], onDelete: Cascade)
  label      String
  value      String
  sortOrder  Int                        @default(0) @map("sort_order")
  score      Float?                     // optional scoring contribution
  metadata   Json?

  @@unique([questionId, value])
  @@map("foundational_question_options")
}

// Conditional follow-ups. Evaluated server-side for visibility and validation.
// Effect: SHOW / HIDE target question; REQUIRE target question. Conditions support
// all/any groups recursively; operator values: eq, neq, gt, gte, lt, lte, includes, includes_any, includes_all, exists, not_exists, in.
model FoundationalQuestionCondition {
  id              String                     @id @default(cuid())
  questionId      String                     @map("question_id") // the target question whose visibility is controlled
  question        FoundationalActivityQuestion @relation("TargetQuestionConditions", fields: [questionId], references: [id], onDelete: Cascade)
  sourceQuestionId String?                   @map("source_question_id")
  sourceQuestion   FoundationalActivityQuestion? @relation("SourceQuestionConditions", fields: [sourceQuestionId], references: [id], onDelete: Cascade)
  logic           Json                       // structured condition group (see §4.6)
  effect          String                     @default("SHOW") // SHOW | HIDE | REQUIRE

  @@index([questionId])
  @@map("foundational_question_conditions")
}

model FoundationalProgressionRule {
  id              String                         @id @default(cuid())
  versionId       String                         @map("version_id")
  version         FoundationalProgrammeVersion   @relation(fields: [versionId], references: [id], onDelete: Cascade)
  name            String
  description     String?
  priority        Int                            @default(0)
  isActive        Boolean                        @default(true) @map("is_active")
  conditions      Json                           // condition DSL (IF)
  outcomeType     FoundationalProgressionOutcomeType @map("outcome_type")
  // Reference existing commerce records — NEVER duplicate them.
  targetAccessPlanId     String?                 @map("target_access_plan_id")
  targetAccessPlan       AccessPlan?             @relation(fields: [targetAccessPlanId], references: [id], onDelete: SetNull)
  targetMembershipPlanId String?                 @map("target_membership_plan_id")
  targetMembershipPlan   MembershipPlan?         @relation(fields: [targetMembershipPlanId], references: [id], onDelete: SetNull)
  targetMembershipPlanTier PlanTier?             @map("target_membership_plan_tier")
  targetMembershipDurationDays Int?               @map("target_membership_duration_days")
  recommendationMessage  String?                 @map("recommendation_message")
  requiresApproval Boolean                       @default(false) @map("requires_approval")
  config          Json?
  results         FoundationalProgressionResult[]
  createdAt       DateTime                       @default(now()) @map("created_at")
  updatedAt       DateTime                       @updatedAt @map("updated_at")

  @@index([versionId, isActive, priority])
  @@map("foundational_progression_rules")
}
```

*(In the model above, add the reverse relations on `AccessPlan` and `MembershipPlan`: `foundationalProgressionRules FoundationalProgressionRule[]`; add the reverse relation for `FoundationalActivityQuestion.sourceQuestion` named `SourceQuestionConditions`. Also `FoundationalSection.dependsOnActivityId` is intentionally a loose string (resolved in the same version) to avoid a circular Prisma relation during builder drafts.)*

```prisma
// ─── PARTICIPATION (ENROLMENT & ACTIVITIES) ─────────────────────────────────

model FoundationalEnrolment {
  id                    String                        @id @default(cuid())
  businessId            String                        @map("business_id")
  business              BusinessProfile               @relation(fields: [businessId], references: [id], onDelete: Restrict)
  userId                String?                       @map("user_id") // owner user snapshot for quick checks
  programmeId           String                        @map("programme_id")
  programme             FoundationalProgramme         @relation(fields: [programmeId], references: [id], onDelete: Restrict)
  programmeVersionId    String                        @map("programme_version_id")
  programmeVersion      FoundationalProgrammeVersion  @relation(fields: [programmeVersionId], references: [id], onDelete: Restrict)
  optionId              String                        @map("option_id")
  option                FoundationalProgrammeOption   @relation(fields: [optionId], references: [id], onDelete: Restrict)
  // Snapshots at enrolment (immutable history even if option price/name changes)
  programmeName         String                        @map("programme_name")
  programmeVersionNumber Int                          @map("programme_version_number")
  optionName            String                        @map("option_name")
  durationDays          Int                           @map("duration_days")
  price                 Float
  currency              String                        @default("GBP")
  paymentStatus         FoundationalPaymentStatus     @default(PENDING) @map("payment_status")
  status                FoundationalEnrolmentStatus   @default(PENDING_PAYMENT)
  provider              String?
  providerPaymentId     String?                       @unique @map("provider_payment_id")
  idempotencyKey        String?                       @unique @map("idempotency_key")
  entrySource           String?                       @map("entry_source") // direct, pricing, campaign, agent, invite...
  enrolledAt            DateTime?                     @map("enrolled_at")
  startsAt              DateTime?                     @map("starts_at")
  endsAt                DateTime?                     @map("ends_at")
  completedAt           DateTime?                     @map("completed_at")
  earlyCompletion       Boolean                       @default(false) @map("early_completion")
  earlyCompletionAt     DateTime?                     @map("early_completion_at")
  pausedAt              DateTime?                     @map("paused_at")
  pausedSeconds         Int                           @default(0) @map("paused_seconds")
  extendedByDays        Int                           @default(0) @map("extended_by_days")
  withdrawnAt           DateTime?                     @map("withdrawn_at")
  finalReviewRequired   Boolean                       @default(true) @map("final_review_required")
  finalReviewStatus     FoundationalReviewStatus?     @map("final_review_status")
  // Cached backend-computed progress (recalculated transactionally)
  progressPercent       Int                           @default(0) @map("progress_percent")
  mandatoryTotal        Int                           @default(0) @map("mandatory_total")
  mandatoryCompleted    Int                           @default(0) @map("mandatory_completed")
  activitiesCompleted   Int                           @default(0) @map("activities_completed")
  lastProgressAt        DateTime?                     @map("last_progress_at")
  metadata              Json?
  activities            FoundationalEnrolmentActivity[]
  submissions           FoundationalActivitySubmission[]
  verificationRecords   FoundationalActivityVerification[]
  assessmentResults     FoundationalAssessmentResult[]
  progressionResults    FoundationalProgressionResult[]
  reviews               FoundationalReview[]
  staffAssignments      FoundationalStaffAssignment[]
  externalEvents        FoundationalExternalEvent[]
  statusEvents          FoundationalActivityStatusEvent[]
  createdAt             DateTime                      @default(now()) @map("created_at")
  updatedAt             DateTime                      @updatedAt @map("updated_at")

  @@index([businessId, status])
  @@index([programmeId, status])
  @@index([endsAt, status])
  @@index([paymentStatus])
  @@map("foundational_enrolments")
}

model FoundationalEnrolmentActivity {
  id              String                        @id @default(cuid())
  enrolmentId     String                        @map("enrolment_id")
  enrolment       FoundationalEnrolment         @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  activityId      String                        @map("activity_id")
  activity        FoundationalActivity          @relation(fields: [activityId], references: [id], onDelete: Restrict)
  status          FoundationalActivityStatus    @default(LOCKED)
  dueAt           DateTime?                     @map("due_at")
  startedAt       DateTime?                     @map("started_at")
  submittedAt     DateTime?                     @map("submitted_at")
  completedAt     DateTime?                     @map("completed_at")
  verifiedAt      DateTime?                     @map("verified_at")
  verifiedByUserId String?                      @map("verified_by_user_id")
  exemptedByUserId String?                      @map("exempted_by_user_id")
  exemptReason    String?                       @map("exempt_reason")
  cancelledReason String?                       @map("cancelled_reason")
  draftAnswers    Json?                         @map("draft_answers") // { [questionKey]: value } saved before submit
  draftSavedAt    DateTime?                     @map("draft_saved_at")
  attemptCount    Int                           @default(0) @map("attempt_count")
  lastSubmissionId String?                      @map("last_submission_id")
  score           Float?
  maxScore        Float?                        @map("max_score")
  updatedAt       DateTime                      @updatedAt @map("updated_at")
  createdAt       DateTime                      @default(now()) @map("created_at")
  submissions     FoundationalActivitySubmission[]
  statusEvents    FoundationalActivityStatusEvent[]

  @@unique([enrolmentId, activityId])
  @@index([enrolmentId, status])
  @@index([status, dueAt])
  @@map("foundational_enrolment_activities")
}

model FoundationalActivityStatusEvent {
  id                  String                        @id @default(cuid())
  enrolmentId         String                        @map("enrolment_id")
  enrolment           FoundationalEnrolment         @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  enrolmentActivityId String?                       @map("enrolment_activity_id")
  enrolmentActivity   FoundationalEnrolmentActivity? @relation(fields: [enrolmentActivityId], references: [id], onDelete: Cascade)
  fromStatus          String                        @map("from_status")
  toStatus            String                        @map("to_status")
  actorUserId         String?                       @map("actor_user_id")
  actorRole           String?                       @map("actor_role")
  reason              String?
  metadata            Json?
  createdAt           DateTime                      @default(now()) @map("created_at")

  @@index([enrolmentId, createdAt])
  @@index([enrolmentActivityId, createdAt])
  @@map("foundational_activity_status_events")
}

// Each submit/revision creates an immutable submission row. Answers are stored
// as a keyed object validated against the pinned version's question definitions.
model FoundationalActivitySubmission {
  id                     String                        @id @default(cuid())
  enrolmentId            String                        @map("enrolment_id")
  enrolment              FoundationalEnrolment         @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  enrolmentActivityId    String                        @map("enrolment_activity_id")
  enrolmentActivity      FoundationalEnrolmentActivity @relation(fields: [enrolmentActivityId], references: [id], onDelete: Cascade)
  attemptNumber          Int                           @map("attempt_number")
  status                 FoundationalSubmissionStatus  @default(SUBMITTED)
  answers                Json?                         // { questionKey: value }
  evidenceUrls           String[]                      @map("evidence_urls")
  attachmentsMeta        Json?                         @map("attachments_meta") // [{ url, name, mime, size, uploadedAt }]
  textResponse           String?                       @map("text_response")
  externalReference      String?                       @map("external_reference")
  submittedByUserId      String?                       @map("submitted_by_user_id")
  submittedAt            DateTime                      @default(now()) @map("submitted_at")
  reviewedByUserId       String?                       @map("reviewed_by_user_id")
  reviewedAt             DateTime?                     @map("reviewed_at")
  reviewerNotes          String?                       @map("reviewer_notes")
  score                  Float?
  metadata               Json?
  createdAt              DateTime                      @default(now()) @map("created_at")

  @@unique([enrolmentActivityId, attemptNumber])
  @@index([enrolmentId, status])
  @@index([status, submittedAt])
  @@map("foundational_activity_submissions")
}

// Verification decisions are separate from submissions (audit trail; multiple attempts).
model FoundationalActivityVerification {
  id                     String                           @id @default(cuid())
  enrolmentId            String                           @map("enrolment_id")
  enrolment              FoundationalEnrolment            @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  enrolmentActivityId    String                           @map("enrolment_activity_id")
  submissionId           String?                          @map("submission_id")
  verificationMethod     FoundationalVerificationMethod   @map("verification_method")
  decision               FoundationalVerificationDecision @map("decision")
  verifierUserId         String?                          @map("verifier_user_id")
  verifierRole           String?                          @map("verifier_role")
  notes                  String?
  evidenceUrls           String[]                         @default([]) @map("evidence_urls")
  externalReference      String?                          @map("external_reference")
  metadata               Json?
  createdAt              DateTime                         @default(now()) @map("created_at")

  @@index([enrolmentActivityId, createdAt])
  @@index([enrolmentId])
  @@map("foundational_activity_verifications")
}

// External launches + provider events. Clicking a link creates a Launch row only.
model FoundationalExternalEvent {
  id                     String                @id @default(cuid())
  enrolmentId            String                @map("enrolment_id")
  enrolment              FoundationalEnrolment @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  enrolmentActivityId    String?               @map("enrolment_activity_id")
  eventType              String                @map("event_type") // LAUNCH | WEBHOOK_COMPLETION | PROVIDER_EVENT
  provider               String?
  providerEventId        String?               @map("provider_event_id")
  launchRef              String?               @unique @map("launch_ref")
  externalActivityRef    String?               @map("external_activity_ref")
  payload                Json?
  verified               Boolean               @default(false)
  createdAt              DateTime              @default(now()) @map("created_at")

  @@unique([provider, providerEventId])
  @@index([enrolmentId, eventType])
  @@index([launchRef])
  @@map("foundational_external_events")
}

// ─── ASSESSMENT, PROGRESSION & REVIEW ───────────────────────────────────────

model FoundationalAssessmentResult {
  id                String                @id @default(cuid())
  enrolmentId       String                @map("enrolment_id")
  enrolment         FoundationalEnrolment @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  activityId        String                @map("activity_id")
  submissionId      String?               @map("submission_id")
  totalScore        Float?                @map("total_score")
  maxScore          Float?                @map("max_score")
  categoriesJson    Json?                 @map("categories_json") // { [category]: { score, max, percent, band } }
  resultCategory    String?               @map("result_category")
  computedAt        DateTime              @default(now()) @map("computed_at")

  @@index([enrolmentId, activityId])
  @@map("foundational_assessment_results")
}

model FoundationalProgressionResult {
  id                     String                              @id @default(cuid())
  enrolmentId            String                              @map("enrolment_id")
  enrolment              FoundationalEnrolment               @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  ruleId                 String?                             @map("rule_id")
  rule                   FoundationalProgressionRule?        @relation(fields: [ruleId], references: [id], onDelete: SetNull)
  outcomeType            FoundationalProgressionOutcomeType  @map("outcome_type")
  targetAccessPlanId     String?                             @map("target_access_plan_id")
  targetMembershipPlanId String?                             @map("target_membership_plan_id")
  targetMembershipPlanTier PlanTier?                         @map("target_membership_plan_tier")
  message                String?
  isPrimary              Boolean                             @default(false) @map("is_primary")
  priority               Int                                 @default(0)
  status                 FoundationalProgressionStatus       @default(GENERATED)
  requiresApproval       Boolean                             @default(false) @map("requires_approval")
  approvedByUserId       String?                             @map("approved_by_user_id")
  approvedAt             DateTime?                           @map("approved_at")
  conversionReference    String?                             @map("conversion_reference") // accessPurchaseId / billingTransactionId later
  metadata               Json?
  createdAt              DateTime                            @default(now()) @map("created_at")
  updatedAt              DateTime                            @updatedAt @map("updated_at")

  @@index([enrolmentId, status])
  @@map("foundational_progression_results")
}

model FoundationalReview {
  id              String                   @id @default(cuid())
  enrolmentId     String                   @map("enrolment_id")
  enrolment       FoundationalEnrolment    @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  reviewType      String                   @map("review_type") // FINAL | INTERIM
  status          FoundationalReviewStatus @default(PENDING)
  reviewerUserId  String?                  @map("reviewer_user_id")
  notes           String?
  requestedChanges String?                 @map("requested_changes")
  decidedAt       DateTime?                @map("decided_at")
  createdAt       DateTime                 @default(now()) @map("created_at")
  updatedAt       DateTime                 @updatedAt @map("updated_at")

  @@index([enrolmentId, reviewType])
  @@map("foundational_reviews")
}

model FoundationalStaffAssignment {
  id             String                @id @default(cuid())
  enrolmentId    String                @map("enrolment_id")
  enrolment      FoundationalEnrolment @relation(fields: [enrolmentId], references: [id], onDelete: Cascade)
  staffUserId    String                @map("staff_user_id")
  staffRole      String                @map("staff_role") // ACCOUNT_MANAGER | AGENT | CONSULTANT | ADMIN
  canView        Boolean               @default(true) @map("can_view")
  canVerify      Boolean               @default(false) @map("can_verify")
  canUploadEvidence Boolean            @default(false) @map("can_upload_evidence")
  canAddNotes    Boolean               @default(true) @map("can_add_notes")
  assignedByUserId String?             @map("assigned_by_user_id")
  assignedAt     DateTime              @default(now()) @map("assigned_at")

  @@unique([enrolmentId, staffUserId])
  @@index([staffUserId])
  @@map("foundational_staff_assignments")
}

// ─── STANDARD TASK ENGINE TARGETING (ADDITIVE) ──────────────────────────────

model TaskAssignmentTarget {
  id                String                     @id @default(cuid())
  taskId            String                     @map("task_id")
  task              TaskDefinition             @relation(fields: [taskId], references: [id], onDelete: Cascade)
  kind              TaskAssignmentTargetKind
  targetKey         String                     @map("target_key") // TRIAL | MEMBERSHIP:<planId> | MEMBERSHIP:<planId>:<tier> | ACCESS:<planId>
  membershipPlanId  String?                    @map("membership_plan_id")
  membershipPlan    MembershipPlan?            @relation(fields: [membershipPlanId], references: [id], onDelete: Restrict)
  membershipPlanTier PlanTier?                 @map("membership_plan_tier")
  accessPlanId      String?                    @map("access_plan_id")
  accessPlan        AccessPlan?                @relation(fields: [accessPlanId], references: [id], onDelete: Restrict)
  createdAt         DateTime                   @default(now()) @map("created_at")

  @@unique([taskId, targetKey])
  @@index([taskId])
  @@index([membershipPlanId])
  @@index([accessPlanId])
  @@map("task_assignment_targets")
}
```

> **Reverse relations to add on existing models:** `MembershipPlan.taskAssignmentTargets TaskAssignmentTarget[]`, `AccessPlan.taskAssignmentTargets TaskAssignmentTarget[]`, `MembershipPlan.foundationalProgressionRules FoundationalProgressionRule[]`, `AccessPlan.foundationalProgressionRules FoundationalProgressionRule[]`. `onDelete: Restrict` on `TaskAssignmentTarget` prevents silently converting a targeted task back to legacy scope when a plan is deleted; plans should be archived (`archived=true`) rather than hard-deleted while referenced.

### 4.4 Important Constraints & Indexes

- One business may hold multiple enrolments over time, but **only one active enrolment per business per programme** (`status IN (ENROLLED, ACTIVE, PAUSED, AWAITING_FINAL_REVIEW, PENDING_PAYMENT)`); enforce inside a transaction using `SELECT … FOR UPDATE` or a PostgreSQL partial unique index added via raw SQL migration:
  ```sql
  CREATE UNIQUE INDEX foundational_enrolments_one_live_per_business
    ON foundational_enrolments (business_id, programme_id)
    WHERE status IN ('PENDING_PAYMENT','ENROLLED','ACTIVE','PAUSED','AWAITING_FINAL_REVIEW');
  ```
- `providerPaymentId` unique on enrolment and in `BillingTransaction` gives double-confirm idempotency.
- All content/version rows use `onDelete: Restrict` from enrolments to versions/activities so history cannot break if an admin deletes a draft; published versions are archived, never deleted.
- `TaskAssignmentTarget.targetKey` avoids nullable-unique ambiguity.
- Store all timestamps UTC; compute due dates as `enrolment.startsAt + dueOffsetDays`; display locale dates client-side.

### 4.5 Versioning & Content Editing Rules

1. A programme always has a **working draft** version created from a copy of the current published version (or blank).
2. Admin edits (sections, activities, questions, rules, settings) only touch `DRAFT` versions. Published versions are read-only in the API.
3. `POST …/publish` validates (required fields, unique keys, sane rules, referenced plans still exist), then:
   - sets previous published version `ARCHIVED` (still readable by existing enrolments),
   - sets draft `PUBLISHED` + `publishedAt/publishedBy`,
   - updates `programme.currentVersionId`.
4. Enrolments pin `programmeVersionId`; new enrolments use the programme’s current published version at payment/activation time. Old enrolments keep their v1 sections/questions/rules forever.
5. Optional future admin action “Migrate enrolments to vN” is explicitly out of v1 scope; document as Phase 2.

### 4.6 Conditional Logic & Rule DSL (JSON)

Used in `FoundationalQuestionCondition.logic`, `availabilityRule`, `FoundationalProgressionRule.conditions`. Evaluated by `FoundationalConditionService` in pure TypeScript with unit tests.

**Shape:**

```json
{
  "all": [
    { "fact": "answer.website_has_site", "op": "eq", "value": true },
    {
      "any": [
        { "fact": "answer.needs_support", "op": "includes_any", "value": ["marketing", "visibility"] },
        { "fact": "assessment.online_presence", "op": "gte", "value": 5 }
      ]
    }
  ]
}
```

**Supported facts:** `answer.<questionKey>` (from current activity or any completed activity on the enrolment — question keys are unique within the pinned version via `@@unique([activityId, questionKey])`; for cross-activity references, qualify `answer.<activityKey>.<questionKey>` and enforce unique activity keys in validation), `assessment.<category>`, `assessment.total`, `enrolment.optionDurationDays`, `activity.<activityKey>.completed`, `section.<sectionKey>.completed`, `profile.<field>` (safe read-only subset e.g. `sectorId`, `postcodePresent`).

**Operators:** `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `includes`, `includes_any`, `includes_all`, `exists`, `not_exists`, `in`. Groups: `all`, `any`, `not`.

**Effects:** question conditions = `SHOW` (show when true; hidden questions are not validated/required), `HIDE`, `REQUIRE`. Activity `availabilityRule` true → unlocks when section/open prerequisites met. Section conditions use same DSL.

**Progression rules:** evaluate after required assessments/final assessment are completed and on manual admin re-run. Sort matching rules by `priority ASC, createdAt ASC`; collect all matches; apply `settings.conflictPolicy`:
- `SHOW_ALL` (default): all matches shown, first = primary.
- `PRIMARY_ONLY`: first match only.
- `REFER_REVIEW`: if matches contain conflicting outcome types (e.g. ACCESS_PASS vs MEMBERSHIP), create one `REFER_REVIEW` result marked pending review instead of auto-recommending.

### 4.7 Migration, Backfill & Rollback

- **Migration name:** `20261227..._add_foundational_access_programme` (single additive migration; generate with `npx prisma migrate dev --name add_foundational_access_programme`, review SQL before merge).
- Operations:
  1. Create new enums/tables/indexes; add nullable columns to `business_profiles`; create `task_assignment_targets`.
  2. Backfill SQL: `UPDATE business_profiles SET profile_setup_completed_at = created_at, onboarding_state = 'DASHBOARD' WHERE profile_setup_completed_at IS NULL;`
  3. Optional partial unique index (raw SQL appended in same migration).
  4. Seed canonical programme draft/published + options only in staging/seed (not production migration).
- **Rollback:** feature flags off + UI hidden; additive tables can stay harmlessly. If schema rollback is required, migration is reversible by dropping new tables/columns only after confirming no data dependency — never delete in production without backup; prefer forward-fix migration.
- Existing rows untouched except backfill; existing endpoints unchanged at this step.

---

## 5. Detailed Functional Specifications

### 5.1 Account-First Registration & Progressive Onboarding

**Plain English:** “You sign up with Google or email + code + password. That’s it. Now choose how you want to join. Pay/activate. Then tell us your business name, postcode and sector (logo optional). Until you do, the dashboard is blurred/locked, but nothing you did is lost.”

#### 5.1.1 Onboarding Stage Machine

Stored/computed by `OnboardingService.getState(userId)` using `BusinessProfile` + active records:

| Stage | Condition | What user sees | Next action |
|---|---|---|---|
| `ACCOUNT_ONLY` | User exists, shell profile; no `pendingRouteSelection`/`selectedRoute` | Route selection screen (or preselected route payment if intent exists) | Pick route (or continue preselected) |
| `ROUTE_PAYMENT_PENDING` | `pendingRouteSelection` set, activation not confirmed | Route payment/activation step for chosen plan | Pay or activate; resume after return |
| `ROUTE_ACTIVE_SETUP` | Route activated (trial active OR membership/pass active OR foundational enrolment ENROLLED/ACTIVE) but `profileSetupCompletedAt IS NULL` | Locked dashboard + blocking setup dialog/full page | Complete business setup |
| `DASHBOARD` | `profileSetupCompletedAt IS NOT NULL` | Normal route-aware dashboard | Use features/tasks/programme |

Stage derivation is server-side; `onboardingState` column is a cache updated whenever route selection/payment/setup changes. Returning users resume at the earliest incomplete step; paying again is impossible because active records are detected first.

#### 5.1.2 Account Creation Endpoints Changes

**New:** `POST /api/v1/auth/register/account`

- DTO fields: `email` (required), `password` (required, existing password rules), `confirmPassword?`, `firstName?`, `lastName?`, `phone?`, `emailVerificationToken` (required unless we accept `otpCode` — recommended: accept signed short-lived token or `otpCode`), `role` fixed/default BUSINESS (endpoint specific to business account-first; customer/affiliate flows unchanged), `intent` optional `{ route?, membershipPlanId?, membershipTier?, billing?, paymentPlan?, accessPlanId?, programmeId?, optionId? }`, `referredByCode?`, `localAffiliateTrackingCode?`, `affiliateInvite?`.
- Behaviour in transaction:
  1. Validate email uniqueness (same conflict mapping as `registerBusiness`; handle soft-deleted email conflict).
  2. Verify OTP proof (`emailVerificationToken` or consume `otpCode` atomically).
  3. Create `User` (role BUSINESS, hashed password, referral code logic) + **shell `BusinessProfile`**:
     - `businessName`: derived safe placeholder (reuse `deriveBusinessName` fallback logic; e.g. name or email local-part),
     - `businessType: 'pending'`, `country: 'United Kingdom'`, `phone: phone ?? ''`, `email`,
     - `postcode: null`, `sectorId: null`, `profileSetupCompletedAt: null`, `onboardingState: 'ACCOUNT_ONLY'`,
     - `pendingRouteSelection: intent` if provided, `selectedRoute: intent.route` if provided,
  4. Create `Wallet` (existing pattern).
  5. Apply affiliate invite/referral attribution if present (reuse existing helpers, but do **not** mark onboarding complete until setup).
  6. Issue tokens via existing `login(newUser)` path; include `onboardingState` in response.
- **Do not touch `POST /auth/register`** — legacy flow/tests continue using it.

**OTP verification proof:** extend `POST /auth/verify-otp` response to `{ valid: true, emailVerificationToken }` where token is a short-lived (15 min) HMAC-signed token bound to `email` + purpose `BUSINESS_ACCOUNT_REGISTER`. Existing clients reading only `valid` unaffected. `POST /auth/register/account` verifies token signature/expiry and email match. Keep throttles (`5/min`) on send/verify.

**Google OAuth:**

- Extend `GET /auth/google` accepted query/state `mode=register-business` & `route`/`plan` intent parameters (keep existing `mode` values working).
- In `businessService.handleGoogleCallback` (or move this path into auth module behind same callback route):
  - For `mode=register-business` with unknown email, create `User` + shell `BusinessProfile` + `Wallet` using Google names (same shell rules above), rather than returning `NO_ACCOUNT`.
  - For existing business user, just log in and resume onboarding; never trigger Google Business claim/import.
  - Preserve existing customer registration mode and existing login error behaviour for plain login.
  - Redirect target (postMessage / browser) after auth includes serialized auth + next path (`/onboarding/route` or intent payment). Keep HTML callback safe-escaped style existing.
- Existing `/business/google/callback` claim flow stays for legacy onboarding tasks; new flow will later use business-claim task (v1 keeps legacy claim route available).

**`/auth/me` & `login` response additions (backward compatible):**

- Existing fields unchanged (incl. `isOnboarded` kept as `!!businessId` so partner/affiliate hooks don't break).
- Add `onboardingStage`, `profileSetupCompleted` boolean, `selectedRoute`, `pendingRouteSelection` (sanitized ids), `foundationalAccess` summary `{ active, enrolmentId?, status?, endsAt? }`.

#### 5.1.3 Route Selection & Pending State

- `GET /api/v1/onboarding/state` (JWT):
  ```json
  {
    "success": true,
    "data": {
      "stage": "ROUTE_PAYMENT_PENDING",
      "user": { "id": "...", "email": "...", "firstName": "..." },
      "profile": { "businessName": "...", "profileSetupCompleted": false, "setupRequiredFields": ["businessName","postcode","sectorId"] },
      "selectedRoute": "FOUNDATIONAL_ACCESS",
      "pendingSelection": { "route": "FOUNDATIONAL_ACCESS", "programmeId": "...", "optionId": "..." },
      "active": {
        "trial": { "active": false },
        "foundational": null,
        "accessPasses": [],
        "membership": null
      },
      "catalog": {
        "routes": { "trial": { "enabled": true, "durationDays": 14, "verificationRequired": true, "verificationFeeAmount": 1 }, "foundationalProgrammes": [...], "accessPlans": [...], "membershipPlans": [...] }
      }
    }
  }
  ```
- `PUT /api/v1/onboarding/route-selection` (JWT):
  - Body: `{ route: 'FREE_TRIAL' | 'FOUNDATIONAL_ACCESS' | 'PRODUCT_ACCESS_PASS' | 'MEMBERSHIP', membershipPlanId?, membershipTier?, billing?, paymentPlan?, accessPlanId?, programmeId?, optionId? }`.
  - Validates route-specific required IDs against active records (`MembershipPlan` active/not archived, `AccessPlan` active/not archived, `FoundationalProgrammeOption` active/published programme), stores `pendingRouteSelection` + `selectedRoute/At`, sets stage accordingly. Reject switching while a paid activation is already active? Allow adding another route only after setup? Keep simple: while `ROUTE_PAYMENT_PENDING` allow changing selection (overwrites pending). Once activated, new purchases go through existing purchase pages/checkout, not this onboarding endpoint.
  - Response returns state.
- Pre-registration intent capture:
  - Public pricing/foundational pages navigate to register with query params e.g. `/getstarted/business?route=FOUNDATIONAL_ACCESS&programmeId=…&optionId=…`; persist in sessionStorage/localStorage as existing referral persistence does (`lib/referral.ts` pattern), attach to register/Google OAuth state. Server validates IDs at selection/payment time; if invalid/expired, show selection again with message.
  - Never trust client price: payment endpoints re-read price/config server-side.

#### 5.1.4 Business Setup Gate

- **Required fields to complete setup:** business name, UK postcode (resolved to geography if possible), sector (and category if catalogue requires; follow docs: name, postcode, sector required; logo/cover/description/opening hours/products later/optional). Keep `businessName` placeholder detection: shell placeholder must be replaced by a user-entered value (server validator rejects unchanged placeholder? Simpler: shell creation sets `profileSetupCompletedAt=null`; setup requires non-empty businessName; user can theoretically enter same string, acceptable).
- **Optional at setup:** logo (`logoUrl`) and cover banner (`bannerUrl`, already on `BusinessProfile` — reuse existing upload + crop components), plus description/hours/socials later via profile or assigned tasks.
- **Endpoints:**
  - `PUT /api/v1/onboarding/setup` (JWT, partial allowed): body `{ businessName?, postcode?, sectorId?, categoryId?, subCategoryId?, logoUrl?, bannerUrl? }`. Saves supplied fields, validates UK postcode format & resolves via `LocationAssignmentService` (if geocoder outage: store valid-format postcode raw, keep `locationAssignedAt` null and flag `locationPending`; do not lose progress; retry on next save/background). Resolves sector/category names like existing `BusinessService.updateProfile`. When all required fields valid (name + postcode + sector + resolved location optional pending?), set `profileSetupCompletedAt = now()`, `onboardingState = 'DASHBOARD'`, assign location hierarchy via `assignBusiness` (reuse logic), return updated state.
  - `GET /api/v1/onboarding/setup` (or state) returns partial form + missing fields.
  - Reuse upload endpoint for logo; client sends `logoUrl`.
- **UX decision:** locked dashboard renders the normal shell with a blocking, polished setup dialog/steps (`BusinessSetupGate`) over blurred content; a full-page route `/onboarding/setup` is fallback/mobile-friendly and resumable. Dialog asks one question at a time (name → postcode → sector → optional logo → done). After done, refresh profile/state, unlock dashboard; name/logo populate header immediately.
- **Compatibility:** `profileSetupCompletedAt` backfilled for all existing rows → no existing business sees gate. New users with legacy flow (flag off) also get `profileSetupCompletedAt` set at registration? Set it only when account-first flow creates shell; legacy `registerBusiness` can set `profileSetupCompletedAt = now()` (it already collected required info) to avoid lock.
- **Where setup data goes:** update existing `BusinessProfile` columns (`businessName`, `postcode`, `sectorId`, etc.) and call existing location assignment; no duplicate profile table.

#### 5.1.5 Dashboard Access Gate Changes (Careful, Regression-Safe)

In `Dashboard.tsx` (and mirrored server-side checks where relevant):

- Add `/foundational-programme/me` query (or use `profile`/state). Compute `hasActiveFoundationalEnrolment = enrolment.status in [ENROLLED, ACTIVE, AWAITING_FINAL_REVIEW]` and not expired.
- `hasDashboardAccess = hasActiveMembership || isTrialActive || hasActiveAccessPass || hasActiveFoundationalEnrolment` (keep existing conditions unchanged first).
- `isUnverified` blocking modal: add `&& !hasActiveFoundationalEnrolment && !hasActiveAccessPass` so neither a paying foundational participant nor a brand-new account-first Product Access Pass buyer is asked for the £1 trial verification fee. (Trial-only users still see it exactly as today.)
- **Guard when `verificationRequired === false`:** Today in `Dashboard.tsx` and `TaskService.resolveUserAccess`, turning `verificationRequired` off grants a free trial starting from `profile.createdAt`. Under account-first onboarding, a shell profile is created *before* route selection (`selectedRoute === null`, `profileSetupCompletedAt === null`). Both `Dashboard.tsx` and `ProgrammeAccessEligibilityService` MUST restrict automatic no-verification free trials to: (a) legacy backfilled profiles (`selectedRoute === null && profileSetupCompletedAt !== null`), or (b) account-first profiles that explicitly selected `selectedRoute === 'FREE_TRIAL'`. Otherwise an `ACCOUNT_ONLY` or abandoned-payment user would accidentally receive an active Free Trial!
- Product tabs remain locked for foundational-only users: all existing checks stay; add lock-state messaging on product tabs/pages ("Available with a Product Access Pass or Membership") and restrict accessible tabs for foundational-only users to: `overview` (rendered as foundational overview), `foundational` (programme), `business-profile`, `settings`, `notifications`, `support`, plus purchase pages (`memberships`, `access-passes`) so they can upgrade. Do not expose other data by merely hiding nav — backend endpoints already rely on ownership/entitlements; keep product APIs entitlement-guarded as today.
- Expired access gate must not appear for active foundational enrolment; when foundational expires and nothing else is active, show normal expired gate plus a link to re-enrol / view outcome history (`/dashboard/foundational` remains reachable read-only via a dedicated `EXPIRED_ACCESS_ALLOWED_TABS` exception or always-allowed read-only historical view).
- Setup gate (`profileSetupCompletedAt == null`) renders `BusinessSetupGate` over the dashboard; while incomplete, business cannot reach product/programme pages except setup/support/logout. Payment already happened, so setup is not behind paywall again.

#### 5.1.6 Google Business Claim & Business Nomination Workflow (Post-Registration)

From the 24 Dec meeting (transcript 02:10:42–02:13:14) and onboarding spec, two workflows move cleanly *out* of initial account registration:

1. **Google Business Profile claiming (task-driven, not registration-coupled):**
   - Google sign-in at registration is authentication only — it never searches, claims, or imports a Google Business Profile.
   - Instead, "Find and verify your business on Google" becomes an onboarding/programme activity (e.g. "Is your business on Google?" → if yes, search by name/location/postcode and claim; if no, follow manual profile questions). Existing Google claim backend routes remain available for that task.
2. **Business nomination & owner reclaiming (follow-on slice / Phase 2+):**
   - An Account Manager, Agent, or existing business/user can search for an unmanaged business and submit a nomination.
   - CHS records the business and nominator, marks the record `AWAITING_OWNER_VERIFICATION`, and sends an invitation to the business owner (where contact email is available and permitted).
   - The owner signs up or logs in via the same account-first flow (Google or email + OTP), reviews the nomination, completes ownership verification, links the business record to their verified account, and proceeds to route selection / setup.
   - Keeping registration account-first ensures nominated owners never hit duplicate business-creation walls; the nomination records/invitation endpoints can ship as an additive follow-on module without altering account-first registration.

### 5.2 Route Activation & Payment Mapping

| Route | Selection validation | Activation/payment path (reused unless noted) | After success |
|---|---|---|---|
| Free Trial | Trial enabled per `ProgrammeSetting` | Existing verification fee endpoints `/payment/verification-fee/stripe|paypal/*`; if `verification_required=false`, trial starts per existing `Dashboard.tsx` logic | Set `pendingRouteSelection=null`, `selectedRoute=FREE_TRIAL`; setup gate → dashboard trial state |
| Foundational Access | Active published programme + active option; validate price server-side | New global payment endpoints mirroring access pass: `POST /payment/foundational/stripe/initiate|confirm`, `/paypal/initiate|capture`, `/wallet`; create `PENDING_PAYMENT` enrolment before provider call, confirm sets PAID + status ENROLLED (auto ACTIVE per settings) + startsAt/endsAt; admin manual grant endpoint | Clear pending; setup gate → foundational dashboard; send enrolment notification |
| Product Access Pass | Active non-archived `AccessPlan` | Existing `/payment/access/{stripe,paypal,wallet}` endpoints untouched; ensure business profile exists (shell created) | Clear pending; setup gate → dashboard with pass entitlements; standard targeted tasks eligible |
| Membership | Active plan + tier + payment option (existing pricing quote logic) | Existing `/payment/{stripe,paypal,wallet}` endpoints untouched | Clear pending; setup gate → dashboard with membership; standard targeted tasks eligible |

**Important:**
- Client selection must never price-checkout; payment initiate services revalidate plan/option/price/coupon server-side (foundational coupons out of v1 unless later added to coupon engine; if coupon passed, reject/ignore consistently — recommend explicitly `NOT_SUPPORTED` v1).
- If user leaves before payment: enrolment stays `PENDING_PAYMENT` with `createdAt`; cleanup marks `CANCELLED` after 24h (if no provider payment started) or reconciliation via provider webhook; re-initiating reuses/replaces pending record idempotently using `idempotencyKey`.
- If provider webhook arrives for unknown/pending enrolment: look up by `providerPaymentId`/metadata `enrolmentId`; verify amount/currency; idempotent confirm; if activation write fails, use outbox/retry (mirror existing `PaymentOutbox` pattern; add `kind='foundational'` supported in existing outbox processing or dedicated handler — must not break existing kinds).
- `BillingTransaction` row created with `description: "Foundational Access Programme — <option name>"`, `provider`, `providerPaymentId`, `metadata: { kind: 'foundational', enrolmentId, programmeId, optionId }`. This gives receipts/refund tooling visibility without touching membership/pass fields.

### 5.3 Admin: Foundational Access Programme Management

Admin navigation (new top-level sidebar item **Foundational Access**, tab id `foundational-programme`):

| Area | Capabilities |
|---|---|
| **Programme Setup** | List programmes (default seeded “Foundational Access Programme”), create/edit programme info (name, short/full description, image URL/upload, objectives, delivery mode CHS/EXTERNAL/HYBRID, availability window, owner admin, status draft/published/paused/archived). Draft save. Publish workflow with version creation. |
| **Options & Pricing** | Dynamic rows per programme: name, durationDays (any positive int, no hardcoded limits), price, currency (GBP), availability dates, active toggle, early completion / extension / expiry settings JSON. Add/edit/reorder/remove. |
| **Sections & Activities** | Content builder on draft version: sections (title, description, order, mandatory, unlock mode/dependency, availability rule, active); activities per section (all 14 types, title/instructions/description, delivery location, mandatory, order, due offset days, estimated minutes, allow late submission, points, affects progression, completion method, verification method, requires review, type-specific config JSON, optional option-restriction multi-select via `FoundationalActivityOption`). Duplicate/reorder/delete. |
| **Questions** | Question editor for form/questionnaire/assessment/quiz/final assessment: 12 types, key, label, help/placeholder, required, validation, scoring/category/weight, options with scores, conditional follow-up conditions using builder UI (source question/operator/value → show/hide/require target). Preview activity as Business will see it. |
| **Completion & Verification Rules** | Per-activity completion/verification settings surfaced clearly; programme-level completion criteria (all mandatory sections/activities, required external verification, final assessment submitted/reviewed, final review toggle); exemption rules; evidence requirements. |
| **Assessment & Progression Rules** | Assessment category/weights/result bands; IF/THEN rule builder: add conditions from answers/assessments/profile facts, choose outcome type, pick from **existing** `AccessPlan` and `MembershipPlan` (+ `PlanTier` optional) records loaded live; priority, recommendation message, requires approval; conflict policy setting. Preview/explain rule in plain English. |
| **Participating Businesses** | Table: business, route (foundational enrolment), option duration, status, progress %, next action, payment status, start/end, assigned AM/agent, recommendations. Filters (option, status, dates, progress, outstanding, awaiting verification, assigned staff, recommended progression, completed/expired). Row opens detail: full programme history, answers/evidence, activity list, staff assignment, timeline/audit, actions (pause/resume/extend/withdraw/complete/assign staff/exempt activity/re-run rules). |
| **Submissions & Reviews** | Verification queue: submitted/awaiting verification with age, activity, business, method; open submission → view answers/evidence → approve / request changes / reject with notes (audited). Exemption dialog with reason. Final review queue. |
| **Reports & Analytics** | Enrolments count, breakdown by option/duration and status, completion rate, average completion days, early-completion count, awaiting verification count/age, overdue count, progression outcome distribution, recommendation→purchase conversion (match later `AccessPurchase`/membership billing within window), export CSV optional. Attach this analytics inside each programme view too (meeting request). |

**Publish validation checks (server):**
- programme has ≥1 active option with duration > 0 & price ≥ 0;
- every active section/activity belongs to version; activity type/delivery/completion combinations valid (e.g. external activity requires URL or clear external instructions; evidence required if completion=EVIDENCE; quiz requires questions + pass score; progression rules reference active existing `AccessPlan`/`MembershipPlan` ids; rule conditions valid DSL; no duplicate question keys per activity; dependencies don’t create cycles);
- returns list of human-readable errors (400).

**Deep-copy versioning:** `POST /admin/foundational-programmes/:id/versions` creates draft copy of content + settings (new rows or nested JSON copy; IDs regenerated where needed but question/activity keys stable via `key` fields if we add them; implementation can add `key String @unique` per version for stable keys); `POST .../versions/:versionId/publish` activates.

### 5.4 Activity Types: Delivery, Completion & Verification Matrix

| Type | Typical delivery | Config fields | Default completion | Default verification |
|---|---|---|---|---|
| Information form | CHS | questions; profile-prefill possible | All required answers valid → auto complete | AUTO |
| Questionnaire | CHS (or external link + evidence) | questions + conditions | Submit → review if required else auto | AUTO or ADMIN/EVIDENCE |
| Assessment | CHS | questions + `assessmentConfig` scoring | Submit + score computed | AUTO/MANUAL per settings |
| Quiz | CHS | questions + min score | Auto if score ≥ pass score; else retry per config | AUTO |
| Practical task | CHS/External | instructions, submission type (text/file/link), evidence | Submit → review | MANUAL/EVIDENCE (reviewer) |
| Training | CHS/External | modules/video/instructions/link, mark complete after acknowledgement/quiz | Acknowledge or quiz | AUTO or review config |
| Webinar | External | external URL/platform/registration instructions, evidence | Submit evidence/attendance → review | EVIDENCE/ADMIN/AM/INTEGRATION |
| External activity | External | URL, external platform, expected action, evidence required, integration config | Evidence/manual/integration | EVIDENCE or manual/INTEGRATION |
| Campaign activity | External/Hybrid | campaign instructions/link/code | Evidence/verification | EVIDENCE/ADMIN |
| Event activity | External | event details/date/location/link | Attendance evidence/manual | ADMIN/AM/AGENT/EVIDENCE |
| Document submission | CHS | upload requirements (mime/size/max) | Upload + review | EVIDENCE/ADMIN |
| Link activity | External | URL + instructions; click logged only | Submit confirmation/evidence (never auto by click) | EVIDENCE/ADMIN |
| Review activity | CHS | statement/target for reviewer; e.g. profile review | Reviewer approves | ADMIN/AM/AGENT |
| Final assessment | CHS | questions + scoring + progression integration | Submit + optional final review | AUTO/MANUAL |

**Completion vs verification rule:** every activity stores `completionMethod` (how completion condition is judged) and `verificationMethod` (who/what confirms it). `requiresReview=true` forces submitted → `AWAITING_VERIFICATION` until approved. Auto activities can transition straight to `COMPLETED` when validator passes (and still write a verification row with method AUTO for audit).

### 5.5 Enrolment & Payment Lifecycle

**Statuses and transitions:**

```
(select + initiate payment)
PENDING_PAYMENT ──payment confirmed/admin grant/waiver──► ENROLLED ──auto/manual activate──► ACTIVE
       │                                                     │                                  │
       ├─ payment failed / expired (cron) ─► CANCELLED        │                                  ├─ pause ─► PAUSED ──resume──► ACTIVE
                                                                 │                                  ├─ final review ─► AWAITING_FINAL_REVIEW ─► COMPLETED
                                                                 │                                  ├─ all required done (no final review) ─► COMPLETED
                                                                 │                                  ├─ end date passed (cron) ─► EXPIRED
                                                                 │                                  └─ admin/user withdraw ─► WITHDRAWN
```

- `ENROLLED` vs `ACTIVE`: create as `ENROLLED` on payment success; activation (auto or admin) sets `ACTIVE` and sets `startsAt = now` (UTC), `endsAt = startsAt + durationDays`, `enrolledAt = now`, materialises `FoundationalEnrolmentActivity` rows for active activities applicable to chosen option (copy version activities; status `LOCKED`/`AVAILABLE` computed), sends enrolment notification. If programme setting requires admin approval, stay `ENROLLED` until approved. Default: auto-activate immediately on payment.
- **Pause:** allowed from ACTIVE/ENROLLED unless completed; sets `PAUSED`, `pausedAt=now`, records event; stops clock: no expiry, no overdue notifications; submission/start blocked with 403 “programme paused” (mirrors `ProgrammeService.assertProgrammeActiveForBusiness`). **Resume:** adds paused duration to `endsAt`, shifts every open activity `dueAt` forward by paused duration, increments `pausedSeconds`, sets ACTIVE.
- **Extend:** admin adds days to `endsAt` (+ optional activity dueAt shift? shift open dueAt by same days only if due dates present; document deterministic rule: shift open activity dueAt by added days when activity has dueAt); increments `extendedByDays`; allowed for ACTIVE/PAUSED/AWAITING_FINAL_REVIEW; audited.
- **Withdraw:** business cannot self-withdraw in v1 unless flag; admin action; sets WITHDRAWN, keeps history; no refund auto.
- **Expiry:** cron sweep marks `ACTIVE`/`ENROLLED` whose `endsAt < now` as `EXPIRED` (paused excluded; if `endsAt` null because not activated, PENDING_PAYMENT cancelled after 24h). History preserved; re-enrolment allowed per `allowReEnrolment`.
- **Complete (early or on time):** completion conditions checked after every activity transition and final review decision. If all required conditions met and final review not required (or approved):
  - set `COMPLETED`, `completedAt=now`; if `now < endsAt`, set `earlyCompletion=true`, `earlyCompletionAt=now`; no automatic refund (record flag for reports/policy); status ENROLLED activities? any remaining optional activities become CANCELLED/LOCKED? Keep optional activities as-is but read-only; send completion + recommendation notification; generate outcome/recommendations if not already generated.
  - If final review required → move to `AWAITING_FINAL_REVIEW`; admin/AM reviews (approve → COMPLETED; request info → back ACTIVE with assigned additional/notes; refer → keep awaiting/notes).
- **Re-enrolment:** same programme/business after EXPIRED/WITHDRAWN/COMPLETED (subject to `allowReEnrolment` and optionally `allowRepeatAfterCompletion`): create new enrolment row pinned to **current** published version/option; old rows/activities retained; unique partial index only blocks concurrent live enrolment.
- **Early completion benefit:** `earlyCompletionPolicy` supports `NONE` (default) | `MANUAL_REVIEW` | future `CREDIT/REFUND` (not implemented in v1; UI text must not promise automatic refunds; admin can manually process via existing payment tools).
- **Timezone:** all differences computed in UTC ms. Purchase date shown local on UI.

### 5.6 Activity Participation & Status Machine

**Activity instance creation:** On activation, for each active activity in pinned version applicable to chosen option (`FoundationalActivityOption` rows empty or includes optionId), create `FoundationalEnrolmentActivity` with status computed:
- section `unlockMode=ALWAYS` → `AVAILABLE`; locked sections → `LOCKED`; activities with `availabilityRule` evaluated against current context (initially may be locked until answers exist).
- `dueAt` = `startsAt + dueOffsetDays` if set (null otherwise = no fixed deadline).
- On any activity completion/exemption/answer change, re-run dependency resolution (`unlockAvailableActivities`) which sets `LOCKED → AVAILABLE` when prerequisites satisfied. Never re-lock an already started/completed activity.

- **Completion-based unlocking (not calendar-day-gated):** Sequential section/activity unlocking is strictly completion-based (completing Activity/Section 1 unlocks 2 immediately), never locked to calendar days. This ensures a 90-day participant can sprint through the programme in 20–30 days if they wish, as required by the meeting (transcript 00:27:47).
- **11-state activity model:** `AVAILABLE` represents unlocked and not yet started (so there is no redundant `NOT_STARTED` vs `AVAILABLE` ambiguity); `LOCKED` represents prerequisites unmet.

**Allowed transitions (enforced in service, each writes `FoundationalActivityStatusEvent`):**

| From | Allowed next | Trigger / rules |
|---|---|---|
| LOCKED | AVAILABLE | Prerequisites met (section/activity/conditions) |
| AVAILABLE | IN_PROGRESS, SUBMITTED, AWAITING_VERIFICATION, COMPLETED, EXEMPTED, CANCELLED | Start/draft (interactive), direct submit, external completion evidence, auto-complete, admin exempt/cancel |
| IN_PROGRESS | SUBMITTED, AWAITING_VERIFICATION, COMPLETED, CHANGES_REQUESTED?, EXEMPTED, CANCELLED | Save draft keeps IN_PROGRESS; submit validates required answers → SUBMITTED (auto path) / AWAITING_VERIFICATION (review path) / COMPLETED (auto pass) |
| SUBMITTED | COMPLETED, AWAITING_VERIFICATION, CHANGES_REQUESTED, REJECTED | Auto validation passes → COMPLETED; needs review → AWAITING_VERIFICATION; admin immediate review |
| AWAITING_VERIFICATION | COMPLETED, CHANGES_REQUESTED, REJECTED | Reviewer approve / request changes / reject (submission status updated + verification row) |
| CHANGES_REQUESTED | IN_PROGRESS, SUBMITTED, AWAITING_VERIFICATION, COMPLETED | Business edits & resubmits (new submission attempt; draft prefilled); reviewer can approve after resubmit |
| REJECTED | IN_PROGRESS, CHANGES_REQUESTED, EXEMPTED, CANCELLED | Admin/reviewer reopens; business resubmission only if activity allows |
| OVERDUE | (same as underlying available/in-progress states) → SUBMITTED/COMPLETED etc. | Flag set by cron when `dueAt < now` and not completed/exempted/cancelled and `allowLateSubmission` true; submission still allowed if true, blocked if false with clear message. OVERDUE is an overlay/reported status; internally track `overdue` derived and status can remain IN_PROGRESS/AVAILABLE — decide implementation: keep status enum OVERDUE and allow completing from it (per docs list it as status); ensure transitions from OVERDUE mirror AVAILABLE/IN_PROGRESS. |
| EXEMPTED | (terminal) | Admin only with mandatory reason; counts as satisfied for mandatory progress |
| CANCELLED | (terminal) | Admin cancel/version restriction − optional activities; not counted |
| COMPLETED | (terminal unless admin reopens? no reopen v1; resubmission not needed) | Counts toward progress; future submission read-only |

**Submissions & attempts:**
- Drafts (`PUT .../draft`) only for CHS interactive types; validates JSON shape lightly; saved to `draftAnswers` + `draftSavedAt`; visible only to business/authorised staff; resumable.
- Submit (`POST .../submit`) in a transaction:
  1. Load activity pinned config + questions, evaluate conditions to determine visible required questions, validate answers (types, required, validation rules, file/url checks), reject with field-level 422/400 errors.
  2. Increment `attemptCount`, create `FoundationalActivitySubmission` with `answers`, `evidenceUrls`, `textResponse`, status SUBMITTED.
  3. If quiz/assessment: compute score (`FoundationalAssessmentService`); if below pass score and retries allowed → stay IN_PROGRESS/CHANGES_REQUESTED with feedback (config `maxAttempts`, default unlimited? set default 3 or configurable); if pass → continue.
  4. Determine next status: `requiresReview` or completionMethod EVIDENCE/MANUAL → `SUBMITTED` then immediately `AWAITING_VERIFICATION` (keep both statuses meaningful: SUBMITTED = received & awaiting automatic validation/queueing; AWAITING_VERIFICATION = needs human/external confirmation; in practice API response returns AWAITING_VERIFICATION for review activities and COMPLETED for auto).
  5. Update `FoundationalEnrolmentActivity` status/timestamps, write status event, call progress recalculation + unlock resolver + completion checker.
- Resubmission: if status CHANGES_REQUESTED/REJECTED and allowed, editing sets IN_PROGRESS; submit creates attempt N+1; old submissions retained.

### 5.7 Progress Engine (Backend-Calculated)

- **Default progress formula** (`settings.progressMode = MANDATORY_WEIGHTED?` default `MANDATORY_COUNT`):
  - Denominator = count of active **mandatory** activities in pinned version applicable to chosen option (including final assessment).
  - Numerator = mandatory activities whose status is `COMPLETED` or `EXEMPTED`.
  - Percent = `Math.round(numerator / denominator * 100)`; 0 if denominator 0.
  - Optional activities shown separately with their own counts; `activitiesCompleted` includes optional completed count for display.
  - **Awaiting verification/submitted/in-progress/locked/overdue/rejected/changes requested do NOT count.**
  - Future configurable modes: `ALL_ACTIVITIES`, `WEIGHTED_POINTS` (weights from `points`/question scoring) — enum/string stored; implement mandatory-count now, structure function for other modes.
- **Section progress:** same formula restricted to section activities; `status = COMPLETED` if all mandatory in section completed/exempted; `IN_PROGRESS` if any started/completed; `LOCKED` if section prerequisites unmet; `NOT_STARTED` otherwise.
- **Persistence:** single pure-ish `recalculateProgress(tx, enrolmentId)` invoked inside every mutation transaction; writes denormalised fields; updates `lastProgressAt`. On read, endpoint returns cached aggregate plus per-section/per-activity computed states; optional lightweight consistency check in tests.
- **Next recommended activity:** first `AVAILABLE`/`IN_PROGRESS`/`CHANGES_REQUESTED` mandatory activity by section/activity sort order; expose in overview response.
- **Paused/expired:** progress number stays whatever was earned at pause/expiry; actions blocked except read.
- **Frontend:** never compute percentages; render API values; optimistic UI only after server response.

### 5.8 External Activities, Evidence & Verification

**External activity UX flow:**

1. Business opens activity → sees what it is, why required, instructions, destination (URL), how completion is verified, evidence required.
2. Click **Continue to External Activity** → `POST /foundational-programme/me/activities/:id/external-launch`:
   - verifies ownership/status (not locked/completed/cancelled/paused; active enrolment);
   - creates `FoundationalExternalEvent(eventType='LAUNCH', provider, launchRef=cuid/ulid)`; returns `{ url, launchRef }` — server may append `ref` query param if config says passReference; does **not** change activity status (allow `AVAILABLE → IN_PROGRESS` on launch if desired; set startedAt/draft saved, but never completed);
   - frontend opens URL in new tab.
3. Business returns → `POST .../evidence` (multipart or JSON of already-uploaded URLs from existing `/upload` endpoint) or `POST .../submit` with `evidenceUrls`/`textResponse`/`externalReference`:
   - validate activity delivery external/hybrid, file count/type/size; store `FoundationalActivitySubmission` + attachment metadata;
   - set status `AWAITING_VERIFICATION` (or `SUBMITTED` if auto-check configured), notify reviewers.
4. Reviewer (admin, or assigned AM/Agent with `canVerify`): opens review queue, views submission + evidence, chooses:
   - **Approve** → submission APPROVED + verification APPROVED + activity COMPLETED (completedAt/verifiedAt/verifiedBy); progress recompute; unlock dependants; if completion criteria met → final review/completion pipeline; notify business.
   - **Request changes** → submission CHANGES_REQUESTED + verification record; activity CHANGES_REQUESTED with notes; business notified with reason and can edit/resubmit without starting over; optional keep draft/answers.
   - **Reject** → submission REJECTED + verification; activity REJECTED with notes; resubmit allowed if config (business clicks reopen/resubmit → IN_PROGRESS); notification includes reason.
5. Every decision writes `FoundationalActivityVerification` + status event + audit log; no decision can be overwritten silently (latest decision visible, history kept).

**Exemptions & External Prior-Completion Recognition:**
- **Admin exemptions:** admin only, requires reason, sets `EXEMPTED`, writes event + audit; counts as satisfied for mandatory completion; cannot be granted by agent/AM unless future permission added.
- **Already completed externally (bypass duplicate work — transcript 01:02:04–01:04:53):** If a business completed equivalent foundational activities outside CHS (e.g. via an external campaign, webinar series, or partner portal), either (a) the business can upload their external completion document/certificate/PDF export via an evidence submission or a dedicated "Completed externally?" action on the enrolment/activity, which enters the review queue (`AWAITING_VERIFICATION`), or (b) an authorised AM/Admin reviews the external record and approves/exempts the corresponding internal activities (single or bulk) with an audit reason so the business does not have to repeat work already done externally.

**Integration/webhook API (v1-ready, optional in initial rollout):**

- `POST /api/v1/integrations/foundational/webhooks/:provider` — raw body; verify HMAC SHA-256 signature header `x-foundational-signature` (secret per provider via env JSON `FOUNDATIONAL_WEBHOOK_SECRETS` or DB `SystemIntegration` existing pattern), enforce timestamp header within 5 minutes, reject unknown provider/bad signature 401; dedupe on unique `(provider, providerEventId)`; find enrolment/activity by `launchRef`/`externalReference`; validate completion semantics; create `FoundationalExternalEvent(WEBHOOK_COMPLETION, verified=true)`; apply verification rule (auto-complete if activity `completionMethod=EXTERNAL_INTEGRATION` and `requiresReview=false`, otherwise mark awaiting review with provider payload — never trust blindly). Return 200 `{received:true}` after recording; retries safe/idempotent.
- `POST /api/v1/integrations/foundational/completions` — authenticated service/API key endpoint (same semantics; partner-issued with `x-api-key` pattern if needed).
- `GET /api/v1/integrations/foundational/activities/:reference` — authenticated validation/status lookup.
- Security guardrails: rate limit integration endpoints, log failures without secrets, never expose answers/evidence publicly.

**Evidence storage:** reuse existing Cloudinary upload route; store `secure_url`, original filename (sanitized), mime, size, uploadedAt in `attachmentsMeta`; enforce allowlist (images, PDF, common docs as config permits) and max size; reject executable/HTML; no server-side fetching of arbitrary URLs; text/URL inputs sanitized/truncated; all queries scoped by enrolment ownership.

**Staff permissions:** `FoundationalStaffAssignment` gates AM/Agent/Consultant access:
- `canView` — read enrolment/activities/submissions for assigned businesses only.
- `canAddNotes` — internal notes (review notes or notes field).
- `canVerify` — submit verification decisions (still blocked from approving their own submission when `settings.requireIndependentApproval` true and verifier is the uploader).
- `canUploadEvidence` — attach evidence on behalf of business.
- Admin role has all permissions except independent-approval rule still applies.
- Endpoints enforce assignment match + flags + role; never rely on UI hiding.

### 5.9 Assessment & Progression

**Scoring pipeline:**
- Question types can carry `scoring: { category, score, weight }`; option rows may carry `score`. Multi-choice sums option scores; rating/number can map ranges (config later; v1 numeric score if provided or config mapping). Assessment activity `assessmentConfig` e.g.:
  ```json
  {
    "categories": [
      { "key": "online_presence", "label": "Online presence", "weight": 1 },
      { "key": "promotion_needs", "label": "Promotion needs", "weight": 1 }
    ],
    "resultBands": [
      { "id": "developing", "label": "Developing", "minPercent": 0, "maxPercent": 49 },
      { "id": "ready", "label": "Ready", "minPercent": 50, "maxPercent": 100 }
    ],
    "minimumPassScore": 0
  }
  ```
- On assessment submit (or reviewer approval for manual assessments), `FoundationalAssessmentService` computes per-category scores (weighted normalized) and total, stores `FoundationalAssessmentResult` with `categoriesJson`, `resultCategory` from bands, `computedAt`; writes score/maxScore on enrolment activity. Non-scored forms skip scoring (just answers stored for rule facts).
- **Fact extraction for rules:** flatten all submitted answers of completed activities by key plus assessment categories/total + enrolment facts into a `facts` map. Rules only see answers from pinned version submissions (latest approved submission per activity; for auto activities latest submitted).
- **Rule evaluation trigger:** after `FINAL_ASSESSMENT` completed (or optional config `generateOnCompletion`), and after programme completion; also admin “Re-run rules” action on enrolment detail. Idempotent: replace existing `GENERATED` results for enrolment (keep APPROVED/CONVERTED), or upsert with generation hash; record rule that produced each result. If `requiresApproval` → status `PENDING_REVIEW`; admin/AM with permission can approve/dismiss (audit) before business sees? Recommendation screen shows approved + generated recommendations (config `showUnapprovedRecommendations` default false for approval-required rules).
- **No auto-grant:** never touch membership/access tables. Business sees `RecommendationCards` with why/what/price/duration/action; buttons navigate to existing `/checkout?plan=...`, membership page, or access pass purchase modal with prefilled plan + return path; after purchase succeeds, `FoundationalProgressionResult` can be marked `CONVERTED` with `conversionReference` via hook in payment/access activation (best-effort event or admin analytics join by business+time; implement lightweight hook in new service listening after confirm endpoints, not modifying core entitlement logic).
- **Final outcome page:** completion confirmation, summary completed activities, assessment summary/categories, identified needs, recommendations (primary + additional), further support/AM contact if `REFER_REVIEW`/`TRAINING_SUPPORT`, link to re-enrol if allowed. Persist results; remains visible read-only after expiry/completion.

### 5.10 Standard Task Engine Targeting Extension (Avoiding Regression)

**Problem today:** `TaskDefinition.accessScope` is `ALL | PAID | TRIAL`. A membership task cannot target only Gold members; an access-pass task cannot target only a specific pass. Analytics combine everyone.

**Additive model:** `TaskAssignmentTarget` (see §4.3) with `kind`:
- `TRIAL` → active trial users only.
- `MEMBERSHIP_PLAN` → `membershipPlanId` required; `membershipPlanTier?` optional (`PlanTier` Standard/Pro/ProPlus). Match active membership whose plan matches `membershipPlanId` (via profile `membershipPlanName` ↔ plan name or new resolver matching plan tiers; prefer matching profile membership plan name case-insensitive + optional tier mapping; fall back to active recurring/subscription records only if profile fields absent) and not expired.
- `ACCESS_PLAN` → `accessPlanId` required; match business with `status='ACTIVE'` and `expiresAt > now` on that `accessPlanId` (include provisioned packages; `PENDING_ACTIVATION` does **not** match).

**Eligibility service:** extract `resolveUserAccess` + new `resolveBusinessEntitlements(businessId)` into `src/programme-access/eligibility.service.ts` (shared, unit-tested). Returns `{ isTrial, isPaid, activeMembershipPlanId?, membershipTier?, activeAccessPlanIds, foundational? }`. Existing `TaskService.getMyTasks` continues using same `isPaid`/`isTrial` semantics for legacy scopes; assert existing unit tests unchanged.

**Assignment rules (deterministic and backwards compatible):**
1. Definition active, audience matches role (existing).
2. If `assignmentTargets.isEmpty` → legacy `accessScope` rule exactly as today.
3. Else → user eligible if **any** target matches current active entitlement (trial active / matching membership / matching access plan). `accessScope` ignored.
4. `getMyTasks` auto-assigns eligible unassigned tasks as today; **already assigned tasks remain visible** even if user later loses eligibility (history/audit) — decide: current query also filters assignments by current accessScope. Preserve current behaviour to avoid regressions (assigned tasks hidden if scope no longer matches); for targets, mirror with eligibility check on assignment list? Safer: keep assigned tasks visible for user if task still active & audience matches, regardless of later expiry, so completed/history isn't lost; note deliberate improvement with tests. (If strict legacy parity needed, filter same way; document recommendation: retain assignment once given.)
5. Bulk `assignTask` with no `userIds`: fix to select users eligible by targets/scopes instead of all-role (current code assigns all role; change is intentional improvement; keep manual `userIds` path).
6. Pause/clock: existing `BusinessProgramme`/legacy programme pause methods must keep working. New foundational pause affects foundational activities only; it should not freeze standard task assignments (independent systems).

**Admin UI (`TaskEngineSection.tsx`):** in task create/edit form after Audience/Access scope, add **“Who gets this task?”** picker:
- Radio/toggle: “Legacy scope (All / Paid / Trial)” vs “Specific targets”.
- Specific targets: checkbox **Free Trial**; membership plan list loaded from `useAdminPlans` (active plans) with optional tier multi-select chips (Standard/Pro/Pro+ or All variants); access pass list from `useAdminAccessPlans` (active).
- Show selected targets in task card chips (“Gold · Pro+”, “30-Day Mall Pass”, “Trial”).
- Validation: at least one valid target if specific mode chosen; cannot combine invalid IDs.
- Existing tasks display legacy scope chips until edited.
- **Filterable by target group & embedded analytics (transcript 02:52:32):** Add a target-group filter bar at the top of `TaskEngineSection` (e.g. All / Free Trial / specific Membership plan / specific Access Pass) so admins can view and manage a group's task list alongside its embedded completion summary (assigned, completed, pending, expired, completion rate) directly inside the task management view — not only on a separate global progress page.
- **Free Trial reward coupon synergy (transcript 02:47:02):** Existing `TaskDefinition` reward-coupon fields (`rewardCouponEnabled`, `rewardCouponAccessPlans`, etc.) already allow admins to attach a single-use discount coupon (e.g. toward an entry Access Pass) to Free Trial-targeted tasks with zero new coupon code.
- API DTO add optional `targets: TaskAssignmentTargetDto[]` to create/update; response includes `targets` resolved with plan names.

**Analytics breakdown:** `GET /admin/programme/tasks/:id/breakdown` returns:
```json
{ "success": true, "data": { "taskId": "...", "totalAssigned": 120, "groups": [
  { "key": "TRIAL", "label": "Free Trial", "assigned": 50, "completed": 40, "expired": 2, "pending": 8, "inProgress": 0, "completionRate": 80 },
  { "key": "MEMBERSHIP:<planId>", "label": "Gold · Pro+", "assigned": 30, "completed": 20, ... },
  { "key": "ACCESS:<planId>", "label": "30-Day Mall Pass", "assigned": 40, ... }
] } }
```
Grouping derived from each assigned user’s snapshot at query time (or eligibility resolver; document snapshot caveat). Admin UI shows breakdown inside task detail/progress panel (meeting wants results embedded in each programme task view, not only global page). Existing `ProgrammeProgressPanel` untouched; optionally add filters later.

**Foundational vs standard tasks separation:** foundational activities live in new engine; standard tasks remain for all routes including optional assignment to foundational participants? By default NOT auto-assigned to foundational only unless admin targets `ALL`/`PAID`/`TRIAL` conditions match or manually assigns; foundational participants who are not paid/trial get legacy `ALL` tasks only if admin uses ALL. Meeting says foundational has its own task list; we can note that to avoid accidental overlap, admins should use specific targets; docs say founder programme has its own activity builder and standard tasks for membership/access/trial. We do not hard-block `ALL` tasks for foundational participants (would change existing semantics), but UI copy warns. Could add future target kind FOUNDATIONAL? Out of v1; foundational engine handles its own.

### 5.11 Notifications & Automations

Reuse `Notification` table + existing notification/mail services. Add helper `notifyFoundational(event, enrolment, payload)` creating in-app notification (`userId` owner, `businessId`, `type: 'foundational_programme'`, `title`, `message`, `data:{ eventKey, enrolmentId, activityId?, link }`) and queued email if existing mail infra supports (or same pattern as current business notifications).

| Event | Recipient | Trigger |
|---|---|---|
| Enrolment confirmed | Business | Payment/admin activation |
| Section/activity available | Business | Unlock/completion transition |
| Activity due soon (48h) | Business | Cron daily, idempotent per activity/due window |
| Activity overdue | Business | Cron when dueAt passes, status not completed/exempted |
| Submission received | Business (confirmation) + assigned staff/admins if review needed | Submit/evidence |
| Evidence approved / changes requested / rejected | Business | Reviewer decision; include notes/link |
| Final review required | Staff/admins | Enrolment enters AWAITING_FINAL_REVIEW |
| Programme completed | Business | Completion transition; link outcome |
| Recommendations ready | Business (if not approval-gated) + staff if review | Progression evaluation |
| Expiring soon (7d) | Business | Cron |
| Expired | Business | Expiry cron |
| Assigned business needs attention / waiting >48h | Assigned AM/agent/admin | Cron/digest or on-event |
| Enrolment paused/resumed/extended/withdrawn | Business | Admin action |

Automations all idempotent: BullMQ job ids (`foundational-notify-<eventKey>-<entityId>`); cron checks existing Notification data.eventKey or dedicated `lastNotifiedAt` fields before creating duplicates. Cron jobs:
- `@Cron(EVERY_DAY_AT_MIDNIGHT)` expiry sweep for enrolments (`handleFoundationalExpirySweep`).
- Due/overdue/reminder cron (daily or hourly lightweight) scoped to ACTIVE enrolments, respecting pause.
- Pending payment cleanup (expire `PENDING_PAYMENT` >24h old if unconfirmed).
- Awaiting verification SLA notification (optional).
All sweeps batched/indexed; never load entire tables unbounded.

### 5.12 SSO / Partner / Public Impact

- Foundational enrolment **must not** affect `SsoService.resolveEntitlements` outputs. Add regression test asserting entitlement unchanged before/after foundational enrolment.
- Shell profiles (`profileSetupCompletedAt == null`): exclude from public directories/local mall listings and return safe/empty business fields on partner identity or block partner launch for BUSINESS until setup complete (evaluate existing whitelabel grant rules already require grant; still guard public reads). Ensure `BusinessService` directory queries filter `profileSetupCompletedAt: { not: null }` (existing rows backfilled so no visible change).
- Auth `isOnboarded` remains true for shell profiles (business profile exists) to avoid breaking existing partner hooks; new `onboardingStage` drives CHS UI only. Verify affiliate portal hooks (`useAffiliateAuth`) unaffected.
- Google Business claim/nomination flows remain available (legacy onboarding and future tasks). New account-first registration never auto-claims.

---

## 6. API Reference (Grouped)

All routes prefixed `/api/v1`. Response envelope follows existing service conventions (`{ success, data, ... }` for services; errors via global filter). Protected routes use `JwtAuthGuard`; admin/staff use `RolesGuard` + permission checks.

### 6.1 Public

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/foundational-programme/catalog` | Public | Published active programmes + active options (name, description, objectives, image, options: id/name/durationDays/price/currency, availability) |
| GET | `/foundational-programme/catalog/:programmeId` | Public | Single published programme detail |

### 6.2 Auth & Onboarding

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register/account` | Public (throttled) | Account-first business signup (email/password/OTP proof + optional intent) → shell profile + tokens |
| GET | `/auth/google?mode=register-business&intent...` | Public | Google account-first registration/login (extends existing endpoint) |
| POST | `/auth/verify-otp` | Public | Existing; now also returns `emailVerificationToken` |
| GET | `/onboarding/state` | JWT | Stage, pending selection, setup status, route catalog |
| PUT | `/onboarding/route-selection` | JWT | Persist chosen route + plan/option |
| PUT | `/onboarding/setup` | JWT | Partial progressive business setup; completes setup when required fields valid |
| GET | `/onboarding/setup` | JWT | Get setup form state (optional; state endpoint covers) |

### 6.3 Business Foundational Programme

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/payment/foundational/stripe/initiate` | JWT | Create/reuse PENDING_PAYMENT enrolment + Stripe PaymentIntent; body `{ programmeId, optionId, idempotencyKey? }` |
| POST | `/payment/foundational/stripe/confirm` | JWT | Confirm PaymentIntent → activate enrolment |
| POST | `/payment/foundational/paypal/initiate` | JWT | Create PayPal order + approval URL |
| POST | `/payment/foundational/paypal/capture` | JWT | Capture + activate |
| POST | `/payment/foundational/wallet` | JWT | Pay with MCOM Wallet (idempotency header) |
| GET | `/foundational-programme/me` | JWT (BUSINESS) | Current active/latest enrolment overview, progress, sections summary, next activity, status, dates, recommendations availability |
| GET | `/foundational-programme/me/activities` | JWT | Activities grouped by section with status, due dates, type, delivery |
| GET | `/foundational-programme/me/activities/:activityId` | JWT | Activity detail incl. questions (conditioned for current context), instructions, draft answers, latest submission feedback, allowed actions |
| POST | `/foundational-programme/me/activities/:activityId/start` | JWT | Mark IN_PROGRESS / set startedAt |
| PUT | `/foundational-programme/me/activities/:activityId/draft` | JWT | Save draft answers |
| POST | `/foundational-programme/me/activities/:activityId/submit` | JWT | Validate answers, create submission, run auto-complete/review/assessment/progression |
| POST | `/foundational-programme/me/activities/:activityId/external-launch` | JWT | Log launch + return external URL/launchRef (no completion) |
| POST | `/foundational-programme/me/activities/:activityId/evidence` | JWT | Attach evidence/submit external completion (goes to verification) |
| GET | `/foundational-programme/me/results` | JWT | Assessment results + final outcome summary |
| GET | `/foundational-programme/me/recommendations` | JWT | Progression recommendations (approved/visible) |
| POST | `/foundational-programme/me/pause` | JWT (if flag) | Self-pause if `allowParticipantPause` |

### 6.4 Admin — Configuration

| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/admin/foundational-programmes` | List/create programmes |
| GET/PATCH/DELETE | `/admin/foundational-programmes/:id` | View/edit/archive programme |
| POST | `/admin/foundational-programmes/:id/versions` | Create new draft version (copy current published) |
| GET | `/admin/foundational-programmes/:id/versions` | List versions |
| GET/PATCH | `/admin/foundational-programme-versions/:versionId` | View/update draft version settings/content meta |
| POST | `/admin/foundational-programme-versions/:versionId/publish` | Validate + publish version (sets current) |
| GET/POST | `/admin/foundational-programmes/:programmeId/options` | List/create options |
| PATCH/DELETE | `/admin/foundational-programme-options/:optionId` | Update/remove option |
| GET/POST | `/admin/foundational-programme-versions/:versionId/sections` | List/create sections |
| PATCH/DELETE | `/admin/foundational-sections/:sectionId` | Update/delete/reorder section |
| GET/POST | `/admin/foundational-programme-versions/:versionId/activities` | List/create activities (or nested under section) |
| GET/PATCH/DELETE | `/admin/foundational-activities/:activityId` | Activity config incl. delivery/verification/completion/availability/question refs |
| POST/PATCH/DELETE | `/admin/foundational-activities/:activityId/questions` … `/admin/foundational-questions/:questionId` | Question CRUD/reorder; options & conditions in payload or sub-routes |
| GET/POST | `/admin/foundational-programme-versions/:versionId/progression-rules` | List/create rules |
| PATCH/DELETE | `/admin/foundational-progression-rules/:ruleId` | Update/delete rule |
| GET | `/admin/foundational-programme-versions/:versionId/preview` | Preview structure/questions as business |

### 6.5 Admin — Participation & Review

| Method | Path | Purpose |
|---|---|---|
| GET | `/admin/foundational-enrolments` | Paginated list with filters (programme, option, status, progress, dates, staff, recommendation, awaiting verification) |
| GET | `/admin/foundational-enrolments/:id` | Full detail: profile, activities, submissions/evidence, verifications, assessment, progression, timeline, staff |
| POST | `/admin/foundational-enrolments/:id/actions` | Body `{ action: 'pause'|'resume'|'extend'|'withdraw'|'complete'|'activate'|'reopen'|'rerun-rules', days?, reason? }`; audited |
| POST | `/admin/foundational-enrolments/:id/exempt` | Body `{ activityId, reason }` |
| POST | `/admin/foundational-enrolments/:id/staff` | Assign/update staff permissions |
| DELETE | `/admin/foundational-enrolments/:id/staff/:staffUserId` | Remove staff assignment |
| POST | `/admin/foundational-enrolments/:id/final-review` | Approve / request info / refer final review |
| POST | `/admin/foundational-enrolments/:id/progression/:resultId/decision` | Approve/dismiss recommendation if requires approval |
| GET | `/admin/foundational-submissions` | Verification queue (filters status/activity/programme/assigned staff) |
| POST | `/admin/foundational-submissions/:submissionId/review` | `{ decision: APPROVED|CHANGES_REQUESTED|REJECTED, notes?, evidenceUrls? }` — performs verification transition in transaction |
| POST | `/admin/foundational-enrolments/:enrolmentId/activities/:activityId/verify` | Manual verification/external record (agent/AM/admin path via staff permission) |
| POST | `/admin/foundational-enrolments` | Admin manual enrolment/grant/waiver (optional; body businessId, programmeId, optionId, reason) |
| GET | `/admin/foundational-programmes/:id/analytics` | Programme metrics & breakdowns |

### 6.6 Integrations

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/integrations/foundational/webhooks/:provider` | HMAC signature | Provider completion events (idempotent) |
| POST | `/integrations/foundational/completions` | API key/HMAC | Direct completion event |
| GET | `/integrations/foundational/activities/:reference` | API key | Validate launchRef/reference status |

### 6.7 Task Engine Additions

| Method | Path | Purpose |
|---|---|---|
| POST/PUT | `/admin/programme/tasks` `/admin/programme/tasks/:id` | Existing DTO extended with optional `targets`; response includes resolved `targets` |
| GET | `/admin/programme/tasks/:id/breakdown` | Per-group assignment/completion analytics |
| GET | `/admin/programme/tasks/:id/assignments` | Existing; add optional group info to rows |
| POST | `/admin/programme/tasks/:id/assign` | Existing; batch eligibility respects targets when no `userIds` |

---

## 7. Frontend Implementation Details

### 7.1 Routes

| Route | Component | Notes |
|---|---|---|
| `/pricing` | `PricingPage` (real page) | Four route cards: Free Trial, Foundational Access, Product Access Pass, Membership. Foundational card shows live options/prices from catalog; CTA navigates register with query intent. Keep existing membership/access pages (`/membership`, `/access-passes`) intact; `/pricing` no longer redirects. |
| `/foundational-access` | `FoundationalAccessPublicPage` | Public discovery page from catalog; explains programme, options, activities overview, FAQ, CTA to start. SSR not required. |
| `/getstarted/business` | `OnboardingRouter` (flag on) | Handles account-first registration or resumes stage. Legacy `BusinessOnboarding` when flag off. |
| `/onboarding/route` | `RouteSelection` | Four cards + plan/option selection; prefilled from intent; prices server-provided. |
| `/onboarding/setup` | `BusinessSetupGate` full page | Resumable setup form; used directly and by dashboard overlay. |
| `/dashboard/foundational` (+ `/dashboard/foundational/activities/:activityId`) | Foundational pages | Dashboard tab `foundational`; read-only when expired/completed; outcome view. |
| `/admin/foundational-programme` | `FoundationalProgrammeAdmin` | Sub-tabs internal; `AdminTab` type + `AdminLayout` nav item (flagged). |

### 7.2 New Registration UI Flow (screens)

1. **Entry** (`/getstarted/business` or `/pricing` CTA): heading “Create your CHS account”; buttons **Continue with Google** and email field **Send verification code** (no business fields).
2. **OTP verify**: 6-digit code; resend; after verify → personal details (first name, last name, phone optional?, password + confirm; password rules) → Create account.
3. If route intent present → skip route chooser, go to payment/activation step; otherwise route selection.
4. **Route selection**: four cards with descriptions and route-specific next step (modals/sections): trial details + verification fee; foundational options list (duration/price from catalog) + pay; access passes list; membership plans/tiers. Payment uses existing components where possible: `VerificationPaymentModal`, `AccessPassPaymentModal`, `CheckoutPage`/`MembershipPaymentModal`, new `FoundationalPaymentModal`.
5. **Activated** → setup gate (dashboard overlay or `/onboarding/setup`). Show progress “Saved — you can come back later”.
6. **Done** → dashboard route-specific home; `queryClient.invalidateQueries()` profile/onboarding/route keys; smooth transition.

### 7.3 Dashboard & Programme Experience

- **Setup gate overlay:** full-screen backdrop with blurred dashboard shell; stepper card: “Let’s set up your Business” → fields name/postcode/sector (reuse `BusinessCategorySelectors`, postcode preview via existing check-location endpoint)/optional logo upload (reuse crop/upload components); saves each step via `PUT /onboarding/setup`; on complete refresh profile and unlock. Also accessible `/onboarding/setup`.
- **Sidebar:** add **Foundational Access** (icon e.g. `Rocket`/`GraduationCap`) before Billing section when active enrolment/flag; route-specific sections. For foundational-only users show locked product nav with lock icon tooltip “Available with Access Pass or Membership”.
- **Foundational Overview:** header gradient/progress ring (server `progressPercent`), programme name/version, status badge, duration option, start/end dates, countdown, next recommended activity CTA, counters (completed/remaining/awaiting verification), sections accordion preview, outcome/recommendations link when complete, support/AM card.
- **My Programme / Activities:** sections accordion with mandatory/optional badges, lock reasons (e.g. “Complete Section 1 first”), activity rows with type icon, status pill, due date, delivery badge (CHS/External/Hybrid), progress; click → detail.
- **Activity detail:** instructions panel; delivery info; external card with launch button + “Submit completion evidence” form (file upload multi with type/size hints + optional reference/notes); internal `ActivityRenderer` dynamic questions:
  - field components per question type; conditional visibility computed from current answers (client preview) but server re-validates on submit;
  - autosave draft debounce ~800ms + explicit Save; submit validation messages inline;
  - files: upload to existing `/upload`, attach URLs; progress saving/resume;
  - submitted/awaiting verification view: read-only answers, status timeline, “awaiting review” notice;
  - changes requested/rejected view: reviewer feedback banner at top, prefilled answers, edit/resubmit; no need to start over;
  - completed: green confirmation, score if quiz/assessment, completed date, next unlocked hint.
- **Outcome page:** celebratory animation (confetti subtle/reduced-motion safe), completion summary, assessment categories bars, recommendations cards (existing plan names/prices loaded server-side; CTA routes to existing checkout/membership/access pass purchase with return to outcome), support CTA, history preserved.
- **States:** loading skeletons, empty/expired states, error boundaries/toasts (existing patterns), responsive mobile-first; accessibility labels/focus management for modal/stepper; use Tailwind tokens consistent with CHS orange/slate brand.

### 7.4 Admin UI

- **Foundational Access** sidebar item; page with sub-tabs: Overview/Programmes, Content Builder, Progression Rules, Participants, Reviews, Analytics.
- Programme editor uses a wizard/section layout; publish button shows validation summary; version dropdown with status badges (Draft/Published/Archived) and “Create new draft” action.
- Content builder: left section/activity tree with drag/reorder (use existing patterns/libraries), right editor form; question builder with add/reorder/delete options and condition builder (“Show this question when …”); preview modal renders `ActivityRenderer` in preview mode.
- Rules builder: condition row builder with fact selector (questions/assessments) + operator + value; outcome selector loading existing `AccessPlan`/`MembershipPlan` from admin hooks (`useAdminAccessPlans`, `usePlans`); plain-English summary line “IF assessment.online_presence >= 5 AND answer.needs includes marketing THEN recommend Gold Pro+ Membership”.
- Participants table + detail drawer/page; Review queue with evidence thumbnails/links + approve/request/reject; buttons disabled while pending mutation.
- Task Engine section: add targets picker + breakdown panel; keep existing UI structure and tests updated.

### 7.5 Frontend Data Layer

- `services/onboarding/types.ts`, `api.ts` (`getState`, `selectRoute`, `updateSetup`), `hooks.ts` (`onboardingKeys`).
- `services/foundational-programme/types.ts`, `api.ts` (public/user), `admin-api.ts` (admin), `hooks.ts`/`admin-hooks.ts`; add query keys in `lib/query-keys.ts`.
- Types mirror API DTOs strictly (no `any`); shared constants for status labels/colors in `lib/foundationalProgramme.ts`.
- Mutations invalidate `['foundational']`, `['onboarding']`, profile query; payment success hooks invalidate onboarding + profile + relevant route.
- Existing hooks untouched unless adding optional fields.

---

## 8. End-to-End Flow Narratives

### Flow A — Direct signup → Foundational Access → setup → programme → membership

1. **Toby Baba’s Bakery** visits CHS homepage, clicks Get Started → Business → new registration screen.
2. Enters email → receives OTP → enters code + personal details/password → `POST /auth/register/account` creates `User` + **shell `BusinessProfile`** (`profileSetupCompletedAt=null`) + Wallet; JWT returned; stage `ACCOUNT_ONLY`.
3. Route screen loads catalog: picks **Foundational Access Programme → 60 days (£180 draft price)**. `PUT /onboarding/route-selection` persists `pendingRouteSelection` (`programmeId`, `optionId`), stage `ROUTE_PAYMENT_PENDING`.
4. `POST /payment/foundational/stripe/initiate` creates `PENDING_PAYMENT` enrolment + Stripe PaymentIntent; user pays; confirm verifies provider status/amount → enrolment becomes `ENROLLED`/`ACTIVE`, `startsAt=now`, `endsAt=now+60d`, materialises first activities (first section `AVAILABLE`, later `LOCKED`), `BillingTransaction` recorded, pending selection cleared.
5. Dashboard opens with blurred/locked overlay: “Let’s set up your Business”. User enters business name, postcode `SE15 3TR`, sector Bakery/Food; server resolves Peckham/Southwark/London local mall + location hierarchy, saves BusinessProfile fields, uploads optional logo, sets `profileSetupCompletedAt=now`, `onboardingState=DASHBOARD`.
6. Dashboard now shows **Foundational Access** overview: Active, 60 days, 0/8 activities, next activity “Welcome and programme introduction”.
7. User completes form/questionnaire (auto-completed), starts quiz (passes), opens external webinar activity → launch logged → attends on external platform → returns, uploads certificate screenshot + reference → status `AWAITING_VERIFICATION`. Admin/AM sees review queue, views evidence, **approves** → activity `COMPLETED`; progress updates 5/8; section 2 unlocks.
8. Completes final assessment → assessment scoring computes categories; progression rules evaluate → recommendations: **Gold Pro+ Membership** (primary, why: promotion + loyalty need) and **30-day Mall Access Pass** (secondary).
9. Outcome page shows reasons/prices; user clicks Gold Pro+ CTA → existing checkout `/checkout?...` using existing membership payment endpoints. Membership activates on profile, product entitlements apply via SSO; standard task engine assigns tasks targeted to Gold Pro+ (if configured). Foundational enrolment remains `COMPLETED` with full history; pass/membership dates independent. If user completes early (e.g. day 35 of 60), `COMPLETED` + `earlyCompletion=true`; no automatic refund.

### Flow B — Pricing page preselected Product Access Pass

1. Visitor on `/pricing` clicks **Product Access Pass → 30-Day Mall Pass** → register link carries `route=PRODUCT_ACCESS_PASS&accessPlanId=…` (persisted client-side).
2. Signs up with Google in `register-business` mode → account + shell profile created; Google auth does **not** trigger business listing search/claim.
3. Onboarding router sees intent → payment step for access pass using **existing** `/payment/access/stripe/initiate|confirm` endpoints (shell profile provides `businessId`); payment provisions `AccessPurchase` + `PlatformPackage` as today.
4. Setup gate collects name/postcode/sector/optional logo → dashboard. Entitled MCOM Mall visible; standard task engine eligible tasks include those with target `ACCESS_PLAN:<this plan>` plus legacy `ALL`/`PAID` tasks as configured; targeted list does **not** show another pass’s task.
5. Later user buys 90-day Foundational programme from `/foundational-access` or dashboard upsell → new independent enrolment with its own dates; pass expiry does not expire programme; product entitlement remains governed only by pass/membership.

### Flow C — Free Trial

1. Direct or pricing-page signup selects **Free Trial**; existing verification fee/waiver logic applies (no change).
2. If verification required, `VerificationPaymentModal` + `/payment/verification-fee/*` marks `hasPaidVerificationFee`, trial dates; otherwise existing no-verification trial logic starts from profile timestamp (unchanged; `profileSetupCompletedAt` backfill/trial logic unaffected).
3. Setup gate runs before dashboard if profile incomplete (new account-first only); after setup, trial banner and features as configured.
4. Standard tasks targeted to `TRIAL` are auto-assigned; their completion analytics appear under Free Trial group in admin. Foundational activities are not shown unless admin later assigns programme explicitly (not default).
5. Existing trial expiry modal/expired gate behaves exactly as before for trial-only users.

### Flow D — Existing member + programme simultaneously

1. Business already on Gold Pro+ Membership (complete setup). Discovers Foundational Access on public page; enrols 90-day programme, pays.
2. Enrolment operates independently; dashboard shows both membership benefits (existing) and Foundational nav/activities; membership task engine continues assigning tasks targeted to Gold Pro+.
3. 60 days later membership expires/cancels while programme active day 65/90: product entitlements end per existing logic; foundational enrolment remains active with its own `endsAt` unaffected.
4. Completing programme generates recommendation (possibly membership renewal/upgrade); payment goes through existing checkout; programme history retained.

### Flow E — External delivery & manual verification

1. Admin creates activity type Webinar, delivery EXTERNAL, URL + instructions, completion EVIDENCE, requiresReview true, verification methods ADMIN/ACCOUNT_MANAGER/AGENT.
2. Business assigned activity sees details, clicks launch (logged `FoundationalExternalEvent LAUNCH`), attends externally, returns, uploads screenshot/attendance certificate (upload → Cloudinary URL) + reference note, submits → `AWAITING_VERIFICATION`.
3. Assigned AM (with `canVerify`) opens review queue, opens evidence, approves with note → activity `COMPLETED`, progress recalculated, dependants unlocked, notification sent. If AM requests changes: business sees feedback, edits/resubmits attempt 2; attempts preserved. Admin can later override/exempt with reason; all events audited.

### Flow F — Returning/resume & edge returns

- User signs up, chooses membership, starts payment but closes tab before confirm: `pendingRouteSelection` remains, stage `ROUTE_PAYMENT_PENDING`; logging in returns directly to payment step; payment initiate reuses pending intent/idempotency; no duplicate charge/enrolment.
- User pays and closes before setup: stage `ROUTE_ACTIVE_SETUP`; re-login shows setup gate; no re-payment.
- User completes half setup then leaves: supplied fields returned by state/setup; continues where left off.
- User registered but never chose route: stage `ACCOUNT_ONLY`; login shows route selection (never dashboard product access).

### Flow G — Admin publishes v2 mid-programme

1. Participants enrolled on v1 continue seeing their pinned v1 sections/questions/rules; submissions validated against v1 definitions; recommendations use v1 rules.
2. Admin creates draft v2 copy, edits content, publishes; new enrolments pin v2. Old enrolments untouched. Analytics/reporting can filter by version.

---

## 9. Edge Cases & Failure Handling

### 9.1 Onboarding & Auth

| Case | Expected handling |
|---|---|
| Email already registered (incl. soft-deleted) | 409 Conflict with clear sign-in path; preserve existing soft-delete email behaviour/translation |
| OTP expired/reused/invalid | Reject with 400; token single-use/short-lived; resend throttle; OTP hash handling reused |
| User skips OTP step and calls register | Server requires valid proof token/OTP, not just client flow |
| Google email already exists as customer/affiliate | Return clear conflict/role message; do not silently convert role; preserve existing login redirect rules |
| Google sign-in for business existing account | Login + resume onboarding state; no duplicate profile, no Google Business claim trigger |
| User leaves before route selection / before payment / before setup | State machine resumes earliest incomplete stage; nothing lost; no duplicate payments |
| Selected plan/option becomes inactive/archived before payment | Payment init/services revalidate active plan; return 400/409 with refresh message; UI reloads catalog |
| Price changed between selection and payment | Server uses current DB price at initiate; UI shows server quote and requires confirmation if changed (compare client-displayed price to initiate response) |
| Postcode invalid during setup | 400 field error; keep other fields saved; do not complete setup |
| Geocoder outage with valid-format postcode | Save raw postcode, mark location assignment pending, background/next save retries; dashboard still gated until required fields complete? Policy: allow completion only when postcode format valid; location assignment retries; local mall unlock when resolved (mirror existing upsert failure warning behaviour in `registerBusiness`/`updateProfile`) |
| Shell profile appears in public listings/SSO | Queries filter `profileSetupCompletedAt != null`; SSO business fields guarded; tests assert exclusion |
| Existing users after migration | Backfilled `profileSetupCompletedAt=createdAt`; no setup gate, no dashboard behaviour change; golden regression tests |
| Account deleted while paying | Existing soft-delete/login guards apply; webhook activation should fail safely/not resurrect deleted profile (check `deletedAt` before activation; record failed/outbox) |
| Duplicate submit clicks / double account creation | DB unique email + idempotent payment confirm + transaction boundaries; frontend disable buttons while pending |
| Rogue client sends price/status/entitlement fields | DTO whitelist global ValidationPipe strips unknown; server derives everything |

### 9.2 Payment & Enrolment

| Case | Expected handling |
|---|---|
| Stripe/PayPal webhook duplicated/replayed | Unique `providerPaymentId`; confirm is idempotent; returns existing enrolment state; no double enrolment |
| Webhook for unknown metadata/enrolment | Ignore/log safely, return 200 for provider; alert; do not create random rows |
| Payment succeeded but local activation failed | Outbox/retry (`PaymentOutbox` extension or dedicated record); user sees pending state, retry confirm endpoint reconciles without double charge; tests simulate |
| Payment failed/cancelled at provider | Keep/revert enrolment PENDING_PAYMENT/CANCELLED; notify user; allow retry with same intent/new idempotency; no dashboard access |
| Abandoned PENDING_PAYMENT enrolment | Cron cancels after 24h if provider has no successful payment; partial unique index frees business to re-enrol |
| User tries to enrol in another live enrolment same programme | 409 Conflict “You already have an active programme”; UI routes to `GET /me` |
| Admin grants enrolment manually/waives fee | Audited, `paymentStatus=WAIVED`, same activation path/states; no fake providerPaymentId collisions (generate internal unique reference) |
| Refund requested | v1: manual via existing payment tooling; record status REFUNDED in metadata/admin note; do not auto-change access; programme state admin-managed. Automatic refunds out of scope |
| Early completion of longer option | Status COMPLETED early, `earlyCompletion=true`, `earlyCompletionAt`; endsAt retained for history/reporting; policy flag indicates no auto refund unless later configured |
| Time change/DST | UTC math only; dates stored UTC; UI formats local; due offsets calculated from UTC startsAt |

### 9.3 Activity & Verification

| Case | Expected handling |
|---|---|
| Business clicks external link | Launch event only; status not completed; UI explicitly says complete via evidence/integration |
| External page returns to CHS | Return query does not mark complete |
| Business uploads wrong file type/oversized | Reject 400 with allowed types/size; existing upload validation + new metadata checks |
| Business submits required question blank | Field-level validation error; no submission/status change |
| Conditional question hidden/required logic | Server re-evaluates visible questions from answers on submit; hidden required questions not enforced; client preview non-authoritative |
| Submission after activity paused/expired/completed | 403/409 with reason; expired read-only |
| Resubmission after changes requested | New submission attempt; previous preserved; draft/answers prefilled; status transitions audited |
| Late submission after due date | OVERDUE status visible; allowed unless `allowLateSubmission=false`; notifications sent; never silently lose |
| Admin edits activity after publish | Impossible on published version; edits go to new draft; existing enrolment uses pinned version |
| Admin deletes section/activity referenced by draft rule | Validation/cascade rules in draft only; published version immutable; delete draft safe with FK rules |
| Locked section/activity accessed directly via API | 403/409 “locked”; server checks status and prerequisites |
| Exemption without reason | 400 required reason; admin only; event + audit |
| AM/Agent trying to verify unassigned business | 403; assignment + permission check; own-submission independent approval blocked |
| Reviewer double-clicks approve | Transaction state check; second call returns already completed/409 idempotent messaging; single verification record |
| Evidence URLs tampered / cross-enrolment reference | Evidence endpoint stores URLs only after validating ownership; access to files limited to owner/staff via API checks (Cloudinary URLs privacy note: use unguessable paths/private delivery if available; never expose listing across businesses) |
| Unsupported video/webinar integration unavailable | Evidence/manual flow works standalone; webhook endpoint optional |

### 9.4 Assessment & Progression

| Case | Expected handling |
|---|---|
| No progression rules match | Generate `FURTHER_DEVELOPMENT` or `REFER_REVIEW` default? Use configured no-match outcome; default show “Speak to your Account Manager / continue exploring” and record no-result state clearly |
| Multiple rules match conflicting outcomes | Apply `conflictPolicy`: SHOW_ALL (primary=highest priority), PRIMARY_ONLY, or REFER_REVIEW; all evaluated results stored/audited |
| Rule references archived/deleted plan | Publish validation blocks; runtime skips invalid target with warning metric rather than crash; admin UI shows broken reference |
| Business completes early without final assessment | Completion conditions based on configured required activities; if final assessment mandatory, cannot complete; if optional, rules use available data |
| Assessment retaken | Latest approved submission used for scoring/facts; results history stored per submission (`computedAt`, `submissionId`); re-run replaces GENERATED recommendations carefully |
| Recommendation approval required | Business doesn't see until approved (config); admins see pending; approval audited; dismissal hides; conversion after purchase tracked |
| Business tries to treat recommendation as entitlement | No entitlement records created; SSO/products still deny; UI copy says “Recommended — purchase through existing checkout” |
| Conversion purchase after programme expired | Existing purchase flow still works; conversion analytics optional join by business/time |
| Admin re-runs rules manually | Recompute facts/assessment; keep APPROVED/CONVERTED history; replace only generated unapproved results; audit |

### 9.5 Task Engine Targeting

| Case | Expected handling |
|---|---|
| Existing task without targets | Exactly current eligibility/assignment/analytics; regression tests capture snapshot |
| Task with multiple targets (e.g., Trial + Gold + Mall Pass) | Any matching target qualifies; one assignment max per user/task (`@@unique([taskId,userId])` existing) |
| Specific membership tier target | Match active membership plan + tier; expired/inactive membership does not match; mapping `Normal`↔`Standard` tested |
| Access pass pending activation vs active | Only ACTIVE & non-expired purchase matches; `PENDING_ACTIVATION` does not |
| Business holds multiple passes/memberships | Eligible if any target matches; group analytics labels each user by matched target (first matching priority order; document priority: explicit membership then access pass then trial, or show in multiple? Recommend single primary matched group for clean percentages; document) |
| User loses entitlement after assignment | Decision: keep assigned task visible for continuity (recommended) while new auto-assignments respect current eligibility; test documented. If product insists strict legacy, fallback filter preserves old behaviour |
| Admin edits task targets after assignments | Existing assignments unchanged; new eligibility applies to future auto-assign; UI copy explains; optional manual assign still works |
| Target plan archived/deleted | Targets reference plans with `onDelete: Restrict`; archived plans keep resolving by id for existing targets while being hidden from new pickers. Deleting a referenced plan is blocked until admin removes the target (prevents silently falling back to legacy scope); tests cover this |
| Group analytics with legacy scope | Group rows show “Legacy: ALL/PAID/TRIAL” buckets so admins can compare |
| Bulk assign all users | Uses same eligibility resolver; fixes over-assignment; test with mixed users |

### 9.6 Security, Concurrency, Ops

| Case | Expected handling |
|---|---|
| IDOR on activity/enrolment IDs | Every business endpoint scopes by authenticated user’s business profile; staff by assignment; admin role guard |
| CSRF/CORS/auth | Existing JWT/header/cookie conventions; no new token-in-query; signed webhook only for integrations |
| Rate limits | Reuse throttler on register/OTP; add to submit/evidence/webhook endpoints |
| Upload abuse | Mime/size limits, strip dangerous content, no executables, Cloudinary transformations/storage existing |
| Concurrent submissions/reviews | Transactions + optimistic status checks (`updateMany where status=expected` or row lock); idempotent transitions; unique constraints |
| Audit requirement | Status events, verification records, audit logs for admin actions; retain after soft delete; no hard deletion of published versions |
| Feature flag off | New routes 404/hidden; existing flows completely unaffected; schema present harmless |
| Cron overlap/multi-instance | Cron methods idempotent + safe under multiple instances (select IDs, updateMany conditional; no duplicate notifications due job IDs/checks) |
| Performance | Indexed queries, pagination on admin lists, avoid N+1 (include questions/activities carefully), cache catalog lightly/no cache dependency; submission validation loads pinned version once |

---

## 10. Non-Regression Strategy, Rollout & Testing

### 10.1 Compatibility Matrix

| Existing feature | Risk | Mitigation / proof |
|---|---|---|
| Legacy business registration (`POST /auth/register`, `BusinessOnboarding.tsx`) | New auth changes | Endpoint untouched; new endpoint separate; legacy UI behind flag; existing auth tests run green |
| Existing users & dashboards | Setup gate/profile changes | Backfill `profileSetupCompletedAt=createdAt`; dashboard gate branches preserve existing booleans; snapshot tests for trial/membership/access-pass states |
| Membership purchase/checkout/entitlements | New onboarding uses same endpoints | No changes to payment membership methods or pricing; regression tests + manual checkout |
| Access pass purchase/activation/provisioning | New onboarding & rule links | No changes to access module; new payment methods mirror; test pass purchase/expiry unchanged |
| Free trial + verification gate | Dashboard gate changes | Add `&& !hasActiveFoundationalEnrolment && !hasActiveAccessPass` to verification modal, and guard no-verification auto-trials against `ACCOUNT_ONLY` shell profiles; trial-only logic identical; tests cover unverified/trial/expired/active/pass-only |
| Standard task engine | Targeting extension | Empty targets = legacy path exactly; keep `accessScope` tests; add new target tests; auto-assign queries reviewed |
| Legacy 90-day programme | Name/route collision | New module/tables/routes separate; legacy `ProgrammeService` untouched; regression smoke `/programme/my-programme`, pause/resume tests |
| SSO entitlements | Accidental programme data touching entitlements | New code never writes membership/packages; test `resolveEntitlements` unchanged before/after foundational enrolment |
| Public directories/local mall | Shell profiles | Filter incomplete profiles; existing rows backfilled; tests |
| Admin dashboard/pages | New tab/route | Additive tab id; existing panels untouched; admin auth/roles guard new routes |
| Notifications | New event types | New `type` string; existing notification queries unaffected |
| Payments reconciliation | New `kind` in outbox/BillingTransaction | Existing provider IDs untouched; metadata namespace; tests existing flows |

### 10.2 Feature Flags

- Env via `ConfigService` (add to `.env.example`):
  - `ACCOUNT_FIRST_ONBOARDING_ENABLED=false` default (enable staging → production after QA). Frontend needs a build/runtime way to read flag: either `VITE_ACCOUNT_FIRST_ONBOARDING` + backend state endpoint instructs stage; simplest: backend `/auth/me` or `/onboarding/state` returns `flags`, frontend uses `/onboarding/state` when flag on; legacy route remains when API unavailable/flag off.
  - `FOUNDATIONAL_PROGRAMME_ENABLED=false` default; guards new public/admin/business programme endpoints (404/feature disabled) and hides UI nav.
- DB programme `status` also controls public visibility (`PUBLISHED` only). Admin can prepare draft while flag off.

### 10.3 Testing Plan

**Backend unit tests (Jest, existing setup):**
- Onboarding service stage computation, setup validation/completion, route-selection validation.
- Foundational programme publish validation/version pinning/immutability.
- Condition DSL evaluator (all operators, nested groups, cross-activity facts).
- Progress calculator (mandatory counts, awaiting verification excluded, exempted included, optional separate).
- Activity state machine transitions incl. invalid transitions rejected.
- Assessment scoring (weights/categories/bands, multi-choice, quizzes pass/fail).
- Progression rule evaluation order/priorities/conflict policies/idempotent rerun.
- Enrolment lifecycle (activate, pause shifts end/deadlines, resume, extend, expire, early complete, re-enrol, overlap block).
- Verification permissions (assigned vs unassigned, own-approval guard, resubmission attempts).
- Payment confirm idempotency/replay/amount mismatch; webhook signature/idempotency.
- Task targeting eligibility (legacy untouched; trial/membership/tier/access pass/deferred/expired), bulk assign eligibility, breakdown aggregation.

**Integration tests:** services with transaction mocks or test DB (existing pattern in `*.spec.ts`); controller tests for DTO validation/guards. Consider e2e Nest module tests for critical payment→activation flows.

**Frontend tests (Vitest + Testing Library):**
- Onboarding router stages/redirects; registration OTP/Google intent handoff; setup gate resume/validation.
- Route selection/payment step component states.
- Dynamic question renderer conditional visibility; draft autosave; submit validation; feedback/resubmit.
- Dashboard gate matrix (membership/trial/access-pass/foundational/expired/unverified/setup incomplete) — extend `Dashboard.trialGate.test.tsx` style.
- TaskEngineSection target picker serialization + breakdown display.
- Admin builder panels validation/serialization.

**Manual QA regression checklist (must pass before flag flip):**
1. Existing registration flow (flag off) works; existing user login → dashboard unchanged.
2. Buy membership via Stripe/PayPal/Wallet; access pass purchase/renewal/code redemption; verification fee trial; pause legacy 90-day programme; all unchanged.
3. Task engine existing task auto-assign/completion/expiry/reward coupon flow unchanged.
4. SSO launch/entitlement for membership/access pass unchanged; partner app sees no foundational entitlement.
5. New flow with Google & email OTP; abandon at every step and resume; duplicate clicks; invalid postcode; geocoder failure.
6. Foundational payment success/failure/duplicate webhook; admin manual grant; early completion; expiry; pause/resume/extend; re-enrol; v1 pinned during v2 publish.
7. Internal/external activity lifecycle; evidence approve/request changes/reject; AM assigned permissions; admin exemption.
8. Assessment/progression rules incl. multiple matches; recommendation purchase conversion; no auto-entitlement.
9. Task targeting all groups + analytics breakdown; ensure trial/membership/pass users see only intended tasks.
10. Mobile responsive + reduced motion + keyboard accessibility for new screens.

### 10.4 Rollout & Monitoring

- **Step 1:** deploy additive schema + backend code with flags off; monitor error rate/migrations.
- **Step 2:** enable Foundational admin config + task targeting behind flags for staff/internal test businesses; seed draft programme, test with internal accounts.
- **Step 3:** enable account-first onboarding in staging then production cohort (optional percentage or invite campaign); keep legacy URL available.
- **Step 4:** publish programme + public page; monitor enrolment/payment conversion, submission errors, verification SLA, duplicate/webhook errors.
- **Logging/metrics:** structured logs with `enrolmentId`, `programmeVersionId`, `activityId`, request correlation ID (existing middleware); counters for enrolments, payment failures, webhook signature failures, verification queue age, completion/expiry cron counts; audit logs for admin actions. Avoid logging evidence URLs/answers personal data at info level.
- **Rollback:** turn flags off; hide new UI; existing flows continue; new schema stays. New records remain accessible to admins via API for support.

---

## 11. Phased Delivery Plan

> Each phase ships independently behind flags with its own tests. No phase requires a big-bang cutover except final flag flip.

### Phase 0 — Decisions, Flags & Scaffolding (S)
- Confirm open decisions owner/values (§13) or accept documented defaults.
- Add env flags + config helpers; add `.env.example` entries; register empty modules/routes if desired.
- Coordinate with current uncommitted `remove_registration_and_profile_configs` migration (land/commit alongside).
- **Exit:** flags off; existing build/tests green.

### Phase 1 — Shared Eligibility + Task Targeting (M)
- Add `TaskAssignmentTarget` schema + migration part.
- Refactor `resolveUserAccess` into shared `ProgrammeAccessEligibilityService` (same behavior, existing tests green).
- Extend `TaskService` create/update/getMyTasks/assignTask/analytics for targets; DTOs/Swagger.
- Admin `TaskEngineSection` target picker + per-group breakdown UI.
- Unit/regression tests.
- **Exit:** existing tasks behave identically; new targeted tasks work for trial/membership/access pass; analytics split visible.

### Phase 2 — Account-First Onboarding & Setup Gate (L)
- Additive `BusinessProfile` fields + backfill migration; new `onboarding` module endpoints.
- `POST /auth/register/account`, OTP proof token, Google register-business mode, `/auth/me` stage fields, `/auth/login` additions.
- New onboarding frontend components/routes (`/pricing` real page, `/onboarding/*`, setup gate overlay), route intent persistence, payment step wrappers calling existing payment endpoints; legacy `/getstarted/business` behind flag.
- Dashboard gate changes (setup overlay, foundational branch placeholder, verification modal exemption, allowed tabs) with careful tests.
- Shell-profile guards in directories/SSO/userinfo; existing users backfilled.
- **Exit:** flag on internally: Google/email signup → route choose → pay existing route → setup → existing dashboard works; flag off: everything as today.

### Phase 3 — Foundational Programme Config & Admin Builder (L)
- New schema models/enums for programmes/versions/options/sections/activities/questions/conditions/rules; migration.
- Backend admin CRUD + validation + publish/version clone + preview + public catalog endpoint (flag guarded).
- Shared frontend admin shell + builder UI sub-tabs; seed canonical programme in dev/staging (`prisma/seed.ts` additions idempotent upsert or separate seed script).
- **Exit:** admin can draft/publish programme with 30/60/90 options, sections/activities/questions/conditions, progression rules referencing existing plans; public catalog returns published data; unit tests for validation/versioning.

### Phase 4 — Enrolment, Payment & Participation Engine (L)
- Foundational payment endpoints (Stripe/PayPal/Wallet) + `BillingTransaction`/idempotency/outbox hooks; admin manual grant.
- Enrolment lifecycle service/controllers, activity materialization, draft/save/submit, status events, progress calculator, section unlocking; pause/resume/extend/withdraw/expire cron.
- Business dashboard UI: Foundational nav/overview/activities/activity renderer/dynamic questions/external launch/evidence upload/draft autosave; outcome placeholder.
- **Exit:** business can pay, enter, complete internal activities with saved progress; admin sees participants; statuses/progress correct; existing commerce unaffected.

### Phase 5 — Verification, External Flows, Assessment & Recommendations (L)
- Verification queue/review endpoints + UI; staff assignment/permissions; exemption; evidence metadata/validation.
- External launch logging; webhook/integration endpoints with signature + dedupe (can be feature-optional).
- Assessment scoring engine; progression rule evaluator; results persistence; outcome page/recommendation cards linking to existing checkout; conversion tracking hook.
- Final review flow; completion automation; notifications for review/completion/recommendation.
- **Exit:** full Flow A/E works end-to-end including external evidence review and membership recommendation → checkout; audit trails complete.

### Phase 6 — Notifications, Analytics, Polish & Hardening (M)
- Cron reminders/due/overdue/expiring/attention notifications; idempotency.
- Programme analytics endpoint + admin analytics UI; participant filters/export.
- Frontend UX polish (animations, empty/error/loading states, mobile, accessibility).
- Security review (authz matrix tests, rate limits, input sanitization, upload hardening), performance pass/index review, logging/metrics.
- **Exit:** QA checklist passes; acceptance checklist (§12) complete.

### Phase 7 — Rollout & Legacy Decommission (M)
- Staging rehearsal with migration + seed data; production migration + flags staged.
- Enable account-first onboarding & programme; monitor; collect feedback.
- After stable window: retire legacy `BusinessOnboarding.tsx` flow/config remnants, remove feature flags or default on, update docs/handoff, clean legacy draft configs if agreed.
- **Exit:** production live; regression metrics normal; legacy path safely removed or retained as fallback as decided.

---

## 12. Acceptance Checklist (Mapped to Developer Spec)

| # | Requirement | Delivered in |
|---|---|---|
| 1 | One programme only; no DIY/Business split | Schema/UI/§1 |
| 2 | External delivery supported; internal/external/hybrid | §5.4/5.8, Phase 4–5 |
| 3 | External link click never completes activity | §5.8, tests |
| 4 | Multiple verification methods (integration/evidence/AM/Agent/Admin/auto) | §5.4/5.8 |
| 5 | Completion and verification separate | §5.6/5.8 |
| 6 | Admin configurable activity/question/condition builder without code changes | §5.3, Phase 3 |
| 7 | Conditional logic for questions/activities/sections/rules | §4.6/5.3 |
| 8 | Progress calculated backend | §5.7 |
| 9 | Existing Business records reused (no duplicate business identity) | §4/§5.1 |
| 10 | Existing Product Access Plan records referenced, not duplicated | §4.3/§5.9 |
| 11 | Existing Membership records referenced, not duplicated | §4.3/§5.9 |
| 12 | Recommendations do not grant entitlements | §5.9/§10 |
| 13 | Programme history preserved across content edits | §4.5 |
| 14 | Role-based access Business/Agent/AM/Admin | §5.8/§10 |
| 15 | Early completion supported | §5.5, Flow A |
| 16 | Expiry separate from completion; history retained | §5.5 |
| 17 | Resumption of saved drafts/activities | §5.6 |
| 18 | No duplicate data entry (reuse profile facts) | §5.1/§5.6 |
| 19 | Dynamic durations/prices 30/60/90 + arbitrary | §5.3, Option model |
| 20 | Admin programme info/settings/availability | §5.3 |
| 21 | Sections create/rename/reorder/duplicate/remove + release sequence | §5.3/§5.6 |
| 22 | All 14 activity types supported | §5.4 |
| 23 | All 12 question types + conditional follow-ups | §5.3/§5.4 |
| 24 | External settings (platform, URL, instructions, evidence, verification) | §5.3/5.8 |
| 25 | Evidence upload + approve/reject/request changes + feedback/resubmit | §5.6/5.8 |
| 26 | Agent/AM assignment & permission-controlled verification | §5.8 |
| 27 | Admin participants table with filters/history/actions | §5.3 |
| 28 | Assessment config + scoring + categories + result bands | §5.9 |
| 29 | IF/THEN progression rules seeded/editable, priority/conflict handling | §5.9 |
| 30 | Final outcome screen with recommendations/next steps | §5.9/§7.3 |
| 31 | Notifications & idempotent automations | §5.11 |
| 32 | Admin & business dashboards distinguish access vs programme; independent dates | §3.1/§5.1/Flow D |
| 33 | Account-first registration Google/email OTP; 4 routes; setup gate; resume | §5.1/§5.2 |
| 34 | Standard task assignment filtering by trial/membership tier/access pass + segmented analytics | §5.10 |
| 35 | Existing trial/pass/membership/task/programme flows regression-free | §10 |

---

## 13. Open Decisions Register

| Area | Current default in plan | Configurable where | Needs confirmation from |
|---|---|---|---|
| Participation prices | Seed £90/£180/£270 (30/60/90) | Admin Options & Pricing | Product/commercial (Henry/Eric) |
| Compulsory vs optional route | Optional 4th route; direct membership preserved | Business rule/config (could later require programme) | Product stakeholder |
| Activity set per duration | Same set; optional per-option restriction | `FoundationalActivityOption` + option settings | Programme team |
| Final review | `finalReviewRequired=true` per version | Version settings | Programme/ops |
| Participant self-pause | Off by default | Version settings `allowParticipantPause` | Product |
| Early completion reward | No auto refund; policy flag `NONE` | Option/version settings + future billing work | Finance/commercial |
| Assessment scoring/content | Example seed only; config-driven | Admin assessment config | Programme team |
| Progression rules & plan mapping | Example rules referencing existing plans | Admin rules builder | Product/commercial |
| Multiple rule conflict policy | `SHOW_ALL` sorted priority | Version settings | Product |
| External integrations | Evidence/manual v1; webhook contract ready | Provider config/secrets | Partnerships |
| Agent/AM verification scope | Assigned only + per-assignment flags + independent approval guard | Staff assignment + version settings | Ops |
| Expiry/re-enrolment | Retain history; re-enrol allowed after expired/withdrawn; completed repeat configurable | Version settings | Product |
| Currency | GBP | Option currency field (future multi-currency) | Finance |
| Payment options (single vs monthly / 3-part) | Single payment per option in v1 | Future installment option on `FoundationalProgrammeOption` | Product/commercial (Eric) |
| Business nomination & reclaiming timing | Account-first registration ready; nomination endpoints/UI as follow-on slice | Follow-on `business-nomination` module | Product/ops |
| Notifications channels/timing | In-app + email; 48h due reminder/7d expiry | Notification service/config | Ops |

---

## 14. Appendices

### 14.1 Glossary (Plain English)

- **Foundational Access Programme** — the paid time-boxed programme of activities described in this plan. Not a pass, not a membership.
- **Enrolment** — one business’s participation record in a programme version/option (has dates, status, progress, history).
- **Programme version** — an immutable snapshot of programme content/settings. Editing creates a new draft version; published versions never change.
- **Activity** — one thing a business does inside or outside CHS (form, questionnaire, webinar, task, upload…).
- **Enrolment activity** — the business’s own copy/progress row for an activity.
- **Submission** — an immutable record of answers/evidence a business submits (each resubmission is a new attempt).
- **Verification** — the separate approval/rejection decision by a human or integration.
- **Option** — a participation duration/price choice inside a programme (e.g. 30 days/£90).
- **Route** — one of the four entry choices: Free Trial, Foundational Access Programme, Product Access Pass, Membership.
- **Shell profile** — a `BusinessProfile` row created at account signup that is not complete yet (`profileSetupCompletedAt=null`); enables existing payment/business plumbing before the setup form is filled.
- **Delivery location** — CHS, external, or hybrid for an activity.
- **Target (task engine)** — which route/plan(s) a standard task applies to (Trial, Membership plan/tier, Access pass).

### 14.2 Source Extraction Notes (What Was Read)

- **Foundational Access Programme doc:** purpose (understand business, identify needs, build foundation, connect opportunities); programme not exclusive to CHS; 30/60/90 discussion prices £90/£180/£270; one programme only; journey stages (discovery → account → route → route onboarding → progressive business info → dashboard → engagement/review); examples of information-gathering activities; four routes Option A recommended; external activities; admin control; implementation rules; developer spec parts A–N (admin dashboard, builder, external verification methods 1–5, 11 canonical activity states [mapping `NOT_STARTED` into `AVAILABLE`], progress rules, business dashboard, assessment/progression rules, completion/final statuses, 30+ entities, API suggestions, notifications/automation, 33-point acceptance checklist, open decisions).
- **Business Registration / Access Selection / Onboarding and Training doc:** entry sources (website, external pricing, MCOM redirect, AM/Agent, nomination/claim, campaigns/QR); two entry journeys (pricing-first vs direct Get Started); Google vs email+OTP registration; four routes details; access record fields; initial business setup (name, optional logo, postcode → local geography, sector) resumable; dashboard initialisation and permissions; dashboard experiences per route; Google Business claim separate from auth; nomination workflow; tasks vs initial setup separation; orientation/training; AM/Agent support; admin controls; resume/expiry exceptions; 20 deliverables & rules.
- **Meeting quick/full notes + transcript:** confirmed separation from passes, dynamic durations/prices, external/manual verification with AM/admin central records, task list targeting/analytics per group, account-first registration & locked setup dashboard, Google verification as task later, independent pass/programme dates, direct membership preserved, terminology “Business” over “Customer”, next steps including removing non-functional registration flow UI (already in progress), reward/refund early completion to be confirmed.

### 14.3 Example Seed Programme (Dev/Staging Only)

- Programme: **Foundational Access Programme** (`slug: foundational-access`), delivery HYBRID, status PUBLISHED in staging.
- Options: 30 days £90, 60 days £180, 90 days £270 (draft commercial values).
- Version 1 sections/activity examples:
  1. **Understanding Your Business** — Welcome/introduction form; Business identification form (name, type, contact — prefill existing profile fields to avoid duplicate data entry); Business profile activity (logo/description); Location & operations; Online presence (website/socials with conditional follow-up).
  2. **Understanding Business Needs** — Business needs questionnaire/assessment; budget/qualification activity; Current challenges.
  3. **Business Development Activities** — Training module; Practical task; External educational webinar (external URL + evidence + review); Campaign/challenge activity (external).
  4. **Assessment & Next Steps** — Final assessment; Programme review/final outcome.
- Example progression rules (admin-editable, referencing real plans from DB):
  - IF `assessment.online_presence < 50` THEN `FURTHER_DEVELOPMENT` / Account Manager support.
  - IF `answer.needs_support includes_any ["visibility","marketing"]` AND `assessment.promotion_needs >= 60` THEN recommend configured **Product Access Pass** (e.g. Mall + Rewards pass) with message.
  - IF `assessment.loyalty_needs >= 60` AND `assessment.promotion_needs >= 50` THEN recommend configured **Membership** plan/tier (e.g. Gold Pro+) with message.
  - IF multiple needs AND high readiness THEN recommend configured Gold-tier membership (primary) + pass/training (secondary).

### 14.4 Visual Companion

Open [`docs/foundational-access-programme-architecture.html`](./foundational-access-programme-architecture.html) in any modern browser. It is fully self-contained (no network/build step) and contains animated, interactive views of:
- the four routes and three commercial concepts,
- two onboarding journeys (pricing-first vs direct) with step-through explanations,
- layered architecture and codebase “reuse vs add” map,
- activity/enrolment state machines with clickable statuses,
- data model explorer and version pinning,
- animated sequence flows (payment/enrolment, external verification, recommendation→purchase, task targeting),
- a route simulator explaining exactly what each route activates and locks,
- non-regression guardrails and edge cases.

### 14.5 Quick File Reference

| Purpose | Path/Model |
|---|---|
| Existing task engine | `apps/backend/src/task/*`, `TaskDefinition`, `UserTaskAssignment` |
| Legacy 90-day programme | `apps/backend/src/programme/*`, `BusinessProgramme`, `ProgrammePhase` |
| Membership/pricing | `apps/backend/src/pricing/*`, `apps/backend/src/admin/*`, `MembershipPlan*` |
| Access passes | `apps/backend/src/access/*`, `AccessPlan`, `AccessPurchase` |
| Payments | `apps/backend/src/payment/*`, `BillingTransaction`, `PaymentOutbox` |
| Auth | `apps/backend/src/auth/*`, `apps/frontend/src/pages/LoginPage.tsx` |
| Registration/onboarding UI | `apps/frontend/src/pages/getstarted/BusinessOnboarding.tsx` (legacy), new `pages/onboarding/*` |
| Dashboard gate/nav | `apps/frontend/src/pages/Dashboard.tsx` |
| Admin shell | `apps/frontend/src/pages/AdminDashboard.tsx`, `components/AdminLayout.tsx`, `components/admin/*` |
| DB schema | `apps/backend/prisma/schema.prisma` |

---

*This plan is deliberately explicit so any engineer can implement a slice without guessing. If a decision in §13 is confirmed differently, update the config/default and the affected section only — the additive architecture stays the same.*
