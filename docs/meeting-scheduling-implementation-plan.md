# Cross-Platform Meeting Scheduling — Implementation Plan

**Scope:** Business ↔ Account Manager, Business ↔ Consultant, Account Manager ↔ Consultant meetings across
Central Hub Solution (CHS) and 247GBS Affiliates.

**Repos / branches:** `central-hub-solution` (`dev`) and `247gbsaffiliates` (`dev`).

---

## 1. Summary of the solution

Meetings are a **link-only scheduling record** — no video integration is built. The organiser supplies a title,
description, date, start/end time, meeting link (Google Meet, Zoho, Teams, etc.) and an optional "reserve slot"
flag. The lifecycle is:

```
create ──► PENDING ──accept──► ACCEPTED ──complete──► COMPLETED
              │                  │  ▲
              │ reject(reason)   │  └──reschedule accept──┐
              ▼                  ▼                        │
           REJECTED        RESCHEDULE_PENDING ──accept─────┘
                               │  reject(reason)
                               ▼
                      previous status restored
              │                  │
              └──cancel──────────┴──► CANCELLED
```

### Key architectural decision: **CHS is the single source of truth for meetings**

CHS owns businesses, business owners, account-manager assignments, consultant/AM user accounts (central user
IDs) and admin. Both frontends already follow this pattern: 247GBS reads assigned businesses/tasks/wallets from
CHS's internal `/affiliate/...` endpoints using `x-api-key` (`AccountManagerService.centralGet/centralPost`,
`AffiliateClientService`, `AffiliateApiKeyGuard`).

So:

- **CHS backend** owns the `Meeting` domain, lifecycle, reservation/busy holds, notifications/email and admin
  queries. One database transaction enforces slot reservation across all roles — no distributed locking or
  two-way sync between databases.
- **CHS frontend** provides business-owner UI (`/dashboard/meetings`, Account Manager page, consultant search)
  and admin UI (user detail → Meetings tab).
- **247GBS backend** exposes an authenticated `/meetings` API that is a thin proxy to CHS's internal meeting API.
  It resolves the local 247 user → central `mcomUserId`, validates local business relationships where that data
  lives only in 247, and passes upstream 4xx errors through (including `409 MEETING_SLOT_UNAVAILABLE`).
- **247GBS frontend** provides shared Meetings UI for Account Managers and Consultants, plus contextual
  "Schedule meeting" buttons on existing business/consultant cards.

Why not put meetings in 247GBS: business owners cannot log into 247GBS, CHS admin lives in CHS, and reservation
conflicts must be checked atomically across business/AM/consultant participants. Why not build a new sync layer:
the existing internal API key bridge already does exactly this for account-manager businesses/tasks.

### Scope boundaries

| Capability | In scope |
|---|---|
| Business owner ↔ assigned Account Manager (both can initiate) | Yes |
| Business owner ↔ Consultant (both can initiate; business searches consultant by name/email) | Yes |
| Account Manager ↔ Consultant (both can initiate) | Yes |
| Business owner ↔ Agent | No (not requested; schema can be extended later) |
| Create/accept/reject/postpone/accept-reject postponement/cancel/complete | Yes |
| Reserve slot → blocks overlapping meetings for participants until released | Yes |
| Admin views a business's or account manager's meeting schedule | Yes (read-only) |
| Video-conferencing creation / calendar OAuth sync | No — link-only |

### Assumptions recorded up front

1. **Reservation semantics:** `reserveSlot = true` books the time as busy for **both participants** as soon as
   the meeting is created (even while `PENDING`) and blocks any overlapping meeting involving either participant
   until the meeting is rejected, cancelled, completed or moved by an accepted reschedule. Non-reserved meetings
   may overlap other non-reserved meetings, but any new meeting overlapping an active reserved hold is rejected.
2. **Postponement:** the postponer proposes a new start/end (and optionally a new meeting link/reason). The other
   participant accepts or rejects with a reason. While the proposal is pending, the original slot stays held; if
   the proposal requests a reservation, the proposed slot is tentatively held too. Accepting swaps the holds;
   rejecting releases only the proposed hold and restores the previous status/date.
3. **Reject reasons are required** for initial invites and reschedule proposals. Cancellation reason is optional.
   Both participants can cancel/complete; admin is read-only.
4. **Existing 247GBS consultant "Sessions" (`appointments` module) are unified into the new Meeting feature**, not
   kept as a second parallel calendar. The existing "convert session to task" capability is preserved via a link
   table in 247GBS.
5. **Consultant-initiated business meetings** are limited to businesses the consultant is associated with in
   247GBS (existing `useConsultantBusinesses` assignments/prospects list) — prevents unsolicited targeting.
   Business-initiated consultant meetings use the existing CHS affiliate directory search (add name/email search).
   AM ↔ consultant scheduling allows selecting active linked consultants/account managers.

---

## 2. Roles, initiation and authorization matrix

All participant identities use **CHS user IDs**. 247 users store this as `mcomUserId`.

| Actor | Target | Allowed when | Derived `MeetingType` |
|---|---|---|---|
| Business owner (CHS JWT) | Account Manager | Target is `business.accountManagerId`, active, not deleted | `BUSINESS_ACCOUNT_MANAGER` |
| Business owner | Consultant | Target has role `CONSULTANT`, active, not deleted (found via directory search) | `BUSINESS_CONSULTANT` |
| Account manager (internal API) | Business owner | Business exists and `business.accountManagerId === actorId` | `BUSINESS_ACCOUNT_MANAGER` |
| Account manager | Consultant | Target has role `CONSULTANT`, active | `ACCOUNT_MANAGER_CONSULTANT` |
| Consultant (internal API) | Business owner | Business exists; 247 verifies consultant is associated with it (assignment/prospect) | `BUSINESS_CONSULTANT` |
| Consultant | Account manager | Target has role `ACCOUNT_MANAGER`, active | `ACCOUNT_MANAGER_CONSULTANT` |
| Admin (CHS JWT) | Any meeting | Read-only list/detail, filtered or all | — |

Additional rules enforced in the service layer:

- Business actor's `businessId` is always derived server-side from `req.user.businessId` (and active
  `BusinessProfile`), never trusted from the request body.
- Internal 247 endpoints take the central user id from the path, but **247 derives it from the authenticated
  local user's `mcomUserId`**, never from a browser-supplied id. If `mcomUserId` is null, return
  `409 CENTRAL_ACCOUNT_NOT_LINKED` (same UX as `AccountManagerService.getAssignedBusinesses`).
- Any meeting read/mutation requires the actor to be a `MeetingParticipant` (404/403 otherwise). Admin endpoints
  require `JwtAuthGuard + RolesGuard @Roles(Role.ADMIN)`.
- Targeted business/consultant/AM users must be non-deleted and active. Self-meetings are rejected (roles differ).
- Meeting access is based on stored participants, not the current `accountManagerId`: reassigning a business's
  AM does not give the new AM access to old meetings; admin retains visibility of history.
- 247 people pickers only list users with role `CONSULTANT`/`ACCOUNT_MANAGER`, active status and non-null
  `mcomUserId` so they can actually receive and respond in 247GBS.

---

## 3. Meeting lifecycle & state machine

### Statuses

`PENDING`, `ACCEPTED`, `RESCHEDULE_PENDING`, `COMPLETED`, `CANCELLED`, `REJECTED`.

`RESCHEDULE_PENDING` is a real meeting status; the detailed counterproposal lives in
`MeetingRescheduleProposal` (only one `PENDING` proposal per meeting; `previousStatus` stored on the proposal so
rejection restores `PENDING` or `ACCEPTED` exactly).

### Transitions

| Current status | Action | Actor | Next status | Side effects |
|---|---|---|---|---|
| `PENDING` | Accept | Counterparty (not creator) | `ACCEPTED` | `acceptedAt`; event; notify creator; re-check overlapping holds |
| `PENDING` | Reject (`reason` required) | Counterparty | `REJECTED` | `rejectionReason`, `rejectedAt`; release all active holds; event; notify creator |
| `PENDING` | Postpone / propose new time | Either participant | `RESCHEDULE_PENDING` | Proposal created (`previousStatus=PENDING`); optional tentative holds; event; notify other |
| `PENDING` | Cancel (`reason?`) | Either participant | `CANCELLED` | release holds; event; notify other |
| `ACCEPTED` | Postpone | Either participant | `RESCHEDULE_PENDING` | Proposal (`previousStatus=ACCEPTED`); optional tentative holds; notify other |
| `ACCEPTED` | Complete | Either participant | `COMPLETED` | `completedAt/By`; release holds; event; notify other |
| `ACCEPTED` | Cancel | Either participant | `CANCELLED` | release holds; event; notify other |
| `RESCHEDULE_PENDING` | Respond `ACCEPT` | Counterparty of proposal (not proposer) | `ACCEPTED` | Re-check conflict under locks; move meeting start/end/url, swap holds (release old, promote proposed); event; notify proposer |
| `RESCHEDULE_PENDING` | Respond `REJECT` (`reason` required) | Counterparty of proposal | Proposal `previousStatus` (`PENDING`/`ACCEPTED`) | Release proposed holds, keep original slot/holds; proposal `REJECTED`; event; notify proposer |
| `RESCHEDULE_PENDING` | Postpone again | Same proposer only | `RESCHEDULE_PENDING` | Supersede old pending proposal (`SUPERSEDED`, release its holds), create new one |
| `RESCHEDULE_PENDING` | Cancel | Either participant | `CANCELLED` | Release all holds including proposal holds; supersede pending proposal; notify other |
| `COMPLETED` / `CANCELLED` / `REJECTED` | Any action | — | — | `409 { code: 'INVALID_MEETING_TRANSITION', currentStatus }` |

Common validation errors should carry stable codes: `MEETING_SLOT_UNAVAILABLE`,
`INVALID_MEETING_TRANSITION`, `RESCHEDULE_ALREADY_PENDING`, `MEETING_NOT_FOUND`,
`MEETING_FORBIDDEN`, `INVALID_MEETING_TIME_RANGE`, `INVALID_MEETING_URL`.

### Detail editing

Add a lightweight `PATCH /meetings/:id` (`title`, `description`, `meetingUrl`) for participants while the meeting
is non-terminal (`PENDING`, `ACCEPTED`, `RESCHEDULE_PENDING`). It cannot change participants or times (use
reschedule). Events record `UPDATED`.

---

## 4. Reservation / busy-slot model

### Tables/models

`Meeting` stores `reserveSlot Boolean`. `MeetingBusyHold` is the source of truth for conflict checks:

- One `ACTIVE` hold per participant (2 total) when a reserved meeting is created.
- Holds carry `source`: `MEETING` (current/active schedule) or `RESCHEDULE_PROPOSAL` (tentative proposed slot),
  optional `rescheduleProposalId`, `status ACTIVE|RELEASED`, `releasedAt`, `startAt`, `endAt`.
- A pending reschedule with `reserveSlot=true` creates two `RESCHEDULE_PROPOSAL` holds in addition to the original
  `MEETING` holds. Accept releases original holds and promotes the proposal holds to `MEETING`; reject releases
  proposal holds only; cancel/complete/reject/cancel releases everything.
- `reserveSlot=false` creates no new holds, but still rejects creation/reschedule/accept if it overlaps an
  existing `ACTIVE` hold for either participant (reserved time is busy for that person).
- Two non-reserved meetings may overlap; this is allowed and means "no calendar commitment was requested".

### Conflict check (atomic)

All write operations that change a slot or hold run inside an interactive Prisma transaction:

1. Sort the two participant user IDs.
2. Acquire `pg_advisory_xact_lock(hashtext(userId))` for each (serialises concurrent bookings per participant;
   avoids deadlocks via sorted order).
3. Overlap query against `MeetingBusyHold`:
   `status = 'ACTIVE' AND userId IN (...) AND startAt < newEnd AND endAt > newStart` excluding holds belonging
   to the same meeting (or the proposal being accepted).
4. If any conflict → `409` with `{ code: 'MEETING_SLOT_UNAVAILABLE', conflicts: [{ startAt, endAt }] }` (return
   busy ranges only — never leak other meeting titles/participants).
5. Otherwise create/update meeting + holds + event + proposal atomically.

Add indexes `(userId, status, startAt, endAt)` on holds. Optional defence-in-depth in the migration:
`btree_gist` exclusion constraint on active holds (`userId =`, `tstzrange(startAt,endAt,'[)') &&`) if the
Postgres instance permits the extension; the advisory-lock transaction check remains the primary guarantee.

### Availability endpoint

`GET .../meetings/availability?from&to&counterpartyUserId?` returns active busy ranges for the actor and
(optionally) the counterparty as `{ busy: [{ startAt, endAt }] }`, so the date/time picker can show/disallow
reserved times. It never exposes meeting titles or ids.

### Time rules

- Store `startAt` / `endAt` as UTC `timestamptz`; reject `endAt <= startAt`, duration < 15 min or > 12 hours, and
  past start times on create/reschedule (small server clock skew tolerance ~60s). Persist `timezone` (default
  `Europe/London`) for display/emails. Frontends convert local `datetime-local`/date+time inputs to ISO UTC and
  render consistently in `Europe/London` with label.
- Meeting link: optional at creation (a link can be added later via `PATCH`), validated as `http(s)` URL max 2048
  chars, no `javascript:`/data URLs. Display with `target="_blank" rel="noopener noreferrer"`.

---

## 5. CHS data model (Prisma)

Add to `apps/backend/prisma/schema.prisma` and create a migration via `prisma migrate dev --name add_meetings`
(plus raw SQL for partial unique index):

```prisma
enum MeetingType {
  BUSINESS_ACCOUNT_MANAGER
  BUSINESS_CONSULTANT
  ACCOUNT_MANAGER_CONSULTANT
}

enum MeetingStatus {
  PENDING
  ACCEPTED
  RESCHEDULE_PENDING
  COMPLETED
  CANCELLED
  REJECTED
}

enum MeetingParticipantRole {
  BUSINESS_OWNER
  ACCOUNT_MANAGER
  CONSULTANT
}

enum MeetingRescheduleStatus {
  PENDING
  ACCEPTED
  REJECTED
  SUPERSEDED
}

enum MeetingBusyHoldStatus {
  ACTIVE
  RELEASED
}

enum MeetingBusyHoldSource {
  MEETING
  RESCHEDULE_PROPOSAL
}

enum MeetingEventType {
  CREATED
  UPDATED
  ACCEPTED
  REJECTED
  RESCHEDULE_PROPOSED
  RESCHEDULE_ACCEPTED
  RESCHEDULE_REJECTED
  RESCHEDULE_SUPERSEDED
  CANCELLED
  COMPLETED
}

model Meeting {
  id                 String       @id @default(uuid())
  type               MeetingType
  businessId         String? // required for types involving a business; optional context for AM↔consultant
  business           BusinessProfile? @relation(fields: [businessId], references: [id], onDelete: SetNull)
  title              String
  description        String?
  meetingUrl         String?
  startAt            DateTime
  endAt              DateTime
  timezone           String       @default("Europe/London")
  reserveSlot        Boolean      @default(false)
  status             MeetingStatus @default(PENDING)
  createdByUserId    String
  createdBy          User         @relation("MeetingCreator", fields: [createdByUserId], references: [id])
  acceptedAt         DateTime?
  rejectedAt         DateTime?
  rejectionReason    String?
  cancelledAt        DateTime?
  cancelledByUserId  String?
  cancellationReason String?
  completedAt        DateTime?
  completedByUserId  String?
  externalRef        String?      @unique // e.g. "247-appointment:<uuid>" for legacy backfill idempotency
  participants       MeetingParticipant[]
  rescheduleProposals MeetingRescheduleProposal[]
  busyHolds          MeetingBusyHold[]
  events             MeetingEvent[]
  createdAt          DateTime     @default(now())
  updatedAt          DateTime     @updatedAt

  @@index([businessId, startAt])
  @@index([status, startAt])
  @@index([createdByUserId])
}

model MeetingParticipant {
  id        String                 @id @default(uuid())
  meetingId String
  meeting   Meeting                @relation(fields: [meetingId], references: [id], onDelete: Cascade)
  userId    String
  user      User                   @relation("MeetingParticipant", fields: [userId], references: [id], onDelete: Cascade)
  role      MeetingParticipantRole
  createdAt DateTime               @default(now())

  @@unique([meetingId, userId])
  @@index([userId, meetingId])
}

model MeetingRescheduleProposal {
  id                 String                  @id @default(uuid())
  meetingId          String
  meeting            Meeting                 @relation(fields: [meetingId], references: [id], onDelete: Cascade)
  proposedByUserId   String
  proposedStartAt    DateTime
  proposedEndAt      DateTime
  proposedMeetingUrl String?
  reason             String?
  reserveSlot        Boolean                 @default(false)
  previousStatus     MeetingStatus
  status             MeetingRescheduleStatus @default(PENDING)
  respondedByUserId  String?
  responseReason     String?
  respondedAt        DateTime?
  createdAt          DateTime                @default(now())
  updatedAt          DateTime                @updatedAt

  @@index([meetingId, status])
}

model MeetingBusyHold {
  id                   String                 @id @default(uuid())
  meetingId            String
  meeting              Meeting                @relation(fields: [meetingId], references: [id], onDelete: Cascade)
  userId               String
  startAt              DateTime
  endAt                DateTime
  status               MeetingBusyHoldStatus  @default(ACTIVE)
  source               MeetingBusyHoldSource  @default(MEETING)
  rescheduleProposalId String?
  releasedAt           DateTime?
  createdAt            DateTime               @default(now())

  @@index([userId, status, startAt, endAt])
  @@index([meetingId, status])
}

model MeetingEvent {
  id          String           @id @default(uuid())
  meetingId   String
  meeting     Meeting          @relation(fields: [meetingId], references: [id], onDelete: Cascade)
  type        MeetingEventType
  actorUserId String
  reason      String?
  metadata    Json?
  createdAt   DateTime         @default(now())

  @@index([meetingId, createdAt])
}
```

Add reverse relation fields to `User` (`meetingsCreated`, `meetingParticipations`) and
`BusinessProfile` (`meetings`). Raw SQL in the migration for:

```sql
CREATE UNIQUE INDEX IF NOT EXISTS "meeting_reschedule_one_pending_per_meeting"
ON "MeetingRescheduleProposal" ("meetingId") WHERE status = 'PENDING';
```

---

## 6. CHS backend API & modules

New module `apps/backend/src/meetings/` (register in `app.module.ts`, import `PrismaModule`, `MailModule`):

```
meetings/
  meetings.module.ts
  meetings.controller.ts            # business owner JWT API: /meetings
  affiliate-meetings.controller.ts  # internal 247 API: /affiliate/users/:actorUserId/meetings
  admin-meetings.controller.ts      # admin API: /admin/meetings
  meetings.service.ts               # state machine, policy, transactions, holds
  meeting-policy.service.ts         # actor/target relationship validation
  meeting-notifications.service.ts  # CHS notification rows + MailService emails
  dto/create-meeting.dto.ts
  dto/update-meeting.dto.ts
  dto/respond-meeting.dto.ts
  dto/propose-reschedule.dto.ts
  dto/respond-reschedule.dto.ts
  dto/cancel-meeting.dto.ts
  dto/find-meetings.dto.ts
  meetings.service.spec.ts
```

### Shared request DTO (create)

```ts
{
  counterpartyType: 'ACCOUNT_MANAGER' | 'CONSULTANT' | 'BUSINESS';
  counterpartyUserId?: string; // required for ACCOUNT_MANAGER / CONSULTANT
  businessId?: string;         // required when counterpartyType === 'BUSINESS';
                               // optional business context for AM ↔ CONSULTANT
  title: string;               // 3..200 trim
  description?: string;        // max 5000
  meetingUrl?: string;         // http/https max 2048
  startAt: string;             // ISO UTC
  endAt: string;               // ISO UTC, > startAt, 15m..12h
  reserveSlot?: boolean;       // default false
  timezone?: string;           // default Europe/London
}
```

Other DTOs: `reject { reason: string /*required 2..1000*/ }`, `cancel { reason?: string }`,
`reschedule { startAt, endAt, meetingUrl?, reason?, reserveSlot? }` (default `reserveSlot` inherits meeting),
`respond-reschedule { decision: 'ACCEPT' | 'REJECT', reason? /*required on REJECT*/ }`.

### Endpoints

**CHS business API** (`@Controller('meetings')`, `JwtAuthGuard` + `RolesGuard @Roles(Role.BUSINESS)` or role check
in service with `req.user.businessId`; all derive actor/business from JWT):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/meetings` | Paginated own meetings; filters `status`, `type`, `from`, `to`, `upcoming`, `page`, `limit` |
| GET | `/api/v1/meetings/summary` | Counts: needs my response, pending reschedules, upcoming accepted, completed, cancelled |
| GET | `/api/v1/meetings/availability?from&to&counterpartyUserId` | Busy ranges only |
| POST | `/api/v1/meetings` | Create invite (reserved holds created atomically) |
| GET | `/api/v1/meetings/:id` | Detail with participants, business, pending reschedule, events |
| PATCH | `/api/v1/meetings/:id` | Edit title/description/meetingUrl |
| POST | `/api/v1/meetings/:id/accept` | Accept pending invite |
| POST | `/api/v1/meetings/:id/reject` | Reject with required reason |
| POST | `/api/v1/meetings/:id/reschedule` | Propose new time range (postpone) |
| POST | `/api/v1/meetings/:id/reschedule/:proposalId/respond` | Counterparty accepts/rejects proposal |
| POST | `/api/v1/meetings/:id/cancel` | Cancel meeting |
| POST | `/api/v1/meetings/:id/complete` | Mark done |

**CHS internal API for 247** (`@Controller('affiliate/users/:actorUserId/meetings')`,
`@UseGuards(AffiliateApiKeyGuard)`): same operations, plus `GET .../summary`, `GET .../availability`,
`GET .../counterparties?role=&search=&businessId=`. The service resolves `actorUserId` to a central user and
requires role `ACCOUNT_MANAGER` or `CONSULTANT` (active/non-deleted). Counterparties response is role-aware:
people (active linked consultants / account managers matching `search`) and, for AMs, assigned businesses from
the existing assignment service; 247 supplies consultant-associated businesses from its own acquisition data.
Add `userId`/owner info where useful, or let `counterpartyType: 'BUSINESS' + businessId` resolve the owner in CHS.

**CHS admin API** (`@Controller('admin/meetings')`, `JwtAuthGuard + RolesGuard @Roles(Role.ADMIN)`):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/meetings` | All meetings; filters `userId`, `businessId`, `type`, `status`, `from`, `to`, `page`, `limit`. `userId` matches either participant; `businessId` matches meeting business |
| GET | `/api/v1/admin/meetings/:id` | Full detail incl. events, proposals, holds (read-only) |

### Response shape (shared by CHS and 247 proxy)

```ts
{
  id: string;
  type: 'BUSINESS_ACCOUNT_MANAGER' | 'BUSINESS_CONSULTANT' | 'ACCOUNT_MANAGER_CONSULTANT';
  status: 'PENDING' | 'ACCEPTED' | 'RESCHEDULE_PENDING' | 'COMPLETED' | 'CANCELLED' | 'REJECTED';
  title: string;
  description: string | null;
  meetingUrl: string | null;
  startAt: string; endAt: string; timezone: string;
  reserveSlot: boolean;
  business: { id: string; businessName: string } | null;
  createdByUserId: string;
  participants: Array<{ userId: string; role: 'BUSINESS_OWNER'|'ACCOUNT_MANAGER'|'CONSULTANT'; name: string; email: string }>;
  pendingReschedule: {
    id: string; proposedByUserId: string; proposedBy: { name: string; role: string };
    proposedStartAt: string; proposedEndAt: string; proposedMeetingUrl: string | null;
    reason: string | null; reserveSlot: boolean; createdAt: string;
  } | null;
  rescheduleHistory?: Array<{ id, status, proposedStartAt, proposedEndAt, reason, responseReason, ... }>;
  events?: Array<{ id, type, actorUserId, reason, metadata, createdAt }>; // detail
  acceptedAt; rejectedAt; rejectionReason;
  cancelledAt; cancelledByUserId; cancellationReason;
  completedAt; completedByUserId;
  createdAt; updatedAt;
}
```

### Notifications & email (best-effort, after commit)

`MeetingNotificationsService` follows the existing `Promise.allSettled` pattern in
`account-manager-assignment.service.ts` / `affiliate-task.service.ts`:

- Create CHS `Notification` row(s) (`type: 'meeting'`, `userId`, `businessId`, `data: { meetingId, status }`)
  for the business owner and the counterparty's central `userId`. Extend `NotificationService.createNotification`
  to accept optional `data` (model already has `data Json?`).
- Email both participants via `MailService.send` on create/accept/reject/reschedule/respond/cancel/complete.
  Include title, formatted date/time (`Europe/London`), counterparty name, meeting link, actor and reason when
  applicable; escape HTML user fields. Links: CHS `${FRONTEND_URL}/dashboard/meetings`, 247
  `${AFFILIATE_FRONTEND_URL}/dashboard/{account-manager|consultant}/meetings`. Add `AFFILIATE_FRONTEND_URL` to
  CHS `.env.example` (default `http://localhost:7089`).
- 247GBS has no persistent notification store today; its Meetings page uses `GET /meetings/summary` for pending
  action counts/badges and refetches on mutations. (Optional later: wire an event to the 247 notification centre.)

### Directory search extension (business → consultant)

Existing CHS business page `DashboardAccountManager.tsx` lists "Affiliates near you" via
`GET /business/affiliate/affiliates` (`AffiliateDirectoryService.listNearbyAffiliates`) with role filters but no
name/email search. Add:

1. `NearbyAffiliatesQueryDto.search?: string` (`@IsOptional @IsString @MaxLength(100)`), pass through controller
   and service; filter candidates by `name` or `email` case-insensitive (before affinity ranking); include
   `search` in response `filters`.
2. `businessApi.getNearbyAffiliates` / `useNearbyAffiliates` params add `search`; `NearbyAffiliate` already has
   `userId`, `email`, `name`, `role`.
3. In CHS directory UI add a debounced search box; add a **Schedule meeting** button on cards where
   `role === 'CONSULTANT'` (and on the meeting creation modal's counterparty picker). Search calls with
   `role=CONSULTANT&search=...`; backend policy still enforces target eligibility.

No change needed to `AffiliateDirectoryService` skills lookup for name/email search since names/emails are in CHS.

---

## 7. 247GBS backend changes

### New module `apps/api/src/meetings/`

```
meetings/
  meetings.module.ts        # HttpModule + UsersModule (+ TypeOrmModule for Task/ConversionLink if keeping conversion)
  meetings.controller.ts    # JwtAuthGuard, RolesGuard, @Roles(ACCOUNT_MANAGER, CONSULTANT)
  meetings.service.ts       # resolve actor -> mcomUserId, validation, proxy, counterparties, summary
  central-meetings.client.ts # MCOM_CENTRAL_URL + INTERNAL_API_KEY calls (mirrors AccountManagerService)
  dto/*.dto.ts              # same create/action DTOs with class-validator
  meeting-task-conversion.entity.ts # optional/local table for task conversion
  meetings.service.spec.ts
```

- Controller routes (under global `/api/v1`):
  `GET /meetings`, `GET /meetings/summary`, `GET /meetings/counterparties`, `GET /meetings/availability`,
  `POST /meetings`, `GET /meetings/:id`, `PATCH /meetings/:id`, and actions `accept`, `reject`, `reschedule`,
  `reschedule/:proposalId/respond`, `cancel`, `complete`. Optional `POST /meetings/:id/convert-to-task`.
- **Actor resolution:** controller gets local `req.user.userId`; service loads local user
  (`usersService.findOne`), requires `mcomUserId` else `409 CENTRAL_ACCOUNT_NOT_LINKED`, then calls CHS internal
  endpoints with that central id. Never accept actor id from request body.
- **Proxy client:** reuse `MCOM_CENTRAL_URL` + `INTERNAL_API_KEY` headers `x-api-key` (same as
  `account-manager.service.ts`). Pass through 4xx `{ code, message, ... }` bodies with same status; network/5xx
  become `503 CENTRAL_UNAVAILABLE`; timeout ~12–15s. Validate DTOs with global `ValidationPipe` (already
  `whitelist/forbidNonWhitelisted`).
- **Counterparties (`GET /meetings/counterparties?search=&role=`):**
  - AM: people = active local users role `CONSULTANT` with non-null `mcomUserId` (search name/email);
    businesses = existing `getAssignedBusinesses` (CHS-backed).
  - Consultant: people = active local users role `ACCOUNT_MANAGER` with non-null `mcomUserId`; businesses =
    local `business-acquisition` assignments/prospects with `centralBusinessId` (same source as
    `useConsultantBusinesses`). Also expose `accountManagerName` / central id for convenience if desired.
  - Before proxying a consultant-created `BUSINESS` meeting, 247 verifies the business is in the consultant's
    allowed assignment/prospect list (and for AM-created `BUSINESS`, CHS independently verifies
    `business.accountManagerId === actorId`).
- **Add `error normalization`** matching existing patterns (`requestErrors` in web) so `MEETING_SLOT_UNAVAILABLE`
  and validation details surface inline in UI.

### Unifying existing consultant `appointments` / Sessions

Current state on 247 `dev`: `apps/api/src/appointments/` + migration `202611120001_add_appointments.sql` +
consultant `/dashboard/consultant/sessions` UI + `useAppointments` + `BookAppointmentModal` /
`AppointmentDetailsModal` / `ConvertSessionToTaskModal`, and consultant dashboard stats.

Plan:

1. Implement new `/meetings` proxy + `Meetings` UI for consultants (and AMs) as above.
2. **Backfill** existing `appointments` rows (if any environment has them) into CHS `Meeting`:
   - Add idempotent internal CHS endpoint or one-off script using `externalRef = "247-appointment:<appointmentId>"`.
   - Resolve `consultantId` local -> `mcomUserId` (skip/flag rows without link), `clientBusinessId` -> CHS business
     owner, `type = BUSINESS_CONSULTANT`, `reserveSlot = false`.
   - Status mapping: `SCHEDULED`/`RESCHEDULED`/`IN_PROGRESS` -> `ACCEPTED` (record legacy status in event
     metadata), `COMPLETED` -> `COMPLETED`, `CANCELLED` -> `CANCELLED`; `notes` -> `description`,
     `scheduledAt` + `durationMinutes` -> `startAt`/`endAt`.
   - Add local 247 table `meeting_task_conversions` (`meetingId` unique central uuid, `taskId`, `convertedByUserId`,
     `convertedAt`) and seed rows from legacy `appointments.convertedTaskId` where present.
3. **Convert-to-task**: move the existing conversion logic from `AppointmentsService.convertToTask` into a
   meetings endpoint/service path in 247: fetch meeting from CHS, require actor participant with consultant/AM
   role, reject terminal-invalid states / already-converted, create task via existing `TasksService.create` with
   `centralBusinessId` and EUR budget, store/return conversion link. Preserve response codes (`409` already
   converted with `taskId`).
4. **UI cutover:** point consultant sidebar to `/dashboard/consultant/meetings` (new shared Meetings workspace)
   or repurpose `/dashboard/consultant/sessions` to render the new workspace; keep "/sessions" redirect for old
   links. Adapt `ConvertSessionToTaskModal` to operate on `Meeting` type. Update consultant dashboard stats to
   `useMeetings({ limit: 10 })` / summary. Remove `useAppointments` / old booking & details modals after cutover
   (keep legacy `/appointments` API + table for a rollback window; mark deprecated; drop later).

---

## 8. Frontend workstreams

### 8.1 CHS business dashboard

Add services/hooks (`apps/frontend/src/services/meetings/` or extend `services/business` pattern):
`getMeetings`, `getSummary`, `getAvailability`, `createMeeting`, `getMeeting`, `updateMeeting`, `acceptMeeting`,
`rejectMeeting`, `rescheduleMeeting`, `respondReschedule`, `cancelMeeting`, `completeMeeting` + React Query
hooks and query invalidation on mutations. Types mirror response shape above.

New components (`apps/frontend/src/components/meetings/`):

- `ScheduleMeetingModal.tsx` — fields: counterparty (`My account manager` or searchable consultant picker backed
  by `/business/affiliate/affiliates?role=CONSULTANT&search=`), title, description, meeting URL (URL validation +
  placeholder `https://meet.google.com/...`), date, start time, end time (validate end > start), timezone label,
  **Reserve this time** checkbox with helper text ("Blocks this slot for both participants until the meeting is
  cancelled or moved"). Show inline 409 conflict messages.
- `MeetingDetailsModal.tsx` — read-only summary + status actions by role/status: Accept / Reject (reason modal),
  Postpone (new date/start/end/reschedule reason/reserve option), Respond to reschedule (old vs proposed slot,
  Accept / Reject with reason), Cancel (reason), Mark as done. Link opens in new tab. Timeline/events and
  rejection/cancellation reasons displayed.
- `MeetingsList` / `MeetingCard` shared between dashboard and admin read-only if useful.

Integrate:

- `Dashboard.tsx`: add `'meetings'` to `DASHBOARD_TABS`, add Sidebar NavItem "Meetings" (Calendar icon), render
  `<DashboardMeetings />` for `activeTab === 'meetings'`. Route `/dashboard/meetings` works via existing pathTab.
  Also add mobile bottom sheet/tab mapping if applicable (check `sheet` nav).
- `DashboardAccountManager.tsx`:
  - On assigned manager card add **Schedule meeting** button (opens modal preselected `counterpartyType:
    'ACCOUNT_MANAGER'`, `counterpartyUserId: manager.userId`); hide/disable if no manager.
  - In "Affiliates near you" add debounced name/email search box; add **Schedule meeting** button on consultant
    cards (`role === 'CONSULTANT'`) opening modal preselected consultant. Keep existing chat/delegate/rate actions.
- `DashboardMeetings.tsx` new: tabs/filters (Needs action, Upcoming, Pending, Completed, Cancelled/Rejected, All),
  search, summary counts, "New meeting" button (opens counterparty picker modal).
- Use existing Tailwind/lucide/motion patterns and modal helper patterns from `DashboardAccountManager.tsx`.
- Time helpers: create/test `lib/meetingTime.ts` converting local date/time inputs to UTC ISO and formatting in
  `Europe/London`; handle DST and display timezone explicitly.

### 8.2 CHS admin

- `UserManagementPanel.tsx`: add a "Meetings" button/action on **BusinessTable** and **AccountManagerTable** rows
  (and optionally ConsultantTable) next to View; navigates to `/admin/users/:userId?tab=meetings`.
- `AdminUserDetail.tsx`: add `meetings` to `TabKey`; show tab for roles `BUSINESS`, `ACCOUNT_MANAGER`,
  `CONSULTANT` (or any user with meetings); initialize active tab from `?tab=` query param (React Router
  `useSearchParams`); new `AdminUserMeetingsTab.tsx` fetch via new admin hook `useAdminMeetings({ userId })` /
  `GET /admin/meetings?userId=...` (avoid bloating cached `ADMIN_FULL_PROFILE_SQL`); filters upcoming/past/status,
  read-only detail modal showing participants, business, link, reserved flag, status history, reasons. Add a
  quick link in Overview/Quick links if useful.
- `services/admin/index.ts`, `hooks.ts`, `types.ts`: add `AdminMeeting` types and hooks. No mutation actions for
  admin (read-only requirement).

### 8.3 247GBS Account Manager & Consultant dashboards

Shared UI under `apps/web/components/meetings/` and hooks `apps/web/hooks/useMeetings.ts`:

- `useMeetings.ts`: types mirroring CHS response; query/mutation hooks for list, detail, summary, counterparties,
  availability, create, accept, reject, reschedule, respond, cancel, complete; error normalizer preserving `code`.
- `MeetingsWorkspace.tsx` (shared by AM/consultant with role-aware counterparty picker):
  - Header + "Schedule meeting" button; filter tabs (Needs action, Upcoming, Pending, Completed,
    Cancelled/Rejected, All) + search; summary counts.
  - Cards show title, counterparty/business, date/time (Europe/London), status badge, reserved badge, meeting link,
    pending reschedule banner and primary actions inline for fast handling.
  - `ScheduleMeetingModal.tsx` shared (counterparty picker: businesses + people from
    `GET /meetings/counterparties`; date/start/end/URL/reserve/description/title).
  - `MeetingDetailsModal.tsx` shared with lifecycle action modals (reject reason, reschedule, respond, cancel,
    complete, optional convert-to-task for consultant).
  - Role hint: AM can schedule with assigned businesses and consultants; consultant with associated businesses,
    account managers, and convert completed sessions to tasks.
- Pages/nav:
  - `apps/web/app/dashboard/account-manager/meetings/page.tsx`; add sidebar link "Meetings"
    (`/dashboard/account-manager/meetings`, icon calendar/event) in `account-manager/layout.tsx`; optionally
    dashboard summary card on `account-manager/page.tsx`.
  - `apps/web/app/dashboard/consultant/meetings/page.tsx`; add sidebar link "Meetings" in
    `consultant/layout.tsx`; redirect legacy `/dashboard/consultant/sessions` or replace it; update consultant
    dashboard `page.tsx` appointment stats.
- Contextual schedule buttons:
  - AM `account-manager/page.tsx` assigned business cards and/or `account-manager/businesses/page.tsx`: "Schedule
    meeting" preselecting that business.
  - AM `account-manager/agents/page.tsx`: "Schedule meeting" on consultant entries (consider adding
    `?scope=delegatable` toggle/label so consultants are discoverable).
  - Consultant `consultant/businesses/page.tsx` assignment rows: "Schedule meeting" preselecting business (and
    optionally its account manager if shown).
- Nav pending badge: small count from `/meetings/summary` (optional, cheap).

---

## 9. Implementation sequence (efficient ordering)

### Phase 1 — CHS backend foundation (do first; unblocks everything)

1. Add Prisma models/enums + migration; regenerate client; add indexes and partial unique index.
2. Build DTOs, `MeetingPolicyService`, `MeetingsService` state machine + transaction/reservation logic +
   `MeetingNotificationsService`.
3. Expose `/meetings` business API, `/affiliate/users/:actorUserId/meetings` internal API,
   `/admin/meetings` admin API; register module.
4. Extend affiliate directory endpoint with `search` (name/email).
5. Unit tests: policy matrix, state transitions, reservation/release/conflict cases, reschedule accept/reject,
   validation, admin filters, notifications best-effort failure.

### Phase 2 — CHS frontend (can start against Phase 1 API contract)

1. Meeting services/types/hooks + time helper.
2. `DashboardMeetings`, `ScheduleMeetingModal`, `MeetingDetailsModal`, lifecycle actions.
3. Account Manager page buttons (manager card + consultant directory search/schedule button).
4. Admin user list actions + `AdminUserDetail` Meetings tab + read-only detail.
5. Vitest component tests for form validation, status action rendering, time conversion, role visibility.

### Phase 3 — 247GBS backend + UI

1. `meetings` module/proxy/client/DTOs/counterparties/summary/availability; tests for actor mapping, missing
   `mcomUserId`, upstream 4xx passthrough, consultant-business relationship guard.
2. Shared `useMeetings` + `MeetingsWorkspace` + modals; AM and consultant pages/nav/context buttons.
3. Legacy consultant sessions cutover: backfill/idempotent import, `meeting_task_conversions` + convert-to-task
   endpoint, redirect sessions UI, update consultant dashboard; keep legacy module read-only/deprecated during
   rollback window.
4. 247 web tests for hooks/error normalization/action states (Jest already configured).

### Phase 4 — Integration QA, hardening, rollout

- Two-browser end-to-end QA scripts for all five flows:
  1. Business → AM → accept → reschedule → accept → complete.
  2. Business → AM → reject with reason; business → consultant search by name/email → schedule → consultant
     accept/reject/postpone.
  3. AM → business → reject/reschedule; AM → consultant → accept → complete.
  4. Consultant → business/AM; consultant reschedule; convert completed session to task.
  5. Reservation conflict: reserved meeting blocks overlapping meeting for both participants; no conflict after
     reject/cancel/move; two non-reserved overlap allowed; conflict on accept/reschedule when slot taken.
  6. Admin views meeting schedule for business and for AM/consultant; read-only.
  7. Timezone/DST check (Europe/London), meeting link validation/new-tab rendering, API key/auth failures.
- Deploy order: CHS migration + backend first → CHS frontend → 247 backend → 247 frontend. 247 proxy returns
  friendly `CENTRAL_UNAVAILABLE` if CHS not yet deployed; no schema migration needed in 247 except legacy
  conversion link/backfill if sessions data exists.
- Verify logs/metrics for 409 conflict rate, upstream errors, email deliverability; clean up legacy `appointments`
  code/table after rollback window.

---

## 10. File map (quick reference)

### CHS (`central-hub-solution`)

- Add: `apps/backend/prisma/migrations/<ts>_add_meetings/migration.sql`
- Edit: `apps/backend/prisma/schema.prisma`, `apps/backend/src/app.module.ts`, `.env.example`
- Add: `apps/backend/src/meetings/*` (module/controllers/service/policy/notifications/dto/spec)
- Edit: `apps/backend/src/notification/notification.service.ts` (optional `data`), `apps/backend/src/affiliate/dto/affiliate.dto.ts`,
  `apps/backend/src/affiliate/affiliate-business.controller.ts`, `apps/backend/src/affiliate/affiliate-directory.service.ts`
  (search param)
- Add: `apps/frontend/src/services/meetings/*`, `apps/frontend/src/components/meetings/*`,
  `apps/frontend/src/lib/meetingTime.ts`, `apps/frontend/src/components/admin/AdminUserMeetingsTab.tsx`
- Edit: `apps/frontend/src/pages/Dashboard.tsx`, `apps/frontend/src/components/DashboardAccountManager.tsx`,
  `apps/frontend/src/pages/AdminUserDetail.tsx`, `apps/frontend/src/components/admin/UserManagementPanel.tsx`,
  `apps/frontend/src/services/business/index.ts`, `apps/frontend/src/services/business/hooks.ts`,
  `apps/frontend/src/services/admin/index.ts`, `apps/frontend/src/services/admin/hooks.ts`,
  `apps/frontend/src/services/admin/types.ts`

### 247GBS (`247gbsaffiliates`)

- Add: `apps/api/src/meetings/*` (module/controller/service/central client/dto/spec)
- Add (legacy cutover): `apps/api/migrations/<ts>_meeting_task_conversions_and_appointment_links.sql`
- Edit: `apps/api/src/app.module.ts`; optionally `apps/api/src/business-acquisition/business-acquisition.service.ts`
  (include AM id/owner info in assignment/counterparty payload if needed)
- Add: `apps/web/hooks/useMeetings.ts`, `apps/web/components/meetings/*`,
  `apps/web/app/dashboard/account-manager/meetings/page.tsx`,
  `apps/web/app/dashboard/consultant/meetings/page.tsx`
- Edit: `apps/web/app/dashboard/account-manager/layout.tsx`, `apps/web/app/dashboard/account-manager/page.tsx`,
  `apps/web/app/dashboard/account-manager/agents/page.tsx`,
  `apps/web/app/dashboard/consultant/layout.tsx`, `apps/web/app/dashboard/consultant/page.tsx`,
  `apps/web/app/dashboard/consultant/businesses/page.tsx`, `apps/web/app/dashboard/consultant/sessions/page.tsx`
  (redirect/replace), `apps/web/package.json` only if needed, existing `hooks/useAppointments.ts` /
  `components/consultant/*` removed or adapted after cutover.

---

## 11. Definition of done

- All three participant pairs can create a meeting from both sides; both sides see it in their Meetings page.
- Accept/reject(reason), postpone(counterproposal), respond accept/reject(reason), cancel, complete work with
  consistent state across CHS and 247 and an audit event timeline.
- Reserved meetings block overlapping meetings for both participants; holds release on reject/cancel/complete and
  swap correctly on accepted reschedule; concurrent requests cannot double-book.
- Business can search consultants by name/email and schedule; business can schedule with assigned AM from the
  Account Manager page; AM/consultant contextual scheduling buttons work.
- Admin can open a business's or account manager's meeting schedule from the users list/detail and sees read-only
  history.
- Existing 247 consultant sessions are unified into Meetings with "convert to task" preserved; no duplicate
  scheduling surfaces.
- Unit tests (CHS backend, CHS web, 247 backend) pass; e2e/manual QA checklist passes; migrations deploy cleanly
  in CHS-first order.
