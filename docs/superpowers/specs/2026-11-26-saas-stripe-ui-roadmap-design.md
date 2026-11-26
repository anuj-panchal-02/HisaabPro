# HisaabPro SaaS Conversion — Stripe Subscriptions & Professional UI/UX Design Spec

**Date:** 2026-11-26  
**Product Name:** HisaabPro  
**Scope:** Multi-phase SaaS upgrade covering (1) Design System & UI Primitives, (2) Stripe Subscription Billing & Plan Gating (`Free` + `Pro`), and (3–5) Mobbin + Taste-guided Screen-by-Screen UI/UX Polish (Light-mode only).  
**Status:** Updated Specification (Pending Final Approval)

---

## 1. Intent & Why

HisaabPro has a working, verified single-workspace invoicing MVP on `feat/hisaabpro-mvp` (Next.js 16.4.6 App Router, React 19, Tailwind CSS v4, `@base-ui/react`, Supabase Auth/Postgres/RLS, `@react-pdf/renderer`, Recharts).

To turn this MVP into a finished, revenue-generating SaaS product:
1. **Monetization:** Businesses need self-service **Free** and **Pro** subscription tiers with **monthly and yearly** billing via **Stripe Checkout** and **Stripe Customer Portal**, enforced cleanly on the server. (**Business** tier is intentionally deferred until the future multi-user Teams phase.)
2. **Product Finish:** The current UI relies on only 6 primitives in `src/components/ui/`, hardcoded `indigo-*`/`slate-*` classes alongside unaligned `--primary` CSS variables in `src/app/globals.css`, inline `window.alert`/banner feedback, and MVP-density layouts. Upgrading the design system first and then polishing each screen using **Mobbin** real-product references and `taste` structural rules turns the MVP into a cohesive, light-mode-first SaaS experience without breaking any billing invariants.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Clean Phased Delivery:** Separate design-system foundations, Stripe billing engine, and screen-by-screen UI/UX redesigns into 5 independently testable phases.
2. **SaaS Subscription Revenue Engine (Stripe):** Support **Free** and **Pro** tiers with monthly & yearly cycles, Stripe Checkout, Stripe Customer Portal, idempotent webhook sync, usage metering, and server-side plan gating.
3. **Unified Light-Mode Design System:** Align `src/app/globals.css` tokens, local `Geist` Sans + Mono fonts, `sonner` toasts, and accessible `@base-ui/react` / shadcn primitives before redesigning pages.
4. **Evidence-Backed UI Polish:** Use Mobbin (`search_sections`, `search_screens`, `search_flows`) one target screen/flow at a time under `taste` rules (no gratuitous chrome, preserve all domain workflows and copy accuracy).

### Non-Goals (Out of Scope)
- **Business tier / multi-user Teams / RBAC** (deferred until the dedicated Teams phase; workspace remains single-owner `businesses.owner_id = auth.uid()`).
- **End-customer invoice payments via Stripe on `/i/[token]`** (Stripe is strictly for HisaabPro SaaS subscriptions).
- **Dark mode / theme switcher** (strictly light-mode-only across all phases).
- **Automated WhatsApp Business API delivery** (keeps existing click-to-chat workflow).
- **Multi-currency billing on user invoices** (user invoices remain locked to `INR`).

### Anti-Goals (Failure Modes to Prevent)
- Rewriting all screens in one giant PR (leads to regressions and unreviewable diffs).
- Client-only plan checks that can be bypassed by calling Server Actions or Route Handlers directly.
- Non-idempotent Stripe webhook processing, or unlocking Pro from `?checkout=success` URL params instead of verified webhook state.
- Breaking offline/sandbox `next build` by introducing `next/font/google` network dependencies (all fonts must stay `next/font/local`).
- Mutating or locking out historical invoices, customer ledgers, or payment recording if a subscriber downgrades back to Free.

---

## 3. Phased Execution Architecture

| Phase | Name | Focus | Independence |
|---|---|---|---|
| **Phase 1** | Design System & Core UI Primitives | `globals.css` brand tokens, local Sans+Mono fonts, `src/components/ui/*` primitives, `sonner` toasts, `AppShell` plan-badge slot | Zero DB changes; existing tests & screens stay functional |
| **Phase 2** | Stripe SaaS Billing & Plan Gating | `subscriptions` + `stripe_webhook_events` tables, Stripe SDK, Checkout & Portal APIs, `/api/webhooks/stripe`, usage metering, server gating, `/pricing`, Settings → Billing tab | Ships complete monetization without waiting for Phase 3–5 screen redesigns |
| **Phase 3** | UI Upgrade: Acquisition & Entry (Mobbin) | Landing page (`/` + live Pricing section), Auth (`/login`, `/register`, `/forgot-password`), Onboarding (`/onboarding`) | Public & entry funnel only |
| **Phase 4** | UI Upgrade: Core Workspace (Mobbin) | `/dashboard`, `/invoices`, `/customers` (list & detail), `/invoices/new` & `[id]/edit` | Logged-in daily workflow screens |
| **Phase 5** | UI Upgrade: Collections, Public Link & Settings (Mobbin) | `/invoices/[id]`, `/i/[token]`, `/payments`, `/reports`, `/settings` | Remaining detail/collection/admin views |

---

## 4. Phase 1 Design: Design System & Core UI Primitives

### 4.1 Token & Typography Alignment (Light-Mode Only)
- **`src/app/globals.css`:**
  - Align `--primary` (brand indigo `#4f46e5` in `oklch`), `--primary-foreground` (white), `--ring`, `--sidebar-primary`, `--sidebar-accent`, and `--chart-1..5` to HisaabPro's deep-navy/indigo + emerald/amber/rose semantic palette so components using `bg-primary` and `text-primary` match brand surfaces consistently without hardcoded `bg-indigo-600` overrides.
  - Keep existing `.dark` block untouched/valid in CSS for Tailwind compatibility; no dark-mode toggle or dark-mode classes are added.
- **`src/app/layout.tsx`:**
  - Keep `next/font/local` (no network font fetching). Bundle `GeistMono-Regular.ttf` alongside `src/lib/pdf/fonts/Geist-Regular.ttf` and expose `--font-geist-mono` mapped to `--font-mono` in `globals.css` for crisp tabular invoice numbers, GSTINs, and INR amounts.
  - Mount global `<Toaster position="top-right" richColors />` (`sonner`) inside root layout for non-blocking mutation feedback.

### 4.2 Core UI Primitives (`src/components/ui/`)
Built on already-installed `@base-ui/react` (`^1.9.0`), `class-variance-authority`, and `lucide-react` (matching existing `button.tsx` convention):
- `dialog.tsx` — accessible modal wrapper (`Dialog`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter`)
- `select.tsx` — styled native/accessible select wrapper matching `input.tsx` focus/error states
- `dropdown-menu.tsx` — accessible action menu (`@base-ui/react/menu`)
- `tabs.tsx` — accessible tab list & panels (`@base-ui/react/tabs`)
- `tooltip.tsx` — compact tooltip (`@base-ui/react/tooltip`)
- `skeleton.tsx` — reusable pulse placeholder primitive
- `badge.tsx` — generic semantic pill primitive (preserving `status-badge.tsx` for invoice states)
- `data-table.tsx` — shared responsive table shell (header styling, empty state, pagination bar)

### 4.3 `AppShell` Refinements (`src/components/layout/app-shell.tsx`)
- Migrate active nav & CTA buttons to design tokens (`bg-primary`, `text-primary`, `bg-sidebar-accent`).
- Add optional `planTier?: PlanTier` (`"free" | "pro"`) prop (default `"free"` in Phase 1; populated from `getBusinessBillingContext` in Phase 2) showing a compact sidebar plan badge (`Free` / `Pro`) linking to `/settings?tab=billing` or `/pricing`.

---

## 5. Phase 2 Design: Stripe SaaS Billing & Plan Gating

### 5.1 Plans, Pricing & Entitlements (`src/lib/billing/plans.ts`)

| Capability | Free (`free`) | Pro (`pro`) |
|---|---|---|
| **Monthly Price** | ₹0 | ₹499 / month |
| **Yearly Price** | ₹0 | ₹4,990 / year (save 2 months) |
| **Finalized Invoices / IST Month** | **10** | Unlimited |
| **Active (Non-Archived) Customers** | **20** | Unlimited |
| **Draft Invoices** | Unlimited | Unlimited |
| **CSV Report Exports (`/api/reports/export`)** | Blocked (403 + upgrade CTA) | Included |
| **PDF & Public `/i/[token]` Branding** | Footer shows HisaabPro attribution | Clean (hides PDF & `/i/[token]` footer attribution) |
| **WhatsApp Click-to-Chat & Reminders** | Included | Included |

### 5.2 Quota & Downgrade Rules (Builder Calls Locked)
1. **Monthly Finalized Quota:** Counts rows in `public.invoices` for `business_id` where `finalized_at` falls within the current `Asia/Kolkata` calendar month (computed via IST date bounds). Cancelled invoices that were finalized in that month **still count** toward the 10-invoice quota (prevents finalize → download → cancel bypass). Drafts remain unlimited.
2. **Active Customer Cap:** Counts rows in `public.customers` where `business_id = ... AND archived_at IS NULL`. Enforced in **both** `createCustomer` and `restoreCustomer` so users cannot archive → create → restore to bypass the 20-customer cap.
3. **Graceful Downgrade:** If a Pro user cancels and reverts to `free` while having >20 active customers or >10 past finalized invoices, **zero existing records are hidden or locked**. Recording payments, downloading PDFs, and viewing ledgers continue working; only finalizing >10 new invoices in the current IST month or adding/restoring active customers above 20 requires upgrading (or archiving customers down below 20).
4. **Branding Scope (`shouldShowBranding`):**
   - On Free: PDF footer includes `"Generated with HisaabPro"` and `/i/[token]` footer shows `"Read-only invoice shared via HisaabPro"`.
   - On Pro: PDF omits `"Generated with HisaabPro"` and `/i/[token]` omits the `"Read-only invoice shared via HisaabPro"` footer line (while keeping the business's own name & invoice header).
   - `get_public_invoice(p_token)` RPC is updated in migration 4 to include `show_branding: boolean` (derived server-side by joining `subscriptions`), so `anon` visitors see the correct footer without exposing subscription rows via RLS.

### 5.3 Database Schema (`supabase/migrations/20261126000004_stripe_subscriptions.sql`)
- **`public.subscriptions`** (1 row per `business_id`):
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE`
  - `stripe_customer_id text UNIQUE`
  - `stripe_subscription_id text UNIQUE`
  - `stripe_price_id text`
  - `plan_tier text NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro'))`
  - `billing_interval text CHECK (billing_interval IN ('month', 'year'))`
  - `status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid', 'incomplete_expired'))`
  - `cancel_at_period_end boolean NOT NULL DEFAULT false`
  - `current_period_start timestamptz`
  - `current_period_end timestamptz`
  - `created_at timestamptz NOT NULL DEFAULT now()`
  - `updated_at timestamptz NOT NULL DEFAULT now()`
- **`public.stripe_webhook_events`** (idempotency log):
  - `event_id text PRIMARY KEY`
  - `event_type text NOT NULL`
  - `processed_at timestamptz NOT NULL DEFAULT now()`
- **RLS & Privileges:**
  - `subscriptions`: RLS enabled; `SELECT` allowed only for `authenticated` where `business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid())`. No `INSERT`/`UPDATE`/`DELETE` for `authenticated`/`anon` (writes go strictly through `service_role`).
  - `stripe_webhook_events`: RLS enabled with no `authenticated`/`anon` policies (`service_role` only).
  - Explicit `GRANT SELECT ON public.subscriptions TO authenticated;` and `GRANT ALL ON public.subscriptions, public.stripe_webhook_events TO service_role;`.
- **RPC Update (`get_public_invoice`):** Add `'show_branding', v_show_branding` to the JSONB object returned by `public.get_public_invoice(p_token text)`.
- **Backward Compatibility:** Businesses without a `subscriptions` row resolve to `{ plan_tier: 'free', status: 'active' }`.

### 5.4 Environment & Admin Supabase Client
- **`src/lib/env.server.ts`:** Add `getStripeEnv()` validating:
  - `STRIPE_SECRET_KEY`
  - `STRIPE_WEBHOOK_SECRET`
  - `STRIPE_PRICE_PRO_MONTHLY`
  - `STRIPE_PRICE_PRO_YEARLY`
  Calling `getServerEnv()` remains non-breaking when Stripe isn't configured in non-Stripe routes/tests; `getStripeEnv()` throws clearly only when Stripe endpoints are invoked without configuration.
- **`src/lib/supabase/admin.ts`:** `createAdminClient()` using `SUPABASE_SERVICE_ROLE_KEY` (`persistSession: false`, `autoRefreshToken: false`), guarded against browser bundles (`typeof window !== "undefined"`).

### 5.5 Stripe API Routes (`stripe` npm package)
1. **`POST /api/stripe/checkout`:**
   - Authenticates user & loads `business`.
   - Validates body `{ interval: 'month' | 'year' }` with Zod (`Pro` is the single paid tier).
   - Maps `interval` → `STRIPE_PRICE_PRO_MONTHLY` or `STRIPE_PRICE_PRO_YEARLY` on the server.
   - **Duplicate Subscription Guard:** If the business already has a `subscriptions` row with non-null `stripe_subscription_id` and `status IN ('active', 'trialing', 'past_due')`, returns `409` with `{ error, portalRecommended: true }` (frontend routes them to Customer Portal instead of creating a duplicate subscription).
   - Ensures Stripe Customer exists (`subscriptions.stripe_customer_id` or `stripe.customers.create(...)` persisted via `createAdminClient()`).
   - Creates `stripe.checkout.sessions.create({ mode: 'subscription', customer, line_items: [{ price, quantity: 1 }], allow_promotion_codes: true, client_reference_id: business.id, subscription_data: { metadata: { business_id: business.id } }, metadata: { business_id: business.id, tier: 'pro', interval }, success_url: '${origin}/settings?tab=billing&checkout=success', cancel_url: '${origin}/pricing?checkout=cancelled' })` and returns `{ url }`.
2. **`POST /api/stripe/portal`:**
   - Authenticates user & loads `business`.
   - Loads `subscriptions.stripe_customer_id`; if missing, returns `400` (`"No Stripe billing profile found. Upgrade to Pro first."`).
   - Creates `stripe.billingPortal.sessions.create({ customer, return_url: '${origin}/settings?tab=billing' })` and returns `{ url }`.
3. **`POST /api/webhooks/stripe`:**
   - Reads raw `request.text()` + `stripe-signature` header; verifies via `stripe.webhooks.constructEvent`. Returns `400` on invalid signature.
   - Inserts `event.id` into `stripe_webhook_events` before processing; if Postgres unique violation `23505`, returns `200 { received: true, duplicate: true }`.
   - Handles `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.
   - Resolves `business_id` from metadata or `stripe_customer_id` lookup, maps `price.id` → `{ plan_tier: 'pro', billing_interval }`, and upserts `public.subscriptions` via `createAdminClient()`. (If `checkout.session.completed` arrives before `customer.subscription.*` or vice versa, both sync idempotently via `stripe_subscription_id` / `business_id`.)
   - **Status Entitlement Rule:** `active`, `trialing`, and `past_due` keep `pro` entitlements (with `past_due` showing a prominent billing warning banner + Customer Portal button); `canceled`, `unpaid`, `incomplete`, `incomplete_expired` fall back to `free`.

### 5.6 Signup Redirect Funnel Preservation (`?redirectTo`)
- When an unauthenticated visitor clicks **Upgrade to Pro** on `/pricing`, link to `/register?redirectTo=/pricing` (or `/login?redirectTo=/pricing`).
- Wire optional `redirectTo` (validated through existing `sanitizeRedirectPath`) across `src/app/(auth)/register/page.tsx`, `src/components/auth/register-form.tsx`, `src/actions/auth.ts` (`signUp` passes `next=/onboarding?redirectTo=...` into email confirmation callback & immediate redirect), `src/app/onboarding/page.tsx`, `src/components/onboarding/onboarding-form.tsx`, and `src/actions/business.ts` (`completeOnboarding`) so new users from `/pricing` complete onboarding first and then return straight to `/pricing` to check out.

### 5.7 Server-Side Enforcement & UI Surfaces
- **Enforcement Call Sites:**
  - `src/actions/invoices.ts` (`finalizeInvoiceAction` & `finalizeDraftByIdAction`) — returns `{ success: false, code: "PLAN_LIMIT_REACHED", error: "..." }` when Free monthly finalized quota (`10`) is reached.
  - `src/actions/customers.ts` (`createCustomer` & `restoreCustomer`) — returns `{ success: false, code: "PLAN_LIMIT_REACHED", error: "..." }` when Free active customer cap (`20`) is reached.
  - `src/app/api/reports/export/route.ts` — returns `403` JSON `{ error, code: "PRO_REQUIRED" }` when `free`.
  - `src/app/api/invoices/[id]/pdf/route.ts` & `src/lib/pdf/invoice-pdf.tsx` — sets `showBranding: shouldShowBranding(effectiveTier)`.
  - `src/app/i/[token]/page.tsx` — hides footer attribution when `invoice.show_branding === false`.
- **Phase 2 UI:**
  - **`/pricing` (`src/app/pricing/page.tsx` + `src/components/billing/pricing-cards.tsx`):** Public & logged-in pricing page with Monthly/Yearly toggle (`₹499/mo` vs `₹4,990/yr`), Free vs Pro feature comparison, and contextual CTAs (`Start Free`, `Upgrade to Pro`, `Current Plan`, `Manage in Portal`).
  - **`Settings → Billing` (`src/components/settings/settings-tabs.tsx` + `src/components/billing/billing-settings-tab.tsx`):** `billing` tab showing current plan, billing cycle & renewal/cancellation date, `past_due` alert banner, usage progress bars (`Invoices this month: X / 10`, `Active customers: Y / 20`), Upgrade button (for Free), and **Manage Billing** button (Customer Portal for paid/existing Stripe customers).
  - **Upgrade Prompts:** Clean toast/banner with direct link to `/pricing` or `/settings?tab=billing` in Invoice Builder, Customer Dialog/List, and Reports CSV export button.

---

## 6. Phases 3–5 Design: Mobbin + Taste UI/UX Protocol

Each screen or section in Phases 3–5 runs as its own focused **Mobbin Redesign Pass** (`redesign-screen` + `taste` rules):
1. **Scope & Job Walk:** Define the 1-line user job, reachable UI states, and up to 5 concrete structural problems blocking that job.
2. **Freeze Baseline (`Preserve List`):** Lock INR integer-paise math, GST rules, snapshot immutability, Server Action contracts, Stripe gating, light-mode-only palette, and existing routes.
3. **Mobbin Search & Direction Lock:** Query Mobbin (`search_sections`, `search_screens`, `search_flows`), inspect captures, group structural directions, and take one side whole.
4. **Plan Moves (≤ 5 moves/screen):** Build strictly with Phase 1 tokens & `src/components/ui/` primitives. Zero stock clutter or redundant subtitles.
5. **Apply & Verify:** Edit target files, run `npm run typecheck && npm run lint && npm test && npm run build`, and visually inspect desktop + mobile views.

### Screen Target Sequence
- **Phase 3 (Acquisition & Entry):**
  - 3A: Landing Page (`src/app/page.tsx`) with Hero, Product Preview, Feature/Workflow Grid, Integrated Pricing Section, Footer
  - 3B: Auth Flow (`/login`, `/register`, `/forgot-password`, `/reset-password`) & Onboarding (`/onboarding`)
- **Phase 4 (Core Workspace):**
  - 4A: Dashboard (`/dashboard`) — KPI cards, Revenue vs. Collection chart, Upcoming/Overdue lists, Recent Invoices, Free-plan usage meter
  - 4B: Invoices List (`/invoices`) & Customers (`/customers`, `/customers/[id]`)
  - 4C: Split-Screen Invoice Builder (`/invoices/new`, `/invoices/[id]/edit`)
- **Phase 5 (Collections, Public Link & Settings):**
  - 5A: Public Client Invoice (`/i/[token]`) & Finalized Invoice Detail (`/invoices/[id]`)
  - 5B: Payments Ledger (`/payments`), Reports (`/reports`), Settings (`/settings` across all 6 tabs including `billing`)
