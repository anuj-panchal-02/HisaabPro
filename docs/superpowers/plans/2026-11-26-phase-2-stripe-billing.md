# Phase 2: Stripe SaaS Billing & Plan Gating Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement self-service Stripe Subscriptions (`Free` + `Pro` Monthly/Yearly), Stripe Customer Portal, idempotent webhook sync, server-side plan limits, branding controls, `/pricing`, and `Settings → Billing`.

**Architecture:** Persist one subscription record per business in `public.subscriptions` plus idempotent event receipts in `public.stripe_webhook_events`, written strictly via a server-only Supabase admin client. Enforce Free-tier quotas (10 finalized invoices/IST month, 20 active customers, no CSV export, attribution footer) inside existing Server Actions, Route Handlers, PDF generation, and an updated `get_public_invoice` RPC, while exposing Checkout/Portal APIs and clean billing UI.

**Tech Stack:** Next.js 16.4.6 App Router, Stripe Node SDK (`stripe`), Supabase Postgres + RLS, Zod, React 19, Phase 1 UI primitives + `sonner`, Vitest.

**Spec:** [docs/superpowers/specs/2026-11-26-saas-stripe-ui-roadmap-design.md](file:///c:/Users/anujp/OneDrive/Desktop/Projects/HisaabPro/docs/superpowers/specs/2026-11-26-saas-stripe-ui-roadmap-design.md)

## Global Constraints

- Active paid tier is **Pro only** (`₹499/mo` or `₹4,990/yr`); **Business** tier and multi-user Teams are out of scope.
- Never trust client-supplied `priceId`, `plan_tier`, or `?checkout=success` query parameters to grant entitlements — always map tier/interval to server env Price IDs and treat verified Stripe webhooks as the source of truth.
- `stripe_webhook_events` and `subscriptions` mutations happen strictly via `service_role` (`createAdminClient()`); `authenticated` users only have `SELECT` on their own `subscriptions` row.
- `getStripeEnv()` must fail lazily when Stripe routes are called without env config, so non-Stripe pages, builds, and unit tests run without Stripe keys present.
- Existing records remain readable and payable if a workspace downgrades from Pro to Free.

## Review Focus

- **Duplicate checkout race / re-subscribe:** An active, trialing, or `past_due` subscriber hitting `POST /api/stripe/checkout` must receive `409` with `{ portalRecommended: true }` rather than creating a second concurrent Stripe subscription.
- **Webhook idempotency & out-of-order delivery:** Stripe retrying the same `event.id` must short-circuit via `stripe_webhook_events` unique primary key (`23505`), and `checkout.session.completed` arriving before/after `customer.subscription.updated` must converge cleanly to the same `subscriptions` row.
- **Free quota bypasses:** Free users cannot bypass the 10-invoice monthly cap by finalizing then cancelling (cancelled invoices with `finalized_at` in the current IST month still count), nor bypass the 20-active-customer cap by archiving → creating → restoring (`restoreCustomer` enforces the same cap as `createCustomer`).
- **Anonymous public invoice branding leak:** `anon` cannot query `subscriptions` under RLS; `get_public_invoice(p_token)` must compute `show_branding` inside `SECURITY DEFINER` SQL without exposing billing metadata.
- **Unauthenticated `/pricing` signup funnel:** Clicking Upgrade while signed out must preserve `?redirectTo=/pricing` through `/register` → email callback → `/onboarding` → `completeOnboarding` via `sanitizeRedirectPath`.

---

### Task 1: Database Migration, Types & Plan Entitlements Core

**Files:**
- Create: `supabase/migrations/20261126000004_stripe_subscriptions.sql`
- Modify: `src/types/database.ts:20-260,545-688`
- Create: `src/lib/billing/plans.ts`
- Create: `src/lib/billing/entitlements.ts`
- Test: `tests/lib/entitlements.test.ts`

**Interfaces:**
- Produces:
  - SQL tables `public.subscriptions`, `public.stripe_webhook_events`, updated `public.get_public_invoice(p_token text)` returning `show_branding: boolean`
  - Types in `src/types/database.ts`: `PlanTier` (`"free" | "pro"`), `BillingInterval` (`"month" | "year"`), `SubscriptionStatus`, `SubscriptionRow`, `PublicInvoice.show_branding?: boolean`
  - `PLANS`, `FREE_LIMITS` (`MAX_FINALIZED_INVOICES_PER_MONTH = 10`, `MAX_ACTIVE_CUSTOMERS = 20`) in `src/lib/billing/plans.ts`
  - Pure functions in `src/lib/billing/entitlements.ts`:
    - `resolveEffectivePlanTier(subscription: Pick<SubscriptionRow, "plan_tier" | "status"> | null): PlanTier`
    - `isBillingWarningStatus(status: SubscriptionStatus | null | undefined): boolean`
    - `canFinalizeInvoice(tier: PlanTier, finalizedThisMonthCount: number): boolean`
    - `canCreateOrRestoreCustomer(tier: PlanTier, activeCustomerCount: number): boolean`
    - `canExportCsv(tier: PlanTier): boolean`
    - `shouldShowBranding(tier: PlanTier): boolean`
    - `getCurrentIstMonthBounds(now?: Date): { startIso: string; endExclusiveIso: string }`

- [ ] **Step 1: Write unit tests for entitlements and IST month bounds**

Create `tests/lib/entitlements.test.ts` testing:
- `resolveEffectivePlanTier`: `null` → `"free"`; `{ plan_tier: "pro", status: "active" }` → `"pro"`; `trialing` → `"pro"`; `past_due` → `"pro"`; `canceled` / `unpaid` / `incomplete` → `"free"`.
- `canFinalizeInvoice("free", 9)` is `true`, `canFinalizeInvoice("free", 10)` is `false`, `canFinalizeInvoice("pro", 500)` is `true`.
- `canCreateOrRestoreCustomer("free", 19)` is `true`, `canCreateOrRestoreCustomer("free", 20)` is `false`, `canCreateOrRestoreCustomer("pro", 500)` is `true`.
- `canExportCsv("free")` is `false`, `canExportCsv("pro")` is `true`.
- `shouldShowBranding("free")` is `true`, `shouldShowBranding("pro")` is `false`.
- `getCurrentIstMonthBounds`: boundary check around UTC `2026-11-30T19:00:00.000Z` (which is `2026-12-01 00:30 IST`!) returning December IST bounds (`2026-11-30T18:30:00.000Z` to `2026-12-31T18:30:00.000Z`).

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run tests/lib/entitlements.test.ts`
Expected: FAIL with missing module errors.

- [ ] **Step 3: Create migration `supabase/migrations/20261126000004_stripe_subscriptions.sql`**

Include:
- `public.subscriptions` table with `trg_subscriptions_updated_at`, indexes on `(business_id)`, `(stripe_customer_id)`, `(stripe_subscription_id)`
- `public.stripe_webhook_events` table
- RLS enabled on both + `SELECT` policy for `authenticated` on `subscriptions` (`owner_id = auth.uid()`) + `GRANT SELECT ON public.subscriptions TO authenticated` + `GRANT ALL ON public.subscriptions, public.stripe_webhook_events TO service_role`
- `CREATE OR REPLACE FUNCTION public.get_public_invoice(p_token text)` adding `LEFT JOIN public.subscriptions` to compute `'show_branding', NOT (COALESCE(s.plan_tier, 'free') = 'pro' AND COALESCE(s.status, 'active') IN ('active', 'trialing', 'past_due'))`.

- [ ] **Step 4: Update `src/types/database.ts` and implement `plans.ts` & `entitlements.ts`**

Add `subscriptions` and `stripe_webhook_events` table definitions to `Database["public"]["Tables"]`, add optional `show_branding?: boolean` to `PublicInvoice`, and implement `plans.ts` + `entitlements.ts`.

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest run tests/lib/entitlements.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261126000004_stripe_subscriptions.sql src/types/database.ts src/lib/billing/plans.ts src/lib/billing/entitlements.ts tests/lib/entitlements.test.ts
git commit -m "feat(billing): add Stripe subscription schema, plan config, and pure entitlements"
```

---

### Task 2: Stripe SDK, Environment Config, Admin Client & Billing Queries

**Files:**
- Modify: `package.json` (install `stripe`)
- Modify: `.env.example` (document Stripe env vars)
- Modify: `src/lib/env.server.ts:1-25`
- Create: `src/lib/supabase/admin.ts`
- Create: `src/lib/stripe/client.ts`
- Create: `src/lib/stripe/sync.ts`
- Create: `src/lib/queries/billing.ts`
- Test: `tests/lib/stripe-sync.test.ts`

**Interfaces:**
- Consumes: `PlanTier`, `BillingInterval`, `SubscriptionRow` from `@/types/database`; `resolveEffectivePlanTier`, `getCurrentIstMonthBounds` from `@/lib/billing/entitlements`
- Produces:
  - `getStripeEnv()` in `src/lib/env.server.ts`
  - `createAdminClient()` in `src/lib/supabase/admin.ts`
  - `getStripeClient()` and `resolveIntervalFromPriceId(priceId: string): BillingInterval | null` and `getPriceIdForInterval(interval: BillingInterval): string` in `src/lib/stripe/client.ts`
  - `syncStripeSubscriptionRecord(sub: Stripe.Subscription, fallbackBusinessId?: string): Promise<void>` in `src/lib/stripe/sync.ts`
  - `getBusinessBillingContext(businessId: string): Promise<BusinessBillingContext>` in `src/lib/queries/billing.ts` returning `{ subscription, effectiveTier, isWarningPastDue, finalizedInvoicesThisMonth, activeCustomersCount }`

- [ ] **Step 1: Install `stripe` and write unit tests in `tests/lib/stripe-sync.test.ts`**

Run `npm install stripe` and create `tests/lib/stripe-sync.test.ts` covering:
- `getPriceIdForInterval("month" | "year")` and `resolveIntervalFromPriceId(...)` mapping.
- `syncStripeSubscriptionRecord` mapping Stripe `active`, `past_due`, `canceled`, `cancel_at_period_end`, `current_period_start`, `current_period_end` into a `subscriptions` upsert via mocked `createAdminClient()`.
- Rejecting / throwing if neither `metadata.business_id` nor an existing `stripe_customer_id` matches a business.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run tests/lib/stripe-sync.test.ts`
Expected: FAIL with missing module errors.

- [ ] **Step 3: Implement `env.server.ts`, `admin.ts`, `stripe/client.ts`, `stripe/sync.ts`, `queries/billing.ts`, and update `.env.example`**

Ensure `createAdminClient()` throws if called in a browser bundle, `getStripeClient()` uses `getStripeEnv().STRIPE_SECRET_KEY`, and `getBusinessBillingContext(businessId)` uses `createClient()` with `count: "exact", head: true` queries on `invoices` (`not("finalized_at", "is", null)`, `gte("finalized_at", startIso)`, `lt("finalized_at", endExclusiveIso)`) and `customers` (`is("archived_at", null)`).

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/lib/stripe-sync.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json .env.example src/lib/env.server.ts src/lib/supabase/admin.ts src/lib/stripe/client.ts src/lib/stripe/sync.ts src/lib/queries/billing.ts tests/lib/stripe-sync.test.ts
git commit -m "feat(billing): add Stripe client, admin Supabase client, webhook sync, and billing queries"
```

---

### Task 3: Stripe API Routes (Checkout, Customer Portal, Idempotent Webhook)

**Files:**
- Create: `src/app/api/stripe/checkout/route.ts`
- Create: `src/app/api/stripe/portal/route.ts`
- Create: `src/app/api/webhooks/stripe/route.ts`
- Test: `tests/api/stripe-routes.test.ts`

**Interfaces:**
- Consumes: `getStripeClient`, `getPriceIdForInterval`, `syncStripeSubscriptionRecord`, `createAdminClient`, `getStripeEnv`
- Produces:
  - `POST /api/stripe/checkout` (body `{ interval: "month" | "year" }` → `{ url }`, or `409 { error, portalRecommended: true }` if already active/trialing/past_due)
  - `POST /api/stripe/portal` (`→ { url }`)
  - `POST /api/webhooks/stripe` (signature-verified + `stripe_webhook_events` idempotent handler)

- [ ] **Step 1: Write unit/route tests in `tests/api/stripe-routes.test.ts`**

Test:
- `POST /api/stripe/checkout`: `401` unauthenticated; `400` invalid interval; `409` if already subscribed (`active` / `past_due`); `200 { url }` creating/reusing `stripe_customer_id` and setting `client_reference_id` + `subscription_data.metadata.business_id`.
- `POST /api/stripe/portal`: `401` unauthenticated; `400` if no `stripe_customer_id`; `200 { url }`.
- `POST /api/webhooks/stripe`: `400` on missing/invalid `stripe-signature`; `200 { duplicate: true }` when `stripe_webhook_events` insert returns `23505`; `200` and syncs on `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run tests/api/stripe-routes.test.ts`
Expected: FAIL with missing route modules.

- [ ] **Step 3: Implement `/api/stripe/checkout`, `/api/stripe/portal`, and `/api/webhooks/stripe`**

Handle raw text body in webhook via `await request.text()`. Always log & reject signature errors cleanly without leaking secrets.

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/api/stripe-routes.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/stripe/checkout/route.ts src/app/api/stripe/portal/route.ts src/app/api/webhooks/stripe/route.ts tests/api/stripe-routes.test.ts
git commit -m "feat(billing): add Stripe Checkout, Customer Portal, and idempotent webhook handlers"
```

---

### Task 4: Server-Side Plan Gating, PDF/Public Branding & Pricing Signup Funnel

**Files:**
- Modify: `src/actions/invoices.ts:276-387` (`finalizeInvoiceAction`, `finalizeDraftByIdAction`)
- Modify: `src/actions/customers.ts:52-89,147-203` (`createCustomer`, `restoreCustomer`)
- Modify: `src/app/api/reports/export/route.ts:1-60`
- Modify: `src/lib/pdf/invoice-pdf.tsx` (add optional `showBranding?: boolean` prop, default `false` for backward compat)
- Modify: `src/app/api/invoices/[id]/pdf/route.ts:57-86` (pass `showBranding`)
- Modify: `src/app/i/[token]/page.tsx:246-250` (render attribution footer only when `invoice.show_branding !== false`)
- Modify: `src/actions/auth.ts:102-144` (`signUp(input, redirectTo?)`), `src/components/auth/register-form.tsx`, `src/app/(auth)/register/page.tsx`, `src/app/onboarding/page.tsx`, `src/components/onboarding/onboarding-form.tsx`, `src/actions/business.ts` (`completeOnboarding` reading sanitized `redirectTo`)
- Modify/Add tests: `tests/actions/plan-gating.test.ts`, `tests/lib/auth.test.ts`

**Interfaces:**
- Consumes: `getBusinessBillingContext` from `@/lib/queries/billing`, `canFinalizeInvoice`, `canCreateOrRestoreCustomer`, `canExportCsv`, `shouldShowBranding` from `@/lib/billing/entitlements`
- Extends: `InvoiceActionResult` & `CustomerActionResult` with optional `code?: "PLAN_LIMIT_REACHED"`

- [ ] **Step 1: Write tests for Free-tier quota enforcement & branding**

Create `tests/actions/plan-gating.test.ts` covering:
- `finalizeInvoiceAction` & `finalizeDraftByIdAction` reject with `code: "PLAN_LIMIT_REACHED"` when Free user has `10` finalized invoices in the current IST month; succeed for Pro user.
- `createCustomer` & `restoreCustomer` reject with `code: "PLAN_LIMIT_REACHED"` when Free user has `20` active customers; succeed for Pro user.
- `GET /api/reports/export` returns `403` JSON `{ error, code: "PRO_REQUIRED" }` for Free user and `200` CSV for Pro user.
- `InvoicePdfDocument` includes `"Generated with HisaabPro"` when `showBranding: true` and omits it when `showBranding: false`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/actions/plan-gating.test.ts`
Expected: FAIL.

- [ ] **Step 3: Wire enforcement in `invoices.ts`, `customers.ts`, `export/route.ts`, PDF/public views, and `?redirectTo` funnel**

Note: Update existing action test mocks (`tests/actions/invoices.test.ts`, `tests/actions/customers.test.ts`) if needed so mocked workspaces default cleanly or mock `getBusinessBillingContext` to `"pro"` / `0` usage without breaking existing test assertions.

- [ ] **Step 4: Run all tests and typecheck**

Run: `npm test && npm run typecheck`
Expected: All existing + new tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/actions/invoices.ts src/actions/customers.ts src/app/api/reports/export/route.ts src/lib/pdf/invoice-pdf.tsx src/app/api/invoices/[id]/pdf/route.ts src/app/i/[token]/page.tsx src/actions/auth.ts src/components/auth/register-form.tsx src/app/(auth)/register/page.tsx src/app/onboarding/page.tsx src/components/onboarding/onboarding-form.tsx src/actions/business.ts tests/actions/plan-gating.test.ts tests/actions/invoices.test.ts tests/actions/customers.test.ts
git commit -m "feat(billing): enforce Free/Pro quotas, PDF/public branding, and pricing signup redirect"
```

---

### Task 5: `/pricing`, `Settings → Billing` Tab, Upgrade CTAs & AppShell Plan Badge

**Files:**
- Create: `src/components/billing/pricing-cards.tsx`
- Create: `src/components/billing/billing-settings-tab.tsx`
- Create: `src/app/pricing/page.tsx`
- Modify: `src/app/(app)/layout.tsx:1-38` (pass `planTier` from `getBusinessBillingContext`)
- Modify: `src/app/(app)/settings/page.tsx:19-68` (add `"billing"` tab + fetch `billingContext`)
- Modify: `src/components/settings/settings-tabs.tsx` (add `"billing"` tab item + panel)
- Modify: `src/components/invoices/invoice-builder.tsx`, `src/components/invoices/invoice-detail-actions.tsx`, `src/components/customers/customer-form-dialog.tsx`, `src/components/customers/customer-list-client.tsx`, `src/components/reports/reports-client.tsx` (toast/upgrade CTA linking to `/pricing` when `PLAN_LIMIT_REACHED` or Free CSV export)

**Interfaces:**
- Consumes: `getBusinessBillingContext`, `PLANS`, `FREE_LIMITS`, `POST /api/stripe/checkout`, `POST /api/stripe/portal`, `sonner` `toast`
- Produces: `/pricing` route, `/settings?tab=billing` view

- [ ] **Step 1: Implement `pricing-cards.tsx` & `/pricing` route**

Monthly / Yearly billing toggle (`₹499/mo` vs `₹4,990/yr`, highlighting 2 months saved), clear Free vs Pro comparison table, authenticated checkout trigger vs unauthenticated `/register?redirectTo=/pricing`, plus active/past-due portal handoff when already subscribed.

- [ ] **Step 2: Implement `billing-settings-tab.tsx` and wire `"billing"` into Settings & `AppShell`**

Display current plan tier (`Free` / `Pro`), billing cycle & next renewal (or `cancel_at_period_end` notice), `past_due` warning alert, live usage meters (`Finalized invoices this IST month: X / 10`, `Active customers: Y / 20`), Upgrade CTA or **Manage Billing in Stripe** Portal button, and checkout return toast (`?checkout=success` note clarifying webhook confirmation if still syncing).

- [ ] **Step 3: Add upgrade prompts & `sonner` feedback on gated actions**

Surface a direct `"Upgrade to Pro"` CTA link/toast in Invoice Builder, Customer create/restore, and Reports CSV Export button when blocked on Free.

- [ ] **Step 4: Run complete Phase 2 verification**

Run: `npm test && npm run typecheck && npm run lint && npm run build`
Expected: All tests pass, 0 lint errors, 0 type errors, production build succeeds with `/pricing`, `/api/stripe/checkout`, `/api/stripe/portal`, and `/api/webhooks/stripe` routes compiled.

- [ ] **Step 5: Commit**

```bash
git add src/components/billing/ src/app/pricing/ src/app/(app)/layout.tsx src/app/(app)/settings/page.tsx src/components/settings/settings-tabs.tsx src/components/invoices/ src/components/customers/ src/components/reports/
git commit -m "feat(billing): add /pricing page, Settings Billing tab, AppShell plan badge, and upgrade prompts"
```
