# Razorpay Subscriptions Billing Migration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Stripe billing across HisaabPro with Razorpay Subscriptions (`INR`, UPI Autopay, e-Mandates/Cards, Netbanking), preserving all Free/Pro workspace entitlements, GST invoice limits, white-label PDFs, and idempotent webhook syncing.

**Architecture:** Swap the server-side `stripe` SDK for `razorpay`, store Razorpay identifiers (`razorpay_customer_id`, `razorpay_subscription_id`, `razorpay_plan_id`, `short_url`) in `public.subscriptions`, verify `checkout.razorpay.com` modal callbacks immediately via HMAC-SHA256 in `POST /api/billing/verify`, process asynchronous renewals/cancellations/failures idempotently via `POST /api/webhooks/razorpay` + `billing_webhook_events`, and replace Stripe's hosted Customer Portal with native subscription management (`POST /api/billing/manage` for cycle-end cancel, interval switch, and payment retry). Keep `plan_tier`, `status`, `entitlements.ts`, `queries/billing.ts`, and `get_public_invoice(p_token)` gating semantics unchanged.

**Tech Stack:** Next.js 16 App Router, TypeScript, Zod, `razorpay` Node SDK + `checkout.razorpay.com/v1/checkout.js`, Node `crypto` HMAC-SHA256 (`timingSafeEqual`), Supabase Postgres (`service_role` admin client + RLS), Vitest.

---

## Global Constraints

- Keep INR pricing and Free quotas unchanged in [plans.ts](../../../src/lib/billing/plans.ts): Free (`10` finalized invoices / IST month, `20` active customers), Pro (`₹499/mo`, `₹4,990/yr`).
- Keep server secrets (`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`) strictly out of client bundles; expose only the public `RAZORPAY_KEY_ID` inside authenticated `POST /api/billing/checkout` responses.
- Preserve existing `public.subscriptions.status` enum (`'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete' | 'unpaid' | 'incomplete_expired'`) and `PRO_ENTITLED_STATUSES` (`'active' | 'trialing' | 'past_due'`) so `get_public_invoice(p_token)` and feature gates require zero changes.
- Verify all Razorpay signatures (checkout callback `payment_id|subscription_id` and raw webhook body) using `crypto.timingSafeEqual` after length validation.
- Keep `razorpay.subscriptions.cancel(subscriptionId, true)` second argument as boolean `true` (not an options object — required by `razorpay` Node SDK).

## Review Focus

1. **Stale out-of-order non-entitled webhook:** A `subscription.cancelled` or `subscription.halted` webhook for an older `razorpay_subscription_id` must NOT downgrade a workspace whose `subscriptions` row already holds a newer entitled `razorpay_subscription_id`. Pin in Task 2 (`tests/lib/razorpay-sync.test.ts`).
2. **Cycle-end cancellation persistence:** Razorpay keeps `status: "active"` and omits a boolean `cancel_at_period_end` field after `cancel(subId, true)`; subsequent `subscription.charged` / `subscription.updated` syncs on the same `razorpay_subscription_id` must preserve `cancel_at_period_end = true` until status transitions to `canceled`/`unpaid`. Pin in Tasks 2 & 3.
3. **Webhook idempotency & raw-body verification:** Tampered `x-razorpay-signature` returns `400` before touching `billing_webhook_events`; duplicate `x-razorpay-event-id` returns `200 { received: true, duplicate: true }`; transient DB/SDK failures delete the idempotency row so Razorpay retries succeed. Pin in Task 4 (`tests/api/billing-routes.test.ts`).
4. **Cross-workspace checkout verification hijack:** `POST /api/billing/verify` must not accept a valid Razorpay signature from workspace A to unlock workspace B — fetch the subscription from Razorpay and verify `notes.business_id` or existing row `razorpay_subscription_id` matches the caller's owned `business.id`. Pin in Task 3 (`tests/api/billing-routes.test.ts`).
5. **Abandoned modal & retry recovery:** Closing `checkout.razorpay.com` modal before authorization leaves workspace on Free tier and resets button loading state; an existing `past_due`/`incomplete` subscription exposes `retry_payment` (`short_url` / modal) cleanly, while an `active` subscription blocks duplicate checkout with `409`. Pin in Tasks 3 & 6 (`tests/api/billing-routes.test.ts`, `tests/components/billing-ui.test.tsx`).

---

## File Map

| Action | Path | Responsibility |
| --- | --- | --- |
| Modify | `package.json`, `package-lock.json` | Remove `stripe`, add `razorpay` |
| Modify | `.env.example`, `src/lib/env.server.ts` | Replace `getStripeEnv()` with `getRazorpayEnv()` |
| Create | `supabase/migrations/20261204000001_razorpay_subscriptions.sql` | Migrate `stripe_*` columns & webhook table to Razorpay schema |
| Modify | `src/types/database.ts`, `src/lib/supabase/admin.ts` | Update `SubscriptionRow`, `BillingWebhookEventRow`, JSDoc |
| Delete | `src/lib/stripe/client.ts`, `src/lib/stripe/sync.ts`, `tests/lib/stripe-sync.test.ts` | Remove Stripe client, sync, and tests |
| Delete | `src/app/api/stripe/checkout/route.ts`, `src/app/api/stripe/portal/route.ts`, `src/app/api/webhooks/stripe/route.ts`, `tests/api/stripe-routes.test.ts` | Remove Stripe routes and tests |
| Create | `src/lib/razorpay/types.ts`, `src/lib/razorpay/client.ts`, `src/lib/razorpay/sync.ts` | Razorpay SDK singleton, plan mapping, HMAC verification, DB sync |
| Create | `src/app/api/billing/checkout/route.ts`, `src/app/api/billing/verify/route.ts`, `src/app/api/billing/manage/route.ts` | Checkout creation, modal signature verification, cancel/switch/retry |
| Create | `src/app/api/webhooks/razorpay/route.ts` | Raw-body HMAC verification, idempotency log, subscription event handler |
| Modify | `src/lib/billing/client-api.ts` | Client fetch helpers + dynamic `checkout.razorpay.com/v1/checkout.js` loader |
| Modify | `src/app/pricing/page.tsx`, `src/components/billing/pricing-cards.tsx`, `src/components/billing/billing-settings-tab.tsx` | Razorpay checkout modal launch, verification redirect, native cancel/switch/retry UI |
| Create | `tests/lib/razorpay-sync.test.ts`, `tests/api/billing-routes.test.ts` | Unit tests for env, HMAC, sync, checkout, verify, manage, webhook |
| Modify | `tests/components/billing-ui.test.tsx` | Update UI assertions & mocked client API calls for Razorpay |

---

### Task 1: Dependencies, Environment Schema, Database Migration & Types

**Files:**
- Modify: `package.json`
- Modify: `.env.example`
- Modify: `src/lib/env.server.ts:27-51`
- Create: `supabase/migrations/20261204000001_razorpay_subscriptions.sql`
- Modify: `src/types/database.ts:235-256` & table definitions (`subscriptions`, webhook events table)
- Modify: `src/lib/supabase/admin.ts:5-8`

**Interfaces:**
- Produces:
  - `RazorpayEnv` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_PRO_MONTHLY`, `RAZORPAY_PLAN_PRO_YEARLY`)
  - `getRazorpayEnv(): RazorpayEnv` in `src/lib/env.server.ts`
  - `SubscriptionRow` with `razorpay_customer_id`, `razorpay_subscription_id`, `razorpay_plan_id`, `short_url` in `src/types/database.ts`
  - `BillingWebhookEventRow` in `src/types/database.ts`

- [ ] **Step 1: Swap packages (`stripe` -> `razorpay`)**

Run:
```bash
npm uninstall stripe && npm install razorpay
```
Expected: `package.json` lists `"razorpay"` and no `"stripe"` dependency.

- [ ] **Step 2: Create Supabase forward migration `supabase/migrations/20261204000001_razorpay_subscriptions.sql`**

Migrate `public.subscriptions` and `public.stripe_webhook_events` safely:
- Rename `stripe_customer_id` -> `razorpay_customer_id`
- Rename `stripe_subscription_id` -> `razorpay_subscription_id`
- Rename `stripe_price_id` -> `razorpay_plan_id`
- Add `short_url text` to `public.subscriptions`
- Rename `public.stripe_webhook_events` -> `public.billing_webhook_events` (preserving existing PK, RLS, and `service_role`-only grants)

- [ ] **Step 3: Update `src/types/database.ts` & `src/lib/supabase/admin.ts`**

Inspect the `subscriptions` and `stripe_webhook_events` entries in `src/types/database.ts` (`Row`, `Insert`, `Update`), update them to `razorpay_customer_id`, `razorpay_subscription_id`, `razorpay_plan_id`, `short_url`, and rename `stripe_webhook_events` -> `billing_webhook_events` (`BillingWebhookEventRow`). Update JSDoc comment in `src/lib/supabase/admin.ts` to reference billing webhook sync.

- [ ] **Step 4: Replace `getStripeEnv` with `getRazorpayEnv` in `src/lib/env.server.ts` and update `.env.example`**

```ts
const razorpayEnvSchema = z.object({
  RAZORPAY_KEY_ID: z.string().min(1, "RAZORPAY_KEY_ID is required"),
  RAZORPAY_KEY_SECRET: z.string().min(1, "RAZORPAY_KEY_SECRET is required"),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1, "RAZORPAY_WEBHOOK_SECRET is required"),
  RAZORPAY_PLAN_PRO_MONTHLY: z.string().min(1, "RAZORPAY_PLAN_PRO_MONTHLY is required"),
  RAZORPAY_PLAN_PRO_YEARLY: z.string().min(1, "RAZORPAY_PLAN_PRO_YEARLY is required"),
});

export type RazorpayEnv = z.infer<typeof razorpayEnvSchema>;
export function getRazorpayEnv(): RazorpayEnv
```

Update `.env.example` with the 5 Razorpay server-only environment variables:
```dotenv
# Razorpay Billing (server-only)
RAZORPAY_KEY_ID=rzp_test_your-key-id
RAZORPAY_KEY_SECRET=your-razorpay-key-secret
RAZORPAY_WEBHOOK_SECRET=your-razorpay-webhook-secret
RAZORPAY_PLAN_PRO_MONTHLY=plan_your-pro-monthly-plan-id
RAZORPAY_PLAN_PRO_YEARLY=plan_your-pro-yearly-plan-id
```

- [ ] **Step 5: Verify types**

Run: `npx tsc --noEmit --skipLibCheck` (expect only errors in old `src/lib/stripe/*`, `src/app/api/stripe/*`, billing UI, and Stripe tests that subsequent tasks replace).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json .env.example src/lib/env.server.ts src/types/database.ts src/lib/supabase/admin.ts supabase/migrations/20261204000001_razorpay_subscriptions.sql
git commit -m "chore(billing): migrate schema, env schema, and deps to Razorpay"
```

---

### Task 2: Razorpay Client, Signature Verification & Subscription Sync

**Files:**
- Create: `src/lib/razorpay/types.ts`
- Create: `src/lib/razorpay/client.ts`
- Create: `src/lib/razorpay/sync.ts`
- Delete: `src/lib/stripe/client.ts`, `src/lib/stripe/sync.ts`, `tests/lib/stripe-sync.test.ts`
- Test: `tests/lib/razorpay-sync.test.ts`

**Interfaces:**
- Consumes: `getRazorpayEnv()` from `src/lib/env.server.ts`, `PRO_ENTITLED_STATUSES` from `src/lib/billing/entitlements.ts`, `createAdminClient()` from `src/lib/supabase/admin.ts`, `SubscriptionStatus` / `BillingInterval` / `PlanTier` from `src/types/database.ts`.
- Produces:
  - `RazorpaySubscriptionEntity`, `RazorpayCustomerEntity`, `RazorpayWebhookPayload` in `src/lib/razorpay/types.ts`
  - `getRazorpayClient(): Razorpay`
  - `getPlanIdForInterval(interval: BillingInterval): string`
  - `resolveIntervalFromPlanId(planId: string): BillingInterval | null`
  - `verifyCheckoutSignature(params: { paymentId: string; subscriptionId: string; signature: string }): boolean`
  - `verifyWebhookSignature(rawBody: string, signature: string): boolean`
  - `syncRazorpaySubscriptionRecord(sub: RazorpaySubscriptionEntity, options?: { fallbackBusinessId?: string; forceCancelAtPeriodEnd?: boolean; preserveCancelAtPeriodEnd?: boolean }): Promise<void>`

- [ ] **Step 1: Write failing unit tests in `tests/lib/razorpay-sync.test.ts`**

Pin every critical invariant:
1. `getRazorpayEnv()` throws on client (`typeof window !== "undefined"`) and when any of the 5 env vars is missing; succeeds when all 5 are set.
2. `getPlanIdForInterval` / `resolveIntervalFromPlanId` maps monthly/yearly plan IDs and returns `null` for unknown `plan_id`.
3. `verifyCheckoutSignature` validates `crypto.createHmac("sha256", keySecret).update(`${paymentId}|${subscriptionId}`).digest("hex")` with `timingSafeEqual`; rejects wrong secret, mismatched length, or non-hex string without throwing.
4. `verifyWebhookSignature` validates raw-body HMAC against `RAZORPAY_WEBHOOK_SECRET`; rejects tampered body or wrong signature length safely.
5. Status normalization in `syncRazorpaySubscriptionRecord`:
   - `active` -> DB `active`, `plan_tier: "pro"`
   - `authenticated` -> DB `trialing`, `plan_tier: "pro"`
   - `pending` -> DB `past_due`, `plan_tier: "pro"`
   - `halted` -> DB `unpaid`, `plan_tier: "free"`
   - `created` -> DB `incomplete`, `plan_tier: "free"`
   - `cancelled` / `completed` / `expired` / `paused` -> DB `canceled`, `plan_tier: "free"`
6. **Review Focus #1:** Stale non-entitled webhook (`cancelled`/`halted`) for an older `razorpay_subscription_id` skips overwrite when workspace already holds a different entitled (`active`/`trialing`/`past_due`) subscription.
7. **Review Focus #2:** When `existingRow` has the same `razorpay_subscription_id`, `cancel_at_period_end: true`, and incoming `status` is still `active` / `trialing` / `past_due` with `preserveCancelAtPeriodEnd !== false`, `cancel_at_period_end` remains `true`; when incoming status becomes `canceled`/`unpaid`, `cancel_at_period_end` stays/resets cleanly and `plan_tier` flips to `"free"`.
8. Resolves `business_id` cleanly in priority order: `sub.notes?.business_id` -> `fallbackBusinessId` -> DB lookup by `sub.customer_id`; throws descriptive error if unresolved.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/lib/razorpay-sync.test.ts`
Expected: FAIL (`Cannot find module '@/lib/razorpay/client'`).

- [ ] **Step 3: Implement `src/lib/razorpay/types.ts` and `src/lib/razorpay/client.ts`**

- Cache `Razorpay` singleton keyed by `${keyId}:${keySecret}` (matching prior Stripe client caching pattern).
- Implement constant-time hex comparison helper `safeCompareHex(expectedHex: string, actualHex: string): boolean` using `Buffer.from(hex, "hex")` + length check + `crypto.timingSafeEqual`.
- Implement `verifyCheckoutSignature` and `verifyWebhookSignature` using `getRazorpayEnv()`.

- [ ] **Step 4: Implement `syncRazorpaySubscriptionRecord` in `src/lib/razorpay/sync.ts`**

- Map `sub.current_start` -> `current_period_start`, `sub.current_end ?? sub.charge_at` -> `current_period_end` via `unixSecondsToIso`.
- Store `short_url: sub.short_url ?? null` so `past_due`/`incomplete` rows preserve a hosted retry link.
- Inspect `existingRow` (`razorpay_subscription_id, status, cancel_at_period_end`) by `business_id` when either incoming status is non-entitled (stale guard) OR incoming status is entitled (to preserve scheduled `cancel_at_period_end: true` on renewals/updates for the same subscription unless `forceCancelAtPeriodEnd === false`).
- Upsert into `public.subscriptions` with `{ onConflict: "business_id" }`.

- [ ] **Step 5: Delete `src/lib/stripe/client.ts`, `src/lib/stripe/sync.ts`, `tests/lib/stripe-sync.test.ts` and run tests**

Run: `npx vitest run tests/lib/razorpay-sync.test.ts`
Expected: PASS (all cases passing).

- [ ] **Step 6: Commit**

```bash
git add src/lib/razorpay tests/lib/razorpay-sync.test.ts
git rm src/lib/stripe/client.ts src/lib/stripe/sync.ts tests/lib/stripe-sync.test.ts
git commit -m "feat(billing): add Razorpay client, HMAC verification, and subscription sync"
```

---

### Task 3: Billing API Routes (`checkout`, `verify`, `manage`)

**Files:**
- Create: `src/app/api/billing/checkout/route.ts`
- Create: `src/app/api/billing/verify/route.ts`
- Create: `src/app/api/billing/manage/route.ts`
- Delete: `src/app/api/stripe/checkout/route.ts`, `src/app/api/stripe/portal/route.ts`

**Interfaces:**
- Consumes: `getRazorpayClient`, `getPlanIdForInterval`, `verifyCheckoutSignature`, `getRazorpayEnv` (`client.ts`), `syncRazorpaySubscriptionRecord` (`sync.ts`), `createClient` (`server.ts`), `createAdminClient` (`admin.ts`).
- Produces:
  - `POST /api/billing/checkout` body `{ interval: "month" | "year" }` -> `200 { keyId, subscriptionId, shortUrl, businessName, interval, prefill: { name, email, contact } }`
  - `POST /api/billing/verify` body `{ razorpay_payment_id: string, razorpay_subscription_id: string, razorpay_signature: string }` -> `200 { ok: true, planTier, status }`
  - `POST /api/billing/manage` body `{ action: "cancel" } | { action: "switch_interval", targetInterval: "month" | "year" } | { action: "retry_payment" }` -> `200 { ok: true, shortUrl?, keyId?, subscriptionId?, message }`

- [ ] **Step 1: Implement `POST /api/billing/checkout/route.ts`**

- Authenticate user + load owned `businesses` row (`id, business_name, owner_name, email, phone`).
- Query existing `subscriptions` (`razorpay_customer_id, razorpay_subscription_id, plan_tier, status`).
- Return `409 { error: "...", manageRecommended: true }` if `razorpay_subscription_id` exists and `status` is `active | trialing | past_due`.
- Reuse `razorpay_customer_id` or call `razorpay.customers.create({ name: business.owner_name || business.business_name, email, contact: phone || undefined, fail_existing: 0, notes: { business_id: business.id, owner_id: user.id } })`.
- Persist `razorpay_customer_id` via `admin.from("subscriptions").upsert(..., { onConflict: "business_id" })` if newly created.
- Create Razorpay Subscription via `razorpay.subscriptions.create({ plan_id: getPlanIdForInterval(interval), customer_id: razorpayCustomerId, customer_notify: 1, total_count: interval === "year" ? 10 : 120, quantity: 1, notes: { business_id: business.id, owner_id: user.id, interval } })`.
- Persist `razorpay_subscription_id`, `razorpay_plan_id`, and `short_url` for `incomplete` state only when workspace is not currently entitled (`!existingSubscription || !PRO_ENTITLED_STATUSES.has(existingSubscription.status)`), so abandoned modal still exposes a resume/retry link if needed while staying Free tier.
- Return sanitized `{ keyId: getRazorpayEnv().RAZORPAY_KEY_ID, subscriptionId: subscription.id, shortUrl: subscription.short_url ?? null, businessName: business.business_name, interval, prefill: { name: business.owner_name || business.business_name, email: business.email || user.email || "", contact: business.phone || "" } }`.

- [ ] **Step 2: Implement `POST /api/billing/verify/route.ts`**

- Authenticate user + load owned `businesses.id`.
- Validate `{ razorpay_payment_id, razorpay_subscription_id, razorpay_signature }` with Zod.
- Run `verifyCheckoutSignature(...)`; return `400 { error: "Invalid payment signature" }` on mismatch.
- Fetch live subscription from Razorpay (`razorpay.subscriptions.fetch(razorpay_subscription_id)`).
- **Review Focus #4 (Ownership check):** Check `fetchedSub.notes?.business_id === business.id` OR DB `subscriptions` row for `business.id` already stores `razorpay_subscription_id === razorpay_subscription_id`. If neither matches, return `403 { error: "Subscription does not belong to this workspace" }`.
- Call `syncRazorpaySubscriptionRecord(fetchedSub, { fallbackBusinessId: business.id, preserveCancelAtPeriodEnd: false })`.
- Return `200 { ok: true, subscriptionId: fetchedSub.id }`.

- [ ] **Step 3: Implement `POST /api/billing/manage/route.ts`**

- Authenticate user + load owned `businesses.id` + `subscriptions` row.
- Validate `{ action }` discriminated union with Zod:
  - `action: "cancel"`: require `razorpay_subscription_id`; call `razorpay.subscriptions.cancel(subId, true)` (boolean `true` for cycle-end!); call `syncRazorpaySubscriptionRecord(updated, { fallbackBusinessId: business.id, forceCancelAtPeriodEnd: true })`; return `200 { ok: true, action: "cancel", message: "Subscription will cancel at the end of the current billing period." }`.
  - `action: "switch_interval"`: require active `razorpay_subscription_id`; map `targetInterval` to `getPlanIdForInterval(targetInterval)`; call `razorpay.subscriptions.update(subId, { plan_id, schedule_change_at: "cycle_end" })`; sync via `syncRazorpaySubscriptionRecord(updated, { fallbackBusinessId: business.id })`; catch Razorpay mandate restriction errors cleanly with actionable `400` message telling user UPI mandates may require canceling at cycle end and re-subscribing to the new interval.
  - `action: "retry_payment"`: fetch `razorpay.subscriptions.fetch(subId)`, update stored `short_url`, return `200 { ok: true, action: "retry_payment", keyId: getRazorpayEnv().RAZORPAY_KEY_ID, subscriptionId: fetched.id, shortUrl: fetched.short_url ?? subscription.short_url ?? null }`.

- [ ] **Step 4: Remove `src/app/api/stripe/checkout/route.ts` and `src/app/api/stripe/portal/route.ts`**

(Route tests for Tasks 3 and 4 run together in Task 4 after webhook route is added.)

- [ ] **Step 5: Commit**

```bash
git add src/app/api/billing
git rm src/app/api/stripe/checkout/route.ts src/app/api/stripe/portal/route.ts
git commit -m "feat(billing): add Razorpay checkout, verify, and manage API routes"
```

---

### Task 4: Razorpay Webhook Route & Full API Route Tests

**Files:**
- Create: `src/app/api/webhooks/razorpay/route.ts`
- Delete: `src/app/api/webhooks/stripe/route.ts`, `tests/api/stripe-routes.test.ts`
- Test: `tests/api/billing-routes.test.ts`

**Interfaces:**
- Consumes: `verifyWebhookSignature` (`client.ts`), `syncRazorpaySubscriptionRecord` (`sync.ts`), `createAdminClient` (`admin.ts`).
- Produces:
  - `POST /api/webhooks/razorpay`: raw text body read -> `x-razorpay-signature` HMAC verification -> `billing_webhook_events` idempotency insert (`x-razorpay-event-id` header or deterministic fallback `${event.event}:${subEntity.id}:${event.created_at}`) -> subscription sync -> rollback receipt row on failure.

- [ ] **Step 1: Implement `src/app/api/webhooks/razorpay/route.ts`**

Handle these Razorpay webhook events (`payload.subscription.entity`):
- `subscription.authenticated`
- `subscription.activated`
- `subscription.charged`
- `subscription.pending`
- `subscription.halted`
- `subscription.cancelled`
- `subscription.completed`
- `subscription.paused`
- `subscription.resumed`
- `subscription.updated`

All unhandled events return `200 { received: true }` after recording idempotency key. If `syncRazorpaySubscriptionRecord` throws, delete the `billing_webhook_events` row for `eventId` and return `500` so Razorpay retries delivery cleanly.

- [ ] **Step 2: Write comprehensive route tests in `tests/api/billing-routes.test.ts`**

Cover all 4 routes (`checkout`, `verify`, `manage`, `webhooks/razorpay`):
1. `checkout`: unauthenticated -> `401`, missing business -> `404`, invalid interval -> `400`, existing active/trialing/past_due sub -> `409 { manageRecommended: true }`, new customer creates Razorpay customer + subscription with `customer_notify: 1` & returns sanitized `keyId` + `subscriptionId` + `shortUrl` (never `RAZORPAY_KEY_SECRET`), existing `razorpay_customer_id` reuses customer.
2. `verify` (**Review Focus #4**): invalid/tampered signature -> `400`; valid signature whose fetched subscription `notes.business_id` belongs to another workspace -> `403`; matching owned workspace calls `syncRazorpaySubscriptionRecord` and returns `200`.
3. `manage` (**Review Focus #2 & #5**): `cancel` passes boolean `true` to `razorpay.subscriptions.cancel(subId, true)` and syncs with `forceCancelAtPeriodEnd: true`; `switch_interval` calls `subscriptions.update(subId, { plan_id, schedule_change_at: "cycle_end" })` and surfaces clean `400` if UPI mandate rejects change; `retry_payment` returns `shortUrl` and `subscriptionId`.
4. `webhooks/razorpay` (**Review Focus #3**): missing/invalid `x-razorpay-signature` -> `400` without touching DB; duplicate `x-razorpay-event-id` (`23505`) -> `200 { duplicate: true }`; `subscription.activated` / `subscription.charged` / `subscription.pending` / `subscription.halted` / `subscription.cancelled` sync subscription entity; processing throw rolls back idempotency row and returns `500`.

- [ ] **Step 3: Delete Stripe webhook & old test file, run Vitest**

Run: `npx vitest run tests/api/billing-routes.test.ts`
Expected: PASS (all route tests green).

- [ ] **Step 4: Commit**

```bash
git add src/app/api/webhooks/razorpay/route.ts tests/api/billing-routes.test.ts
git rm src/app/api/webhooks/stripe/route.ts tests/api/stripe-routes.test.ts
git commit -m "feat(billing): add Razorpay webhook endpoint and billing API tests"
```

---

### Task 5: Client Billing API & Dynamic Razorpay Checkout Loader

**Files:**
- Modify: `src/lib/billing/client-api.ts:1-88`

**Interfaces:**
- Produces in `src/lib/billing/client-api.ts`:
  - `RazorpayCheckoutSessionData`: `{ keyId: string; subscriptionId: string; shortUrl: string | null; businessName: string; interval: BillingInterval; prefill: { name: string; email: string; contact: string } }`
  - `RazorpayCheckoutCallbackResponse`: `{ razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }`
  - `createRazorpayCheckoutSession(interval: BillingInterval): Promise<{ ok: true; data: RazorpayCheckoutSessionData } | { ok: false; manageRecommended: boolean; error: string }>`
  - `verifyRazorpayPayment(payload: RazorpayCheckoutCallbackResponse): Promise<{ ok: true } | { ok: false; error: string }>`
  - `manageRazorpaySubscription(body: { action: "cancel" } | { action: "switch_interval"; targetInterval: BillingInterval } | { action: "retry_payment" }): Promise<{ ok: true; shortUrl?: string | null; keyId?: string; subscriptionId?: string; message?: string } | { ok: false; error: string }>`
  - `loadRazorpayCheckoutScript(): Promise<boolean>` (idempotently injects `<script src="https://checkout.razorpay.com/v1/checkout.js">` and resolves `true` when `window.Razorpay` is available, `false` on load error; safe no-op if already loaded).
  - `launchRazorpaySubscriptionCheckout(options: { session: RazorpayCheckoutSessionData; description: string; onSuccess: (resp: RazorpayCheckoutCallbackResponse) => Promise<void>; onDismiss: () => void; onScriptUnavailable: () => void }): Promise<void>` (opens `window.Razorpay` modal if loaded, or cleanly falls back to `onScriptUnavailable` / `shortUrl` if script fails to load e.g. aggressive ad-blocker).

- [ ] **Step 1: Rewrite `src/lib/billing/client-api.ts` for Razorpay endpoints and modal loader**

Add minimal ambient declaration on `window` for `Razorpay` constructor inside `src/lib/billing/client-api.ts` (avoiding global pollution or modifying external `.d.ts` files).

- [ ] **Step 2: Run typecheck on `src/lib/billing/client-api.ts`**

Run: `npx tsc --noEmit` (checking only remaining UI files if any still import `requestStripeCheckout`).

- [ ] **Step 3: Commit**

```bash
git add src/lib/billing/client-api.ts
git commit -m "feat(billing): add Razorpay client API helpers and Checkout script loader"
```

---

### Task 6: Pricing & Settings Billing UI + Component Tests

**Files:**
- Modify: `src/app/pricing/page.tsx:78-117`
- Modify: `src/components/billing/pricing-cards.tsx:1-485`
- Modify: `src/components/billing/billing-settings-tab.tsx:1-435`
- Modify: `tests/components/billing-ui.test.tsx`

**Interfaces:**
- Consumes: `createRazorpayCheckoutSession`, `verifyRazorpayPayment`, `manageRazorpaySubscription`, `launchRazorpaySubscriptionCheckout` from `src/lib/billing/client-api.ts`.

- [ ] **Step 1: Update `src/app/pricing/page.tsx`**

Replace `subscription?.stripe_subscription_id` -> `subscription?.razorpay_subscription_id` and `hasStripeCustomer={Boolean(subscription?.stripe_customer_id)}` -> `hasBillingProfile={Boolean(subscription?.razorpay_customer_id || subscription?.razorpay_subscription_id)}`.

- [ ] **Step 2: Update `src/components/billing/pricing-cards.tsx`**

- Update `PricingCardsProps`: rename `hasStripeCustomer` -> `hasBillingProfile`.
- Remove Stripe wording ("Stripe Portal", "Manage Billing in Stripe", "Open existing Stripe billing portal", "update your payment method in Stripe"):
  - Active/past-due Pro CTA -> `<Link href="/settings?tab=billing">Manage Subscription</Link>` (and if `isWarningPastDue`, button triggers `manageRazorpaySubscription({ action: "retry_payment" })` opening Razorpay `shortUrl` / modal!).
  - Free workspace **Upgrade to Pro** button -> calls `createRazorpayCheckoutSession(interval)`, launches Razorpay modal via `launchRazorpaySubscriptionCheckout(...)`, verifies via `verifyRazorpayPayment(...)`, and navigates via `router.push("/settings?tab=billing&checkout=success")` + `router.refresh()`.
  - If `checkout.razorpay.com` script is blocked (`onScriptUnavailable`) and `shortUrl` is returned, open `window.location.assign(session.shortUrl)` as automatic fallback.
  - On modal dismiss (`onDismiss`), clear `pendingAction` and keep user cleanly on `/pricing` without false error toasts.

- [ ] **Step 3: Update `src/components/billing/billing-settings-tab.tsx`**

- Remove Stripe copy and `hasStripeCustomer`; derive `hasRazorpaySub = Boolean(subscription?.razorpay_subscription_id)`.
- On Free plan: keep **Upgrade Pro Monthly (₹499/mo)** & **Upgrade Pro Yearly (₹4,990/yr · Save 2 months)** launching Razorpay Checkout modal, then `verifyRazorpayPayment` + `router.refresh()` + success toast.
- On Active / Trialing Pro plan: replace `"Manage Billing in Stripe"` with:
  - **Switch to Yearly / Monthly (at renewal)** button calling `manageRazorpaySubscription({ action: "switch_interval", targetInterval })` -> `router.refresh()`.
  - **Cancel Subscription at Period End** button (disabled/hidden once `subscription.cancel_at_period_end` is `true`, guarded with an inline confirm prompt or AlertDialog before firing `manageRazorpaySubscription({ action: "cancel" })`).
- On `past_due` (Razorpay `pending` grace state) or `incomplete` with `short_url`: show **"Complete / Retry Payment"** button calling `manageRazorpaySubscription({ action: "retry_payment" })` -> redirects to `shortUrl`.

- [ ] **Step 4: Update `tests/components/billing-ui.test.tsx`**

- Update `SAMPLE_SUBSCRIPTION` test fixtures from `stripe_*` fields to `razorpay_customer_id`, `razorpay_subscription_id`, `razorpay_plan_id`, `short_url`.
- Replace `requestStripeCheckout` / `requestStripePortal` tests with `createRazorpayCheckoutSession`, `verifyRazorpayPayment`, `manageRazorpaySubscription`, plus UI assertions verifying zero `"Stripe"` strings remain and Cancel / Retry / Switch Interval buttons render conditionally by subscription status.

- [ ] **Step 5: Run billing UI tests**

Run: `npx vitest run tests/components/billing-ui.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/pricing/page.tsx src/components/billing/pricing-cards.tsx src/components/billing/billing-settings-tab.tsx tests/components/billing-ui.test.tsx
git commit -m "feat(billing): integrate Razorpay Checkout modal and billing controls in UI"
```

---

### Task 7: Full Verification, Cleanup Check & Production Cutover

**Files:**
- Verify: entire `src/`, `tests/`, `supabase/`

- [ ] **Step 1: Verify zero stray `stripe` code references remain in `src/` and `tests/`**

Run:
```powershell
Get-ChildItem -Path src,tests -Recurse -File | Select-String -Pattern "stripe|STRIPE_"
```
Expected: zero matches (all billing now routes through Razorpay).

- [ ] **Step 2: Run full verification suite**

Run sequentially and verify every check exits `0` with zero failures/skips:
1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `npm run build`

- [ ] **Step 3: Production Cutover Checklist (External Dashboards — required before deploying to Vercel)**

1. **Supabase SQL Editor:** Run `supabase/migrations/20261204000001_razorpay_subscriptions.sql` on your Supabase project (`hnhfudiiqztmqawszath`) so `subscriptions` and `billing_webhook_events` match the new code.
2. **Razorpay Dashboard (Test Mode first, then Live once Razorpay KYC is approved):**
   - Go to **Subscriptions → Plans** and create two plans (`INR`):
     - **HisaabPro Pro Monthly:** `₹499` / `1 Month` -> copy `plan_...` as `RAZORPAY_PLAN_PRO_MONTHLY`
     - **HisaabPro Pro Yearly:** `₹4,990` / `1 Year` -> copy `plan_...` as `RAZORPAY_PLAN_PRO_YEARLY`
   - Go to **Account & Settings → API Keys** -> generate Key ID (`RAZORPAY_KEY_ID`) + Key Secret (`RAZORPAY_KEY_SECRET`).
   - Go to **Account & Settings → Webhooks** -> add webhook:
     - URL: `https://hisaab-pro-qxu6.vercel.app/api/webhooks/razorpay`
     - Secret: set a strong random string -> save as `RAZORPAY_WEBHOOK_SECRET`
     - Events: enable all `subscription.*` events (`subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `subscription.paused`, `subscription.resumed`, `subscription.updated`).
3. **Environment Variables (`.env.local` + Vercel `hisaab-pro-qxu6`):**
   - Remove the 4 `STRIPE_*` variables.
   - Add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_PRO_MONTHLY`, `RAZORPAY_PLAN_PRO_YEARLY`.
4. **Push & Verify Live:** Push `main` to GitHub (triggers Vercel deployment), test **Upgrade to Pro →** in Razorpay Test Mode using UPI/Card test checkout on `https://hisaab-pro-qxu6.vercel.app/pricing`.

- [ ] **Step 4: Final commit (if any cleanups) & handoff**

```bash
git status
```
