# Local Affiliate — Link-Click Rewards & Reward Offers

## Why this changed

The first Local Affiliate release modelled many qualifying events (purchases,
bookings, redemptions) and a separate customer-voucher flow. In practice the
only reliable signal today is a **tracked link click**, and the affiliate
reward is always **points**.

The admin page now has four tabs:

| Tab | What it shows |
|-----|---------------|
| Reward rules | Versioned rules. Only **link click → fixed points** rules can be created. Older versions stay visible for history. |
| Conversions | Conversion rows, including rewarded link clicks. |
| Offers | The reward catalogue: things an affiliate can exchange points for. |
| Redemptions | Every time an affiliate spent points on a reward offer. |

The old voucher-issuance UI is gone. Voucher validation endpoints remain for
businesses that still need to validate a presented code.

## Reward rules

Only rules with these values can be published:

```
qualifyingEvent = LINK_CLICK
rewardType      = POINTS
calculation     = FIXED
unit            = POINTS
approvalMode    = AUTOMATIC   (the click is observed by CHS, so it is verified)
fixedUnits      > 0           (points awarded per click)
```

An offer earns points only when it is explicitly attached to a link-click
rule. Clicks on every other offer are still recorded for traffic reporting but
pay nothing.

A click creates one `AffiliateConversion` with `eventType = LINK_CLICK` and a
deterministic `externalTransactionId = click:<clickId>`, then runs through the
normal reward engine (cap checks, campaign budget, ledger idempotency). The
redirect never waits for the reward write; a failure is logged and the visitor
is still sent to the destination.

## Reward offers

`AffiliateRedemptionOffer` is the catalogue an affiliate spends points on.
Each offer has a `pointsCost` and one `fulfillmentType`. Claim instructions are
stored as an ordered list of steps, each with a title and a description, and are
shown to the affiliate before and after redemption. A legacy free-text
`instructions` field is generated alongside the steps for older readers.

| Fulfillment | What the affiliate gets |
|-------------|-------------------------|
| `EXTERNAL_LINK` | A link plus step-by-step instructions. No code is generated. |
| `COUPON_CODE` | A single-use CHS coupon code, locked to the affiliate. |
| `ACCESS_PASS_CODE` | An access-pass code generated on demand for the configured access plan. |
| `DISCOUNT_LINK` | A coupon code **and** a purchase link with `?coupon=<code>` appended. |

Coupon and discount offers are configured with:

* `productType`: `MEMBERSHIP` or `ACCESS_PASS`
* optional `membershipPlanId` / `accessPlanId` (blank = all plans of that type)
* `discountPercent`: **1–100**. `0` is rejected because a 0% discount is
  meaningless; `100` is allowed.
* optional `codePrefix`

Limits:

* `perAffiliateLimit` — how many times one affiliate can redeem it
* `totalRedemptionLimit` — how many redemptions exist across everyone
* `startsAt` / `endsAt` — availability window
* `status` — `DRAFT`, `ACTIVE`, `PAUSED`, `ENDED`

## Redemption flow

1. The affiliate opens **My rewards** and sees only active, in-window offers.
2. The dashboard shows the points cost, any remaining personal/total limit, and
   the instructions.
3. `POST /local-affiliate/rewards/redeem` with `{ offerId }`:
   * validates the offer window, limits and the affiliate's available balance
   * creates a `PENDING` `AffiliateRewardRedemption`
   * fulfils the offer (link, coupon, access code or discount link)
   * debits the points through the existing append-only ledger
   * marks the redemption `FULFILLED` and stores code/link/instructions
4. If fulfilment fails after a code was issued, the code is deleted and the
   redemption row is removed rather than leaving the affiliate charged.

The dashboard also lists past redemptions and the full points ledger.

## API surface

### Admin

Creating and editing a reward offer happens on its own page:
`/admin/affiliate-rewards/new` and `/admin/affiliate-rewards/:id/edit`.
Every field has an inline info tooltip explaining what it does.

```
GET    /admin/affiliate-redemption-offers
POST   /admin/affiliate-redemption-offers
GET    /admin/affiliate-redemption-offers/:id
PATCH  /admin/affiliate-redemption-offers/:id
POST   /admin/affiliate-redemption-offers/:id/activate
POST   /admin/affiliate-redemption-offers/:id/pause
POST   /admin/affiliate-redemption-offers/:id/end
GET    /admin/affiliate-reward-redemptions
```

### Affiliate

```
GET    /local-affiliate/rewards/offers
POST   /local-affiliate/rewards/redeem       { "offerId": "..." }
GET    /local-affiliate/rewards/redemptions
```

## 100% discounts

A 100% affiliate coupon validates at a **£0 total** and can be completed through
the **MCOM Wallet** checkout option, which skips the wallet debit and activates
the product immediately. Card and PayPal checkout does not accept zero-value
charges, so the API tells the buyer to choose MCOM Wallet for a fully discounted
coupon.

Coupons created outside the Local Affiliate programme still enforce the normal
minimum charge.
