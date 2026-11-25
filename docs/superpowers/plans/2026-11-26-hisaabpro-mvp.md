# HisaabPro MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **HisaabPro**, a multi-tenant WhatsApp-first invoicing and billing SaaS for Indian freelancers, small businesses, and agencies, complete with GST-capable paise calculations, server-side PDFs, payment tracking, WhatsApp click-to-chat workflows, and reports.

**Architecture:** Next.js App Router + TypeScript monolith using Tailwind CSS & shadcn/ui on the frontend, Server Actions & Route Handlers for validated mutations, PDF streaming (`@react-pdf/renderer`), and CSV exports, backed by Supabase Auth, PostgreSQL with strict Row Level Security (RLS), and Supabase Storage.

**Tech Stack:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Supabase (`@supabase/ssr`, `@supabase/supabase-js`), React Hook Form, Zod, Recharts, `@react-pdf/renderer`, Vitest.

**Spec:** [2026-11-26-hisaabpro-design.md](file:///c:/Users/anujp/OneDrive/Desktop/Projects/HisaabPro/docs/superpowers/specs/2026-11-26-hisaabpro-design.md)

## Global Constraints

- All monetary values MUST use integer paise (`bigint`) in DB and server/client calculations; never use floating-point arithmetic for currency.
- Default currency is `INR` (`₹`) formatted in Indian numbering (`₹1,23,456.00`).
- Multi-tenant isolation via Supabase RLS (`owner_id = auth.uid()`) AND server-side `getCurrentBusiness()` checks; never trust client-provided `business_id`.
- `SUPABASE_SERVICE_ROLE_KEY` must never be imported or exposed in client bundles.
- WhatsApp integration uses official `https://wa.me/{phone}?text=...` click-to-chat only; never mark reminders as "delivered" or "read".
- Finalized invoices are immutable (only Duplicate or Cancel); cancelling with valid payments is blocked until payments are reversed.
- Update `docs/PROGRESS.md` as each task is completed.

## Review Focus

- **Mixed-rate GST + post-tax overall discount & odd-paise CGST/SGST split:** Test line items with 5% and 18% GST, post-tax overall discount, and odd tax paise (e.g., 101 paise -> 50 CGST + 51 SGST).
- **Double-submit / concurrent payment exceeding outstanding balance:** Test that `record_payment` rejects `amount_paise > outstanding_paise` and never makes `outstanding_paise` negative.
- **IST Midnight `Overdue` boundary (`Asia/Kolkata`):** Test that an unpaid `sent` invoice with `due_date = yesterday (IST)` evaluates as `overdue`, while `draft` or `paid` or `cancelled` never becomes `overdue`.
- **Cross-tenant access & invalid `share_token`:** Test that `/api/invoices/[id]/pdf` and Server Actions reject another business's `id`, and `/i/[token]` handles invalid/cancelled tokens safely.
- **Phone normalization for `wa.me`:** Test 10-digit Indian numbers (`9876543210` -> `919876543210`), `+91` prefixed numbers, spaces/hyphens, and invalid short numbers.

---

## Phase 1: Project Foundation, Schema & Auth

### Task 1: Project Scaffold, Formatting Utilities & Test Runner

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `tailwind.config.ts`, `vitest.config.ts`, `.env.example`
- Create: `src/lib/format.ts`, `src/lib/env.ts`
- Test: `tests/lib/format.test.ts`

**Interfaces:**
- Produces: `formatINR(paise: number): string`, `paiseToRupeesInput(paise: number): string`, `rupeesToPaise(input: string | number): number`, `normalizeIndianPhone(phone: string): string | null`

- [ ] **Step 1: Initialize Next.js + TypeScript + Tailwind + dependencies**
  Run `npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --yes` and install `@supabase/supabase-js @supabase/ssr zod react-hook-form @hookform/resolvers lucide-react recharts @react-pdf/renderer` plus dev deps `vitest @vitejs/plugin-react`. Initialize shadcn/ui (`npx shadcn@latest init -y`).
- [ ] **Step 2: Create `.env.example` and `src/lib/env.ts`**
  Define `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_APP_URL`.
- [ ] **Step 3: Write failing tests in `tests/lib/format.test.ts`**
  Test `formatINR(1500000)` -> `"₹15,000.00"`, `formatINR(12345678)` -> `"₹1,23,456.78"`, `rupeesToPaise("149.99")` -> `14999`, `normalizeIndianPhone("+91 98765-43210")` -> `"919876543210"`, `normalizeIndianPhone("9876543210")` -> `"919876543210"`, `normalizeIndianPhone("123")` -> `null`.
- [ ] **Step 4: Run tests to verify failure**
  Run: `npx vitest run tests/lib/format.test.ts` -> Expected: FAIL.
- [ ] **Step 5: Implement `src/lib/format.ts` and verify tests pass**
  Run: `npx vitest run tests/lib/format.test.ts` -> Expected: PASS.
- [ ] **Step 6: Commit**
  `git add . && git commit -m "chore: scaffold Next.js app with formatting utils and vitest"`

### Task 2: Supabase Schema, Views, RPCs & RLS Policies

**Files:**
- Create: `supabase/migrations/20261126000001_initial_schema.sql`
- Create: `src/types/database.ts`

**Interfaces:**
- Produces: Tables `businesses`, `business_settings`, `customers`, `invoices`, `invoice_items`, `payments`, `reminder_logs`; view `invoices_with_effective_status`; RPCs `finalize_invoice`, `record_payment`, `reverse_payment`, `get_public_invoice`; TypeScript types in `src/types/database.ts`.

- [ ] **Step 1: Write `supabase/migrations/20261126000001_initial_schema.sql`**
  Include UUID PKs, integer `bigint` paise columns, `UNIQUE (business_id, invoice_number)` partial index (`WHERE invoice_number IS NOT NULL`), indexes on `(business_id, status)`, `(business_id, due_date)`, `share_token`, `invoices_with_effective_status` view using `CURRENT_DATE AT TIME ZONE 'Asia/Kolkata'`, atomic RPCs (`finalize_invoice`, `record_payment`, `reverse_payment`, `get_public_invoice`), RLS policies on all tables, and `business-logos` storage bucket policies.
- [ ] **Step 2: Create `src/types/database.ts`**
  Define strict TypeScript interfaces matching all tables, enums (`InvoiceStatus`, `TaxType`, `PaymentMethod`, `PaymentStatus`, `ReminderType`), and RPC return types.
- [ ] **Step 3: Verify TypeScript compilation**
  Run: `npx tsc --noEmit` -> Expected: 0 errors.
- [ ] **Step 4: Commit**
  `git add supabase/ src/types/ && git commit -m "feat: add Supabase schema, RLS policies, and atomic billing RPCs"`

### Task 3: Supabase Clients, Auth Flows & Route Protection

**Files:**
- Create: `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/middleware.ts`
- Create: `src/app/(auth)/login/page.tsx`, `src/app/(auth)/register/page.tsx`, `src/app/(auth)/forgot-password/page.tsx`, `src/app/(auth)/reset-password/page.tsx`, `src/app/auth/callback/route.ts`
- Create: `src/actions/auth.ts`

**Interfaces:**
- Produces: `createClient()` (browser & server), middleware protecting `/dashboard`, `/invoices`, `/customers`, `/payments`, `/reports`, `/settings`, `/onboarding`.

- [ ] **Step 1: Implement Supabase browser & server clients and `src/middleware.ts`**
  Refresh session cookies and redirect unauthenticated users from protected routes to `/login`; allow `/i/[token]` and auth routes publicly.
- [ ] **Step 2: Implement auth actions & pages (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/callback`)**
  Include Zod validation, loading states, inline errors, and clean SaaS auth layout.
- [ ] **Step 3: Verify TypeScript & build**
  Run: `npx tsc --noEmit` -> Expected: 0 errors.
- [ ] **Step 4: Commit**
  `git add src/ && git commit -m "feat: implement Supabase auth flows and protected route middleware"`

### Task 4: Business Onboarding & Workspace Isolation

**Files:**
- Create: `src/lib/workspace.ts`, `src/lib/schemas/business.ts`, `src/actions/business.ts`
- Create: `src/app/onboarding/page.tsx`

**Interfaces:**
- Consumes: `createClient()` from `src/lib/supabase/server.ts`
- Produces: `getCurrentBusiness(): Promise<Business | null>`, `requireBusiness(): Promise<Business>`, `completeOnboarding(formData)`

- [ ] **Step 1: Implement `src/lib/workspace.ts`**
  `getCurrentBusiness()` fetches the authenticated user and their `businesses` row; `requireBusiness()` redirects to `/login` if unauthenticated or `/onboarding` if no business exists.
- [ ] **Step 2: Implement `src/lib/schemas/business.ts` & `src/actions/business.ts`**
  Validate required onboarding fields (`business_name`, `owner_name`, `phone`, `state`), optional `email`, `address`, `pincode`, `gstin`, `invoice_prefix` (default `INV-2026-`), locked `INR` default, and logo upload (<= 2MB, `image/png | image/jpeg | image/webp`).
- [ ] **Step 3: Build `/onboarding` page**
  Clean 1-screen setup form with logo preview and validation errors.
- [ ] **Step 4: Verify TypeScript & commit**
  Run: `npx tsc --noEmit` -> Expected: 0 errors. Commit.

---

## Phase 2: Core Billing, Dashboard, Customers & PDF Engine

### Task 5: Pure Paise & GST Calculation Engine + Status Derivation (TDD)

**Files:**
- Create: `src/lib/billing/calculations.ts`, `src/lib/billing/status.ts`
- Test: `tests/lib/billing.test.ts`

**Interfaces:**
- Produces: `calculateLineItem(item)`, `calculateInvoiceTotals(items, taxType, overallDiscountPaise, additionalChargesPaise)`, `deriveEffectiveStatus(invoice, todayIst)`

- [ ] **Step 1: Write failing unit tests in `tests/lib/billing.test.ts`**
  Test:
  - Line item calculation: qty `2`, unit price `10000` (₹100), discount `1000` (₹10), tax `1800` bps (18%) -> taxable `19000`, tax `3420`, line total `22420`.
  - Odd-paise CGST/SGST split: tax `101` -> `cgst: 50`, `sgst: 51`.
  - IGST mode: `igst: 101`, `cgst: 0`, `sgst: 0`.
  - `No Tax` mode: all tax fields `0`.
  - Post-tax overall discount & additional charges, clamping / rejecting negative totals or discount > subtotal.
  - `deriveEffectiveStatus`: `draft` stays `draft` past due date; `cancelled` stays `cancelled`; `paid` stays `paid`; `sent` with `due_date < todayIst` -> `overdue`; `partially_paid` with `due_date < todayIst` -> `overdue`; `partially_paid` with `due_date >= todayIst` -> `partially_paid`.
- [ ] **Step 2: Run tests to verify failure**
  Run: `npx vitest run tests/lib/billing.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement `src/lib/billing/calculations.ts` and `src/lib/billing/status.ts`**
- [ ] **Step 4: Run tests to verify pass**
  Run: `npx vitest run tests/lib/billing.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**

### Task 6: App Shell & Dashboard with Real DB Metrics

**Files:**
- Create: `src/components/layout/app-shell.tsx`, `src/components/dashboard/revenue-chart.tsx`, `src/components/ui/empty-state.tsx`, `src/components/ui/status-badge.tsx`
- Create: `src/lib/queries/dashboard.ts`, `src/app/(app)/layout.tsx`, `src/app/(app)/dashboard/page.tsx`

**Interfaces:**
- Consumes: `requireBusiness()`, `formatINR()`, `deriveEffectiveStatus()`
- Produces: Persistent sidebar/mobile layout + `/dashboard` with 6 real KPI cards, Recharts Revenue vs. Collection chart, Recent Invoices, Upcoming Payments, Overdue Invoices, Quick Actions, and new-user Empty State.

- [ ] **Step 1: Build `AppShell` and `(app)/layout.tsx`**
  Enforce `requireBusiness()` in `(app)/layout.tsx`; render desktop sidebar + mobile navigation + top header.
- [ ] **Step 2: Implement `src/lib/queries/dashboard.ts` & `/dashboard/page.tsx`**
  Query real database tables (`invoices_with_effective_status`, `payments`, `customers`) for all 6 KPIs and 6-month Revenue vs. Collection chart data. Render empty states when `totalInvoices === 0`.
- [ ] **Step 3: Verify TypeScript & commit**

### Task 7: Customer Management (CRUD, Search, Archive & Ledger)

**Files:**
- Create: `src/lib/schemas/customer.ts`, `src/actions/customers.ts`, `src/lib/queries/customers.ts`
- Create: `src/app/(app)/customers/page.tsx`, `src/app/(app)/customers/[id]/page.tsx`, `src/components/customers/customer-form-dialog.tsx`

**Interfaces:**
- Produces: `createCustomer`, `updateCustomer`, `archiveCustomer`, `restoreCustomer`, `/customers`, `/customers/[id]`

- [ ] **Step 1: Implement Zod schema & Server Actions (`src/actions/customers.ts`)**
  Scoped via `requireBusiness()`; `archiveCustomer` sets `archived_at` (never hard-deletes if invoices exist).
- [ ] **Step 2: Build `/customers` list & `/customers/[id]` detail ledger**
  Search by name/business/phone, filter Active vs. Archived, show total invoiced, total paid, outstanding balance, and invoice history on `/customers/[id]`.
- [ ] **Step 3: Verify TypeScript & commit**

### Task 8: Split-Screen Invoice Builder, Finalization & Snapshots

**Files:**
- Create: `src/lib/schemas/invoice.ts`, `src/actions/invoices.ts`, `src/lib/queries/invoices.ts`
- Create: `src/components/invoices/invoice-builder.tsx`, `src/components/invoices/invoice-preview.tsx`
- Create: `src/app/(app)/invoices/page.tsx`, `src/app/(app)/invoices/new/page.tsx`, `src/app/(app)/invoices/[id]/edit/page.tsx`, `src/app/(app)/invoices/[id]/page.tsx`

**Interfaces:**
- Consumes: `calculateInvoiceTotals`, `CustomerFormDialog`, `finalize_invoice` RPC
- Produces: Full invoice lifecycle (Create Draft, Edit Draft, Finalize with snapshots & `share_token`, Duplicate, Cancel with payment guard, Detail view)

- [ ] **Step 1: Implement `src/lib/schemas/invoice.ts` & `src/actions/invoices.ts`**
  Server-side recalculation on every save; finalization calls `finalize_invoice` RPC; editing finalized invoices rejected; cancelling with `amount_paid_paise > 0` rejected.
- [ ] **Step 2: Build `InvoiceBuilder` + `InvoicePreview` (split-screen desktop, tabbed mobile)**
  Include inline "+ New Customer" modal that selects the newly created customer without losing draft state, plus auto-suggested GST mode from `business.state === customer.state`.
- [ ] **Step 3: Build `/invoices`, `/invoices/new`, `/invoices/[id]/edit`, `/invoices/[id]`**
- [ ] **Step 4: Verify TypeScript & commit**

### Task 9: Server-Side PDF Invoice Generation

**Files:**
- Create: `src/lib/pdf/invoice-pdf.tsx`, `src/app/api/invoices/[id]/pdf/route.ts`

**Interfaces:**
- Consumes: `requireBusiness()`, `formatINR()`, saved invoice + `business_snapshot` + `customer_snapshot` + `invoice_items`
- Produces: `GET /api/invoices/[id]/pdf` streaming `application/pdf`

- [ ] **Step 1: Build `InvoicePdfDocument` in `src/lib/pdf/invoice-pdf.tsx`**
  Render logo (when present), business details & optional GSTIN, customer details, invoice/due dates, multi-page item table, CGST/SGST or IGST breakdown, discounts, total, amount paid, balance due, payment info (UPI/bank), notes & terms.
- [ ] **Step 2: Implement `GET /api/invoices/[id]/pdf` route handler**
  Verify authenticated user owns `invoice.business_id`; return 401/404 otherwise.
- [ ] **Step 3: Verify TypeScript & commit**

---

## Phase 3: Payment Management

### Task 10: Record Payment, Reverse Payment & Payments Ledger

**Files:**
- Create: `src/lib/schemas/payment.ts`, `src/actions/payments.ts`, `src/lib/queries/payments.ts`
- Create: `src/components/payments/record-payment-dialog.tsx`, `src/app/(app)/payments/page.tsx`

**Interfaces:**
- Consumes: `record_payment` and `reverse_payment` RPCs
- Produces: Payment recording (with overpayment & double-submit protection), payment reversal with mandatory reason, `/payments` ledger page

- [ ] **Step 1: Implement `src/lib/schemas/payment.ts` & `src/actions/payments.ts`**
- [ ] **Step 2: Build `RecordPaymentDialog` and integrate on `/invoices/[id]` and `/payments`**
- [ ] **Step 3: Build `/payments` ledger with reverse-payment confirmation modal**
- [ ] **Step 4: Verify TypeScript & commit**

---

## Phase 4: WhatsApp Workflows & Public Invoice Link

### Task 11: Public Read-Only Shared Invoice View (`/i/[token]`)

**Files:**
- Create: `src/app/i/[token]/page.tsx`
- Modify: `src/actions/invoices.ts` (add `regenerateShareToken`)

**Interfaces:**
- Consumes: `get_public_invoice` RPC
- Produces: Public read-only invoice view with Cancelled banner when cancelled, and friendly unavailable state for invalid tokens.

- [ ] **Step 1: Build `/i/[token]/page.tsx`**
- [ ] **Step 2: Add `regenerateShareToken` action & button on `/invoices/[id]`**
- [ ] **Step 3: Verify TypeScript & commit**

### Task 12: WhatsApp Click-to-Chat Sharing & Payment Reminder Templates

**Files:**
- Create: `src/lib/whatsapp/templates.ts`, `src/actions/reminders.ts`, `src/components/invoices/whatsapp-actions.tsx`
- Test: `tests/lib/whatsapp.test.ts`

**Interfaces:**
- Consumes: `normalizeIndianPhone`, `formatINR`, `reminder_logs`
- Produces: `buildInvoiceShareMessage`, `buildReminderMessage` (4 templates: `upcoming`, `due_today`, `overdue`, `second_followup`), `buildWhatsAppUrl`, reminder history UI

- [ ] **Step 1: Write failing tests in `tests/lib/whatsapp.test.ts`**
  Verify message contents for share + 4 reminder templates and `wa.me` URL encoding.
- [ ] **Step 2: Run tests to verify failure, implement `templates.ts`, verify pass**
- [ ] **Step 3: Implement `src/actions/reminders.ts` & `WhatsAppActions` UI on `/invoices/[id]`**
  Explicitly label logged reminders as "Initiated in WhatsApp", never "Delivered" or "Read".
- [ ] **Step 4: Commit**

---

## Phase 5: Reports, Settings, Verification & Docs

### Task 13: Reports & CSV Export

**Files:**
- Create: `src/lib/csv.ts`, `src/lib/queries/reports.ts`, `src/app/api/reports/export/route.ts`, `src/app/(app)/reports/page.tsx`
- Test: `tests/lib/csv.test.ts`

**Interfaces:**
- Produces: Revenue, Invoice, and Customer reports with presets (`today`, `this_week`, `this_month`, `last_month`, `this_year`, `custom`) + safe CSV export.

- [ ] **Step 1: Write failing tests for CSV escaping & formula-injection neutralization in `tests/lib/csv.test.ts`**
- [ ] **Step 2: Implement `src/lib/csv.ts` and verify tests pass**
- [ ] **Step 3: Implement `src/lib/queries/reports.ts`, `/api/reports/export`, and `/reports/page.tsx`**
- [ ] **Step 4: Commit**

### Task 14: Settings Subsections & Account Management

**Files:**
- Create: `src/app/(app)/settings/page.tsx`, `src/components/settings/settings-tabs.tsx`
- Modify: `src/actions/business.ts`

- [ ] **Step 1: Implement `updateBusinessProfile`, `updateBusinessSettings` (invoice preferences, tax settings, payment info), and password update**
- [ ] **Step 2: Build `/settings` tabbed UI**
- [ ] **Step 3: Verify TypeScript & commit**

### Task 15: Full Verification, Security Check & Documentation

**Files:**
- Create: `README.md`
- Modify: `docs/PROGRESS.md`

- [ ] **Step 1: Run full test suite, typecheck, lint, and production build**
  Run: `npx vitest run && npm run typecheck && npm run lint && npm run build`
- [ ] **Step 2: Write `README.md`**
  Include local setup, Supabase migration & RLS instructions, `.env.example` reference, Vercel deployment steps, implemented features, and remaining external configuration notes.
- [ ] **Step 3: Mark all phases complete in `docs/PROGRESS.md` and commit**
