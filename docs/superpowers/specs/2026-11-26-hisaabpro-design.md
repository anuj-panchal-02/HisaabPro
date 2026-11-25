# HisaabPro — Product Workflow & Architecture Design

**Date:** 2026-11-26  
**Product Name:** HisaabPro  
**Type:** Multi-tenant WhatsApp-First Invoicing & Billing SaaS (India)  
**Status:** Design Specification (Pending Approval)

---

## 1. Intent & Why

HisaabPro replaces scattered Excel sheets, Word templates, paper bills, and manual WhatsApp follow-ups for Indian freelancers, small businesses, and agencies (1–10 employees).

**Core Value Proposition:** Create a GST-ready invoice, download its PDF, share it on WhatsApp, and track payments in under 60 seconds—without accounting jargon or ERP bloat.

**Target Activation Goal:** A newly signed-up business owner can onboard, create their first invoice, and download/share it within 5 minutes.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals (MVP)
1. **Under-60-Second Invoice-to-WhatsApp Loop:** Inline customer creation, auto-numbering, integer-paise GST math, live preview, PDF download, and WhatsApp click-to-chat sharing.
2. **Accurate Receivables & Payment Tracking:** Full, partial, and multiple payments per invoice; payment reversal with audit trail; automatic server-derived invoice statuses.
3. **WhatsApp-First Collections:** Prefilled WhatsApp click-to-chat messages for invoice sharing and 4 payment reminder templates, with reminder initiation history.
4. **Multi-Tenant Security:** Strict Supabase Row Level Security (RLS) isolating every workspace, server-side calculation validation, and high-entropy token-protected public invoice links.
5. **Polished SaaS UX:** Linear/Stripe-inspired minimal UI (deep navy/indigo primary, blue accent, crisp cards, real empty states, loading skeletons, mobile-first responsiveness).

### Non-Goals (Out of Scope for MVP)
- Automated WhatsApp Business API delivery or scheduled background WhatsApp sending (MVP uses `wa.me` click-to-chat; user reviews and sends).
- Online payment gateway integration (Razorpay/Stripe/UPI auto-reconciliation).
- GST return filing, GSTR exports, E-invoicing / IRN generation, or full double-entry bookkeeping.
- Inventory/warehouse management, purchase orders, payroll, or native iOS/Android apps.
- Subscription paywall / billing tier enforcement (all MVP features are unlocked for initial validation; `businesses` schema remains extensible for future plan tiers).

### Anti-Goals (Failure Modes to Prevent)
- Hardcoded dashboard stats, fake analytics, or non-functional placeholder buttons.
- Floating-point rounding errors in INR/GST math.
- Silent mutation of finalized invoices or historical PDFs when customer/business profiles are edited later.
- Falsely marking WhatsApp reminders as "delivered" or "read" when the app only opened `wa.me`.
- Trusting client-supplied totals, statuses, or `business_id`s without server-side validation and RLS.

---

## 3. Constraints & Technology Stack

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Lucide icons.
- **Forms & Validation:** React Hook Form + Zod (shared schemas for client UX and server validation).
- **Charts:** Recharts (for Dashboard Revenue vs. Collection chart and Reports).
- **PDF Generation:** `@react-pdf/renderer` running server-side in a Next.js Route Handler (`/api/invoices/[id]/pdf`) so generated PDFs are deterministic, multi-page capable, and never clip or overlap.
- **Backend & Database:** Supabase (PostgreSQL, Supabase Auth, Row Level Security, Supabase Storage for business logos).
- **Hosting Target:** Vercel + Supabase Cloud (with `.env.example` and local/production setup instructions).

---

## 4. Approaches Considered

1. **Approach A: Next.js App Router + Supabase Full-Stack Monolith *(Selected)***
   - Single TypeScript codebase using Server Actions and Route Handlers for sensitive mutations, paise/GST recalculation, PDF generation, and CSV exports, backed by Supabase Auth + Postgres RLS + Storage.
   - *Trade-off:* Tighter coupling to Next.js server runtime for PDF rendering, in exchange for zero extra API-gateway boilerplate and fastest path to a secure, production-ready SaaS.
2. **Approach B: Next.js Frontend + Separate Node/Fastify Backend**
   - Cleaner only if a native mobile app needs a standalone REST API immediately; doubles auth-forwarding, deployment, and dev complexity for MVP.
3. **Approach C: Local SQLite Prototype First, Supabase Later**
   - Faster initial offline iteration, but bypasses multi-tenant RLS and real auth early, creating heavy rework.

---

## 5. Refined Product Workflow & User Journeys

### Navigation Structure
- **Desktop:** Persistent collapsible left sidebar + top contextual header.
- **Mobile:** Responsive drawer/bottom navigation + touch-friendly action bars + horizontally scrollable tables where needed.
- **Primary Routes:**
  1. `/dashboard` — Billing KPIs, Revenue vs. Collection chart, Recent Invoices, Upcoming & Overdue lists, Quick Actions.
  2. `/invoices` — Searchable/filterable invoice list, status tabs (`All`, `Draft`, `Sent`, `Partially Paid`, `Paid`, `Overdue`, `Cancelled`), bulk-free clean actions.
  3. `/invoices/new` & `/invoices/[id]/edit` — Split-screen invoice builder + live preview.
  4. `/invoices/[id]` — Finalized invoice detail view, payment history, reminder history, Download PDF, Print, WhatsApp Share, Record Payment, Duplicate, Cancel.
  5. `/customers` & `/customers/[id]` — Customer directory (search, filter, archive) and customer ledger (total invoiced, paid, outstanding, invoice history).
  6. `/payments` — Workspace-wide payment ledger, record payment modal, reverse/void payment with audit note.
  7. `/reports` — Revenue, Invoice, and Customer reports with preset date filters (`Today`, `This Week`, `This Month`, `Last Month`, `This Year`, `Custom`) and CSV export.
  8. `/settings` — Tabbed settings: Business Profile, Invoice Preferences, Tax Settings, Payment Information, Account Settings.
  9. `/i/[token]` — Public, read-only shared invoice view (no auth required, high-entropy `share_token`, shows only intended invoice + business payment info).

### Loop 1: Auth & Onboarding (< 5 Minutes)
1. User registers with email + password (or logs in / resets password via Supabase Auth).
2. Middleware/server layout checks if the user has a `businesses` record:
   - If missing, redirect to `/onboarding`.
   - Collect: Business Name, Owner Name, Email, Phone, Address, State, PIN Code, GSTIN (optional), Logo (optional, PNG/JPG/WebP <= 2MB), Default Currency (`INR` / `₹` locked as default), Invoice Prefix (default `INV-2026-`).
3. On completion, create `businesses` + `business_settings` row and redirect to `/dashboard` with a clean empty state and a prominent **Create Your First Invoice** CTA.

### Loop 2: Under-60-Second Invoice Creation & WhatsApp Share
1. **Customer Selection:** Searchable combobox of active (non-archived) customers + **"+ New Customer"** inline modal that creates the customer and selects them without losing invoice form state.
2. **Invoice Header:** Auto-generated unique `invoice_number` (`{prefix}{0001}`), Invoice Date (default today), Due Date (default +15 days or from `business_settings`), optional Reference Number.
3. **Line Items & Tax Engine (Integer Paise):**
   - Each item: Name, Description, Quantity (decimal/int >= 0), Unit Price (in ₹, stored as paise), Line Discount (₹, <= line subtotal), Tax Rate (`0%`, `5%`, `12%`, `18%`, `28%`, or custom).
   - Tax Mode: `None`, `Intra-state (CGST + SGST)` (splits tax 50/50), or `Inter-state (IGST)`.
   - Overall Discount + Additional Charges + Notes + Payment Terms (pre-filled from `business_settings`).
   - Live side-by-side (desktop) or toggleable (mobile) **Invoice Preview** showing exact INR formatting (`₹1,23,456.00`).
4. **Save Draft vs. Finalize:**
   - **Save as Draft:** Saves with status `draft`. Can be edited freely; never marked `overdue`.
   - **Finalize Invoice:** Server validates customer + >= 1 valid item, recalculates all totals in paise, freezes `business_snapshot` and `customer_snapshot` JSONB on the invoice, generates a cryptographic `share_token`, and sets status to `sent`.
5. **Share & PDF:**
   - **Download PDF:** Streams `/api/invoices/[id]/pdf` rendered from saved DB record + snapshots.
   - **Share on WhatsApp:** Opens `https://wa.me/{phone}?text={encodedMessage}` with customer name, invoice number, formatted ₹ amount, due date, and `/i/{share_token}` link. Uses Web Share API if supported on mobile, otherwise pairs cleanly with PDF download.

### Loop 3: Payment Recording, Status Derivation & Reminders
1. **Record Payment:** From `/invoices/[id]` or `/payments`, user enters Amount (default = `outstanding_amount`), Date, Method (`Cash`, `UPI`, `Bank Transfer`, `Cheque`, `Card`, `Other`), optional Transaction Reference & Notes.
   - Server prevents recording `amount <= 0` or `amount > outstanding_amount` (unless explicit future credit flow; blocked in MVP).
   - Idempotency/double-submit protection via disabled pending state + server-side balance check inside a transaction/RPC.
2. **Reverse Payment:** Users can reverse an erroneous valid payment with a mandatory reason; payment status becomes `reversed` (audit record preserved, excluded from `amount_paid`).
3. **Status Derivation (Server-Computed):**
   - `draft` → stays `draft`.
   - `cancelled` → stays `cancelled` (excluded from receivables).
   - `amount_paid >= total_amount` → `paid`.
   - `today > due_date` and `outstanding_amount > 0` → `overdue`.
   - `amount_paid > 0` and `outstanding_amount > 0` → `partially_paid`.
   - Otherwise → `sent`.
4. **WhatsApp Payment Reminders:**
   - 4 templates: `Upcoming Payment`, `Due Today`, `Overdue Payment`, `Second Follow-up`.
   - User can preview/edit text, **Copy Text**, or **Open WhatsApp**.
   - Clicking Open WhatsApp or Copy/Log records a row in `reminder_logs` with `status = 'initiated'` (explicitly labeled "Opened in WhatsApp" / "Initiated", never "Delivered" or "Read").

---

## 6. Database Schema & Multi-Tenant Security

All tables use `uuid` primary keys (`gen_random_uuid()`), `timestamptz` UTC timestamps, and integer `bigint` paise for monetary amounts.

| Table | Key Columns | Notes |
|---|---|---|
| `businesses` | `id`, `owner_id` (FK `auth.users`), `business_name`, `owner_name`, `email`, `phone`, `address`, `state`, `pincode`, `gstin`, `logo_url`, `currency` (`INR`), `invoice_prefix`, `next_invoice_seq` | One workspace per owner in MVP; `next_invoice_seq` ensures atomic unique numbering |
| `business_settings` | `id`, `business_id` (unique FK), `tax_preferences` (jsonb), `invoice_preferences` (jsonb), `payment_information` (jsonb) | Stores default GST mode/rates, default due days/terms/notes, UPI/bank details |
| `customers` | `id`, `business_id` (FK), `name`, `business_name`, `email`, `phone`, `billing_address`, `state`, `pincode`, `gstin`, `notes`, `archived_at` | Soft-archived via `archived_at`; never hard-deleted if linked to invoices |
| `invoices` | `id`, `business_id` (FK), `customer_id` (FK), `invoice_number` (nullable on draft), `reference_number`, `invoice_date`, `due_date`, `tax_type`, `subtotal_paise`, `discount_paise`, `additional_charges_paise`, `tax_paise`, `cgst_paise`, `sgst_paise`, `igst_paise`, `total_paise`, `amount_paid_paise`, `outstanding_paise`, `notes`, `terms`, `status`, `share_token` (unique), `business_snapshot` (jsonb), `customer_snapshot` (jsonb), `finalized_at` | `UNIQUE (business_id, invoice_number)` (partial/null-safe for drafts) |
| `invoice_items` | `id`, `invoice_id` (FK), `sort_order`, `name`, `description`, `quantity` (`numeric(12,3)`), `unit_price_paise`, `discount_paise`, `taxable_paise`, `tax_rate_bps` (int, e.g. 1800 = 18%), `tax_paise`, `line_total_paise` | Ordered line items |
| `payments` | `id`, `business_id` (FK), `invoice_id` (FK), `amount_paise`, `payment_method`, `payment_date`, `transaction_reference`, `notes`, `status` (`valid` \| `reversed`), `reversal_reason`, `reversed_at` | Never hard-deleted |
| `reminder_logs` | `id`, `business_id` (FK), `invoice_id` (FK), `reminder_type`, `channel` (`whatsapp`), `message_preview`, `initiated_at`, `initiated_by`, `status` (`initiated`) | Tracks follow-up history |

### RLS & Security Policies
- Every tenant table enables `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.
- Policy pattern: `business_id IN (SELECT id FROM businesses WHERE owner_id = auth.uid())` (and for `invoice_items`, via `invoice_id` belonging to user's business).
- `businesses`: `owner_id = auth.uid()`.
- Public `/i/[token]` route: reads via a dedicated server-side `SECURITY DEFINER` Postgres function `get_public_invoice(p_token text)` that returns only non-sensitive invoice, item, and business snapshot fields for finalized/non-draft invoices.
- `SUPABASE_SERVICE_ROLE_KEY` is never exposed to client bundles.

---

## 7. Phased Development Plan & Progress Tracking

We will maintain a living progress document at `docs/PROGRESS.md` alongside the implementation plan in `docs/superpowers/plans/`:

- **Phase 1: Project Foundation & Security** — Next.js + Tailwind + shadcn/ui setup, design tokens, Supabase schema migrations + RLS + Storage bucket, Auth (register/login/logout/forgot/reset), protected routes, Business Onboarding.
- **Phase 2: Core Billing & PDF Engine** — App shell (sidebar + mobile nav), Dashboard (real DB KPIs, Recharts chart, empty states), Customer CRUD + Archive + Detail Ledger, Split-screen Invoice Builder + Server Paise/GST Engine + Snapshots, Invoice List/Detail, `@react-pdf/renderer` PDF endpoint.
- **Phase 3: Payment Management & Status Engine** — Record full/partial/multiple payments, Reverse payment with audit reason, Server-derived status engine (`Draft`, `Sent`, `Partially Paid`, `Paid`, `Overdue`, `Cancelled`), Payments ledger page.
- **Phase 4: WhatsApp Workflows & Public Share** — Public read-only `/i/[token]` invoice page, WhatsApp click-to-chat invoice sharing, 4 payment reminder templates + Copy/Open WhatsApp + `reminder_logs` history.
- **Phase 5: Reports, Polish & Verification** — Revenue/Invoice/Customer reports with date presets & CSV export, Settings subsections, responsive QA, automated unit/integration tests for calculation, status, and payment edge cases, `.env.example` & `README.md`.

---

## 8. Architectural & Domain Decisions (Our Calls — Reviewable)

1. **Tax Order & CGST/SGST Split:** Line-item tax is computed on `(quantity * unit_price_paise) - line_discount_paise`. `Overall Discount` and `Additional Charges` apply post-tax to the invoice total (no ambiguous mixed-rate proration). For `Intra-state (CGST + SGST)`, odd tax paise are split as `cgst_paise = Math.floor(tax_paise / 2)` and `sgst_paise = tax_paise - cgst_paise` so `cgst + sgst === tax_paise` always holds.
2. **Dynamic `Overdue` Evaluation (IST):** `overdue` is derived dynamically on read (via a Postgres view `invoices_with_effective_status` and server helper) using `CURRENT_DATE AT TIME ZONE 'Asia/Kolkata'` whenever `status IN ('sent', 'partially_paid')`, `outstanding_paise > 0`, and `due_date < today_ist`. No background cron is needed for MVP.
3. **Sequential `invoice_number` Assignment:** Drafts keep `invoice_number = NULL` (displayed as `DRAFT` in UI) and do not consume `next_invoice_seq`. On finalization, an atomic Postgres function assigns `{invoice_prefix}{padded_seq}` (or validates a user-supplied override for uniqueness) and increments `next_invoice_seq`.
4. **Immutability & Cancellation Guard:** Finalized invoices (`sent`, `partially_paid`, `overdue`, `paid`) cannot be edited—users can **Duplicate** or **Cancel**. Cancelling an invoice with valid payments (`amount_paid_paise > 0`) is blocked until those payments are explicitly reversed with a reason, preserving payment audit integrity.
5. **Dashboard & Report Definitions:** "Total Invoiced / Revenue" sums `total_paise` of finalized, non-cancelled invoices by `invoice_date`. "Total Collected / Collection" sums `amount_paise` of `valid` payments by `payment_date`.
6. **Public `/i/[token]` Behavior:** Renders finalized invoices read-only with `total_paise`, `amount_paid_paise`, `outstanding_paise`, and payment status. If later `cancelled`, it renders a clear **Cancelled** banner instead of a 404. Business owners can regenerate `share_token` on `/invoices/[id]` to revoke an old link.
7. **Phone Normalization & Onboarding Fields:** 10-digit Indian phone numbers are normalized to `91XXXXXXXXXX` for `wa.me` links (existing country codes preserved). Onboarding requires `Business Name`, `Owner Name`, `Phone`, and `State` (with `Address`, `PIN`, `GSTIN`, `Logo` optional); `State` auto-suggests `CGST+SGST` vs. `IGST` in the invoice builder.

---

## 9. Left to the Builder

- Exact directory structure under `src/` (components, lib, actions, schemas).
- Selection of specific shadcn/ui primitives and Recharts configuration.
- Choice of unit test runner (e.g., Vitest) for testing paise/GST math, status derivation, and payment/edge-case rules.
