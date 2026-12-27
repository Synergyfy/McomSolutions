# Foundational Access Programme — Step-by-Step Walkthrough

> Local end-to-end guide with screenshots for Central Hub Solution and 247GBS Affiliates.

## Before you start
These steps describe how the Foundational Access Programme, account-first onboarding, approvals and the 247GBS Affiliate integration work end-to-end in the local environment.

### Running the applications

```bash
# 1. Central Hub backend (port 3010)
cd /home/azeem/Documents/projects/synergify/central-hub-solution/apps/backend
npx prisma migrate deploy
npx ts-node prisma/seed.ts
npm run start:dev

# 2. Central Hub frontend (port 3000)
cd ../frontend
npm run dev

# 3. 247GBS Affiliates API (port 7088)
cd /home/azeem/Documents/projects/synergify/247gbsaffiliates/apps/api
npm run start:dev

# 4. 247GBS Affiliates web (port 7089)
cd ../web
node scripts/serve.mjs dev
```

### Local feature flags

The new onboarding and Foundational Access UI are behind flags. The local backend `.env` needs both of these set to `true`:

```bash
ACCOUNT_FIRST_ONBOARDING_ENABLED="true"
FOUNDATIONAL_PROGRAMME_ENABLED="true"
```

The Central frontend `.env` needs `VITE_ACCOUNT_FIRST_ONBOARDING="true"`. The 247GBS web app `.env.local` should point at local services:

```bash
PORT=7089
HOST=0.0.0.0
NEXT_PUBLIC_API_URL=http://localhost:7088/api/v1
NEXT_PUBLIC_CENTRAL_HUB_URL=http://localhost:3000
```

### Local test accounts

| Role | Email | Password |
| --- | --- | --- |
| CHS Admin | admin@centralhubsolution.com | AdminPass2026! |
| Business owner (completed programme) | toby.bakery.e2e.1798325000@mcomtest.co.uk | TestPass123! |
| Business owner (completed programme, second account) | toby.bakery.two.1798325000@mcomtest.co.uk | TestPass123! |
| Business owner (claimed nomination + free trial) | owner.nominated@example.com | TestPass123! |
| 247GBS Account Manager | am.e2e@mcomtest.co.uk | TestPass123! |
| 247GBS Agent | agent.e2e@mcomtest.co.uk | TestPass123! |
| 247GBS Consultant | consultant.e2e@mcomtest.co.uk | TestPass123! |
| Customer (nomination panel) | alice@email.com | TestPass123! |

You can also create a fresh business account through the normal `/getstarted/business` signup flow. All screenshots in the walkthrough below were captured against the local running apps.

## Part A — Admin configuration
The admin builds a versioned Foundational Access Programme inside a programme-scoped six-step configuration wizard. Open **Foundational Access** to see all programmes first; clicking a programme card opens Steps 1–6: **Details & Options → Content Builder → Progression Rules → Participants → Reviews → Analytics**. Every step shows a description banner with **Previous / Next** buttons, every input has a `?` tooltip explaining it in plain English, and every form ends with a footnote explaining what submitting it actually does. Step 6 **Analytics** reports enrolments, completion rates, revenue and recommended outcomes for the open programme across all its versions.

### Step 1 — Sign in to the CHS admin
![Step 1 — Sign in to the CHS admin](walkthrough-screenshots/01-admin-login.png)

- Open `http://localhost:3000/admin/login`.
- Sign in with the admin account (`admin@centralhubsolution.com` / `AdminPass2026!`).

### Step 2 — Open Foundational Access → Your Foundational Programmes → Details & Options
![Step 2 — Your Foundational Programmes overview](walkthrough-screenshots/02a-programmes-overview.png)

- In the admin sidebar go to **PROGRAMME → Foundational Access**. The landing page is **Your Foundational Programmes**, where each card shows the programme status, live version, delivery mode, option/price summary and enrolled count.
- Click a programme card (or **Configure →**) to open its configuration wizard. **New programme** opens a modal with tooltip fields; creating a programme takes you straight into Step 1 with an empty draft v1.

![Step 2 — Details & Options (programme wizard step 1)](walkthrough-screenshots/02-admin-programmes-options.png)

- Step 1 **Details & Options** edits the programme name, delivery mode, short summary and full description. Each field has a `?` tooltip; the footnote explains that details are not versioned and apply immediately.
- The wizard header lets you **Pause enrolments / Resume enrolments** or **Delete** the programme, and **All programmes** returns to the overview.
- Under **Participation options**, use **Add option** to create any duration/price package (for example 15 or 45 days), **Edit** to change one, or click **Active / Inactive** to hide/show it for checkout. At least one **active** option is required before a draft can be published. Delete is only possible for options with no enrolments.
- The public pricing/foundational pages read this live catalogue.

![Step 2 — Participation options](walkthrough-screenshots/02b-participation-options.png)

### Step 3 — Build content in the Content Builder
![Step 3 — Edit content in the Content Builder](walkthrough-screenshots/03-content-builder-draft.png)

- Click **2 Content Builder** in the wizard stepper (or **Next: Content Builder**). The wizard stays scoped to the open programme; use **All programmes** to switch.
- Pick a version in the **Version** dropdown. Click **New draft version** to copy the live version and edit it safely. Published and archived versions are read-only snapshots, so existing enrolments stay pinned to the version they joined. The screenshot shows draft **v5** cloned from published v4.
- **Version settings** opens switches for payment/approval, final review, pause/re-enrolment, early completion, progress mode and rule conflict handling. Each switch has a tooltip and the form ends with a save footnote.
- The left column contains sections and activities (add/edit sections, add activities). The right panel edits the selected activity — readable dropdown labels for delivery/completion/verification, tooltips on every field, and a footnote explaining that **Save activity** only updates the draft.
- Questions live under **Questions** in the right panel. Choice options use `Label | value | score` lines; conditional visibility uses a guided builder (pick an earlier question, choose a comparison such as `≥` or `=`, enter a value) instead of raw JSON.
- **Validate draft** runs publish checks. Any issues appear in a **Things to fix before publishing** checklist in plain English, each with an action button — for example **Add participation option** jumps to Step 1 and opens the option form, **Edit this section / activity / question** scrolls to and opens that editor, and **Edit this rule** jumps to Progression Rules. **Publish draft** shows the same checklist if anything is missing; fix the items, click **Check again** / **Validate draft**, then publish.
- Every form card has a footnote and every input/checkbox has a `?` tooltip.

### Step 4 — Configure IF/THEN progression rules
![Step 4 — Configure IF/THEN progression rules](walkthrough-screenshots/04-progression-rules.png)

- Click **3 Progression Rules**. Choose the version to edit at the top (`v5 · DRAFT` is editable; published/archived versions are read-only until a draft is created). **Manage versions in Content Builder →** jumps back to Step 2.
- Existing rules are listed as readable sentences, for example `WHEN Answer: "How would you rate your current online presence?" = strong_online_presence THEN recommend: Mall Integration Test Pass — "Boost your online visibility with a Product Access Pass."`, with a priority badge, friendly outcome label and an approval badge when needed.
- The rule form is split into three plain-language steps:
  1. **Name this rule** — rule name and priority (lower numbers run first).
  2. **When should this rule apply? (IF)** — choose ALL (AND) or ANY (OR). Each condition picks **What to check** from a grouped dropdown built from the current version (assessment scores, business answers, completed activities/sections, programme/profile facts — no typing keys like `assessment.total`). Choose a **Math check** shown as simple symbols (`=`, `≠`, `>`, `≥`, `<`, `≤`, contains, etc.) and enter the value. The backend still receives `eq`, `gte`, `lt` and so on. Value inputs adapt for numbers and yes/no.
  3. **What should we recommend? (THEN)** — outcome type (Access Pass, Membership, training/support, refer to review, further development), target existing plan/tier, plain-English explanation and optional **Require admin/AM approval**.
- A live preview sentence uses the same symbols, e.g. `IF Total assessment score ≥ 50 THEN recommend …`. Footnotes explain that rules only recommend existing plans and never grant entitlements; rules are evaluated in priority order when answers are assessed/completed or when staff click **Re-run rules**.

### Step 5 — View and grant participants
![Step 5 — View and grant participants](walkthrough-screenshots/05-participants.png)

- Click **4 Participants**. The list is scoped to the active programme and shows each enrolled business, status, progress %, pinned programme version, and counts awaiting review.
- Filters include search, participation option, **Awaiting review** checkbox and status; each has a `?` tooltip, and a footnote confirms filters only change the list shown here.
- **Grant enrolment** opens a form with tooltips for finding/selecting a business, choosing a participation option and an optional reason; the footnote explains it immediately enrols the business with the fee waived.

### Step 6 — Inspect a participant, assign staff and act
![Step 6 — Inspect a participant, assign staff and act](walkthrough-screenshots/06-participant-detail.png)

- Click **Inspect →** on an enrolment to open its detail panel.
- Lifecycle controls each have a plain-English tooltip: **Pause / Resume**, **Activate**, **Complete**, **Reopen**, **+Extend days** (with the days input), **Re-run rules** and **Withdraw**. A footnote explains they change the business's live enrolment immediately.
- When final review is required, enter **Reviewer notes** (tooltip explains the participant sees them and they are required for changes), then choose **Approve**, **Request changes** or **Refer**. Old raw codes are replaced by readable labels, and a footnote explains each decision's effect.
- **Send update / nudge** has labelled Title and Message fields with tooltips; the footnote notes it sends an in-app notification immediately and does not change status.
- Under **Activities**, use the optional verification note, required exemption reason, and per-activity **Evidence**, **Verify**, **Exempt** buttons — all with tooltips. The evidence form (URL + explanation) has tooltips and a footnote; Verify/Exempt update progress immediately.
- **Recommendations** can be approved or dismissed with tooltips; a footnote reminds staff that approving never grants free access.
- **Assigned staff** has labelled search, staff member and role dropdowns plus **Can verify**, **Can upload evidence**, **Can add notes** checkboxes, all with tooltips and a footnote.

## Part B — Business signup, route selection and setup
A guest starts from the public page, creates an account with email/OTP, chooses a route, pays, and completes the progressive business setup.

### Step 7 — Start from the public Foundational Access page
![Step 7 — Start from the public Foundational Access page](walkthrough-screenshots/07-foundational-access-options.png)

- Visit `http://localhost:3000/foundational-access`.
- The page lists the published programme and its live duration/price options.
- Click **Get started** on an option. This stores the route/programme/option intent and takes the visitor to account-first registration. On mobile the duration options scroll horizontally.

### Step 8 — Create account with email only
![Step 8 — Create account with email only](walkthrough-screenshots/08-account-first-register-email.png)

- On `/getstarted/business`, enter an email address (or choose Continue with Google).
- No business name, postcode or Google listing is collected at this stage.
- Click **Send verification code**.

### Step 9 — Verify the email with the OTP
![Step 9 — Verify the email with the OTP](walkthrough-screenshots/09-account-first-register-otp.png)

- Enter the 6-digit code. With `MOCK_OTP=true` the local UI prints the development code in the green banner, making local testing possible without email.
- Click **Verify email**. You can also resend the code or switch email.

### Step 10 — Set personal details and password
![Step 10 — Set personal details and password](walkthrough-screenshots/10-account-first-register-details.png)

- Enter first/last name, password and confirmation, then tick the Terms of Service and Privacy Policy checkbox.
- Click **Create account**. The backend creates the User, a shell BusinessProfile and a Wallet, and returns a session.
- Password validation requires at least 8 characters with uppercase, number and special character.

### Step 11 — Choose how to join
![Step 11 — Choose how to join](walkthrough-screenshots/11-route-selection.png)

- The `/onboarding/route` screen offers four routes: **Trial Access**, **Foundational Access Programme**, **Product Access Pass**, and **Membership**.
- The intent from the public page preselects Foundational Access and the chosen duration option.
- Choosing a route persists the pending selection; continuing moves to the route's payment/activation step.

### Step 12 — Pay for the Foundational Access option
![Step 12 — Pay for the Foundational Access option](walkthrough-screenshots/12-foundational-payment-modal.png)

- The payment modal supports **Card** (Stripe), **PayPal**, and **MCOM Wallet**.
- For local Stripe testing enter test card `4242 4242 4242 4242`, any future expiry and CVC.
- The server verifies the provider payment/amount and activates the enrolment with its own start/end dates. Failed or zero-balance wallet payments return a clear error.

### Step 13 — Complete the business setup form
![Step 13 — Complete the business setup form](walkthrough-screenshots/13-business-setup-form.png)

- After activation the user is sent to `/onboarding/setup`.
- Required fields: business name, UK postcode and sector. Logo and cover banner are optional.
- The postcode is validated and resolved server-side into city / borough / high street / Local Mall (e.g. `SE15 3TR` → Peckham LocalMall).
- Fields save progressively on blur/change so the user can leave and resume.

### Step 14 — Dashboard stays locked until setup is finished
![Step 14 — Dashboard stays locked until setup is finished](walkthrough-screenshots/14-dashboard-setup-gate.png)

- If the user navigates to `/dashboard` before finalizing setup, the dashboard shell is covered by the **Let's set up your Business** gate.
- Finishing setup sets `profileSetupCompletedAt` and unlocks the dashboard.
- This means a user can register, pay, sign out and come back later without losing progress.

## Part C — Participant experience in the Foundational Access Programme
The business completes a mix of internal, external and assessment activities while CHS tracks progress server-side.

### Step 15 — Open Foundational Access overview
![Step 15 — Open Foundational Access overview](walkthrough-screenshots/15-participant-programme-overview.png)

- In the business dashboard, open **Foundational Access**.
- The overview shows programme status, duration option, dates, progress ring, completed/required counts, next recommended activity, filters and the activity list grouped by section.
- The trial banner in the screenshot is the user's separate Trial Access route: trial dates and programme dates are independent. A product pass/membership expiry never expires the programme and vice versa.

### Step 16 — Complete an internal information-form activity
![Step 16 — Complete an internal information-form activity](walkthrough-screenshots/16-activity-internal-form.png)

- Open an internal activity (for example **Welcome Form**).
- Instructions and questions render from the admin builder. Draft answers auto-save, survive a page reload, and can be submitted.
- On valid submit, `AUTO` completion activities become **Completed** immediately.

### Step 17 — Complete an external activity with evidence
![Step 17 — Complete an external activity with evidence](walkthrough-screenshots/17-activity-external-evidence.png)

- Open an activity like **Attend External Webinar** (delivery EXTERNAL, completion EVIDENCE, verification ADMIN).
- **Continue to external activity** logs the launch and opens the external URL, but a link click never completes the activity.
- After returning, add a written response, upload evidence (image/PDF/DOCX/CSV etc. via the document upload endpoint), optionally provide a reference number, and click **Submit**.

### Step 18 — Awaiting verification is separate from completion
![Step 18 — Awaiting verification is separate from completion](walkthrough-screenshots/18-activity-awaiting-verification.png)

- The activity now shows **Awaiting verification** and explains that a reviewer will check it.
- Progress remains incomplete until an authorised verifier approves the evidence. Reviewer rejection or changes requested feeds back to the participant for resubmission.

### Step 19 — Take a quiz / assessment activity
![Step 19 — Take a quiz / assessment activity](walkthrough-screenshots/19-activity-quiz.png)

- Open a quiz/assessment activity. Questions, options, help text, conditional visibility and scoring are configured in the admin builder.
- Select the answer(s) and submit. The backend calculates the score and compares against the configured pass score.
- If the score is below the pass mark, the attempt returns **Changes requested** with feedback; wrong answers are not leaked — only the score/feedback is shown to the participant.

### Step 20 — Quiz result and completion
![Step 20 — Quiz result and completion](walkthrough-screenshots/20-activity-quiz-completed.png)

- With a passing answer the quiz shows its score (here 100/100) and **Completed**.
- The attempt score is stored in the enrolment history; failed attempts remain in history.

### Step 21 — Programme progress while a submission waits for review
![Step 21 — Programme progress while a submission waits for review](walkthrough-screenshots/21-participant-awaiting-review.png)

- After completing the form and quiz but while the webinar evidence is pending, the programme shows **67%** (2 of 3 required activities) and **Awaiting verification (1)**.
- Only completed activities count toward progress; an awaiting-verification submission does not.

## Part D — Review, approval and outcome
The participant's evidence and final completion can be reviewed from Central admin or from the 247GBS Affiliate portal over the M2M service mesh.

### Step 22 — Central admin Reviews queue
![Step 22 — Central admin Reviews queue](walkthrough-screenshots/22-admin-review-queue.png)

- In the programme wizard open **5 Reviews**. The queue is scoped to the selected programme and shows pending submissions with business, activity, attempt, submitted answers, written response and evidence links (screenshot shows one pending submission).
- The **Reviewer notes** field has a tooltip; notes are required for **Request changes** and **Reject**. The **Approve / Request changes / Reject** buttons have tooltips and a footnote explains: Approve marks the activity complete immediately, Request changes returns it to the business for edits, and Reject declines it.
- Approving completes the activity, updates progress, unlocks dependent content, and sends a notification.

### Step 23 — 247GBS Account Manager — assigned businesses
![Step 23 — 247GBS Account Manager — assigned businesses](walkthrough-screenshots/23-247-assigned-businesses.png)

- Sign in at `http://localhost:7089/login` using **Sign in with Central Hub Solutions** (SSO) as an Account Manager (`am.e2e@mcomtest.co.uk`).
- In the 247GBS sidebar open **Foundational Access**. The page is powered by Central Hub M2M service tokens and shows only enrolments assigned to this staff member (plus status/progress filters).
- The same page is available to Agent and Consultant roles via their role layouts.

### Step 24 — 247GBS Verification Queue — approve evidence
![Step 24 — 247GBS Verification Queue — approve evidence](walkthrough-screenshots/24-247-verification-queue.png)

- Open the **Verification Queue** tab. It lists submissions awaiting verification across the manager's assigned businesses, with evidence link, response, notes field and Approve / Request changes / Reject actions.
- Approving here writes back to Central Hub through the service mesh; the participant's activity becomes completed immediately.

### Step 25 — 247GBS Final Review
![Step 25 — 247GBS Final Review](walkthrough-screenshots/25-247-final-review.png)

- After all required activities are completed, the enrolment moves to **AWAITING FINAL REVIEW** (configurable per programme version).
- Open the business from **Assigned Businesses** → **Open →**. The detail shows all three completed activities and any recommendations generated by the configured progression rules.
- The manager can **APPROVED**, **CHANGES REQUESTED**, or **REFERRED** with review notes. Changes requested reopens the latest completed activity for resubmission.

### Step 26 — Programme completed
![Step 26 — Programme completed](walkthrough-screenshots/26-247-final-review-approved.png)

- After final approval the enrolment status becomes **COMPLETED · 100%**.
- History is retained and the recommendation remains visible on the record.

### Step 27 — Participant outcome and next-step recommendations
![Step 27 — Participant outcome and next-step recommendations](walkthrough-screenshots/27-outcome-recommendation.png)

- On the participant side, open **Foundational Access → View outcome & recommendations**.
- The outcome page shows completion summary, progress, final review status, assessment results and the configured recommendation cards.
- Here a programme rule recommended **Mall Integration Test Pass** with its price/duration and a **View access pass** link into the existing access-pass purchase flow.
- Recommendations are suggestions only — participation never creates product or membership entitlements.

## Part E — Business nomination and ownership claiming
A staff member or customer nominates an unmanaged business; the owner signs in/creates a business account and claims it.

### Step 28 — 247GBS Account Manager fills a nomination
![Step 28 — 247GBS Account Manager fills a nomination](walkthrough-screenshots/28a-247-nomination-form.png)

- In 247GBS go to **Businesses → Nominate & Claim Businesses**.
- Optionally search for a Google Business listing (falls back to manual entry if Google Places is unavailable), then fill or confirm business name, postcode, address, phone, website, contact name and contact email.
- Tick **Contact email use is permitted** to allow CHS to email the invitation, add notes, and click **Submit business nomination**.

### Step 29 — Nomination created with claim link
![Step 29 — Nomination created with claim link](walkthrough-screenshots/28-247-nomination-created.png)

- The nomination appears in **Submitted business nominations** with status **AWAITING OWNER VERIFICATION**.
- Actions: **Copy claim link**, **Resend email**, **Cancel**.
- The list also shows the previously claimed business as **VERIFIED CLAIMED** with the verification method and date.

### Step 30 — Central admin tracks all nominations
![Step 30 — Central admin tracks all nominations](walkthrough-screenshots/29-admin-business-nominations.png)

- In Central Hub admin, open **Business Nominations** (sidebar PROGRAMME section).
- All nominations from 247GBS (`AFFILIATE_PORTAL`) and CHS customers (`CHS_CUSTOMER`) are listed with status, nominator, owner email, postcode and claim link.
- Verified records show the verification method and linked claimed business. Admins can copy claim links, resend invitations, or reject open nominations.

### Step 31 — Owner opens the claim link and verifies ownership
![Step 31 — Owner opens the claim link and verifies ownership](walkthrough-screenshots/30-claim-business-form.png)

- Open `http://localhost:3000/claim-business/<claimToken>` (the public page can be opened while signed out or after signing in/creating a business account).
- The page previews the nominated business details and optional postcode/phone/website fields.
- The owner confirms ownership or uses **Verify with Google Business Profile** when a Google place is attached, then clicks **Verify & Claim Business**.
- Verification requires the invited contact email to match the signed-in account (or a valid Google claim grant). A generic self-attestation is only allowed when the nomination has no contact email/Google listing.
- On success, the business profile is linked/populated and the owner continues to route selection or setup.

### Step 32 — Claimed nomination lock
![Step 32 — Claimed nomination lock](walkthrough-screenshots/31-claim-business-claimed.png)

- Once claimed, the claim page shows **VERIFIED CLAIMED** and states that the nomination has already been verified and claimed.
- The nomination cannot be claimed by another account; the linked business record becomes available to the owner.

## Part F — Standard task engine targeting
Admins can target standard tasks to specific routes/plans and see group completion analytics, separate from Foundational Access activities.

### Step 33 — Create and filter targeted tasks
![Step 33 — Create and filter targeted tasks](walkthrough-screenshots/32-task-engine-specific-target.png)

- In admin go to **Activity Programme → Task Engine & Rewards**.
- **Create New Task** → choose audience **Businesses**, then under **WHO GETS THIS TASK?** switch from **Legacy scope** to **Specific targets**.
- Select one or more targets: **Trial Access users**, membership plans (+ optional Standard/Pro/Pro+ tiers), and/or specific Access Passes.
- The task card shows the target chips. Use the **Filter by target group** bar to focus a group; it shows assigned/completed/pending/expired counts and completion rate. **View Progress** shows the per-target breakdown panel.
- These standard tasks are separate from Foundational Access activities.

## Quick reference

### Three separate systems

| Concept | Purpose | System of record |
| --- | --- | --- |
| Foundational Access Programme | Structured, time-boxed activities that help CHS understand a business and recommend next steps | `Foundational*` tables, `foundational_enrolments` |
| Product Access Pass | Fixed-duration entitlement to selected MCOM products | `AccessPlan`, `AccessPurchase`, `PlatformPackage` |
| Membership | Ongoing tiered business membership and benefits | `MembershipPlan*`, `BusinessProfile` membership fields, billing |

- **Dates are independent**: a 30-day access pass does not expire a 90-day programme, and a programme does not expire membership.
- **Completion is not verification**: external/evidence submissions stay `AWAITING_VERIFICATION` until an authorised reviewer approves them.
- **External link clicks never complete an activity**: the launch is logged, but evidence/verification is required.
- **Recommendations are not entitlements**: the outcome page links into the existing access pass or membership checkout.
- **Version pinning**: published programme versions are immutable; editing creates a draft and existing enrolments keep their joined version.
- **Admin wizard UX**: admin URLs deep-link as `/admin/foundational-programme?programme=<id>&step=<step>`; the 6 numbered steps have Previous / Next controls and descriptions; every input/checkbox has a `?` tooltip and every form has a footnote.
- **Validation checklist**: **Validate draft** (and a failed **Publish draft**) shows plain-English issues with direct action buttons that open the exact option, section, activity, question or rule editor. A missing active participation option links straight to Step 1 with the Add option form open.
- **Progression rules**: facts come from a dropdown built from the current version, comparisons display as math symbols (`≥`, `≤`, `=`, `≠`, …) and are stored as backend codes (`gte`, `lte`, `eq`, `neq`); rules only recommend existing plans/Memberships. See `foundational-access-walkthrough.md` Step 4 for the full flow.
- **Legacy 90-day programme**: untouched by this feature and still exists alongside the new Foundational Access Programme.

### Common checks if something looks wrong

1. **Feature disabled / 503 `FEATURE_DISABLED`** — check `ACCOUNT_FIRST_ONBOARDING_ENABLED=true`, `FOUNDATIONAL_PROGRAMME_ENABLED=true` in `apps/backend/.env` and `VITE_ACCOUNT_FIRST_ONBOARDING=true` in `apps/frontend/.env`, then restart the relevant server.
2. **247GBS shows no assigned businesses** — in Central admin → Foundational Access → open the programme → **4 Participants** → Inspect enrolment → assign the Central staff user (e.g. E2E Manager) with **Can verify** permission.
3. **Staff assign says “Staff user not found”** — ensure the frontend maps staff list `userId` (canonical Central User id), not the role-profile `id`; this was fixed in `ParticipantsReviewPanel.tsx`.
4. **Google Business search / Google OAuth** — local Google Places key may return 403; the UI reports the error and nominations fall back to manual entry. Google verification needs a configured Google OAuth app / simulator.
5. **Nomination email not delivered** — Resend rejects example domains and SMTP may not be configured; copy the **Claim link** manually from 247GBS or Central admin.
6. **Claim blocked for a different email** — the invited contact email must match the signed-in business account, or use Google verification; this is intentional ownership protection.
7. **Trial banner on a foundational account** — if the account also chose/held Trial Access, the 14-day banner is shown independently of the programme dates.
8. **Draft won’t publish / “Add at least one active participation option”** — open **Step 1 Details & Options** for that programme, click **Add option** and make sure at least one option is **Active**. The validation checklist’s **Add participation option** button jumps straight there. Other validation issues have matching **Fix this option / Edit this section / Edit this activity / Edit this question / Edit this rule** buttons.

*Screenshots captured from the local running apps on 27 Dec 2026.*
