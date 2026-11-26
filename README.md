# HisaabPro

**WhatsApp-first invoicing, GST billing, payment tracking, and public invoice sharing built for Indian freelancers, agencies, and SMBs.**

HisaabPro models all monetary values in exact integer paise (`bigint`) to prevent floating-point rounding drift, formats currency in Indian numbering (`₹1,23,456.00`), enforces multi-tenant isolation via Supabase Row-Level Security (RLS) plus server-side workspace checks, and connects Indian billing workflows directly to WhatsApp Click-to-Chat.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, React 19, TypeScript)
- **Styling & UI:** Tailwind CSS v4, shadcn/ui (`@base-ui/react`), Lucide icons
- **Backend & Database:** Supabase (PostgreSQL, Auth, Storage, RLS, atomic `SECURITY DEFINER` RPCs)
- **Validation & Forms:** Zod v4, React Hook Form (`@hookform/resolvers`)
- **PDF Engine:** `@react-pdf/renderer` (deterministic A4 PDF generation with bundled `Geist-Regular.ttf` for `₹` glyph rendering)
- **Charts:** Recharts (6-month INR revenue & collections chart)
- **Testing & Tooling:** Vitest (`vitest`), TypeScript (`tsc --noEmit`), ESLint (`eslint`)

---

## Implemented MVP Features

### Phase 1: Foundation, Schema, Auth & Onboarding
- **Integer-Paise & IST Utilities:** `formatINR`, `rupeesInputToPaise`, `paiseToRupeesInput`, `normalizeIndianPhone`, and `formatDateIN`.
- **PostgreSQL Schema & Security:** 7 relational tables (`businesses`, `business_settings`, `customers`, `invoices`, `invoice_items`, `payments`, `reminder_logs`), `invoices_with_effective_status` view (`security_invoker = true`), strict `owner_id = auth.uid()` + draft-only immutability RLS policies, `business-logos` storage bucket policies, and atomic `SECURITY DEFINER` RPCs (`finalize_invoice`, `update_draft_invoice_with_items`, `cancel_invoice`, `regenerate_invoice_share_token`, `record_payment`, `reverse_payment`, `get_public_invoice`).
- **Authentication & Route Protection:** Email/password registration, login, forgot/reset password, `/auth/callback` exchange, and middleware route protection redirecting unauthenticated users and incomplete onboarding sessions.
- **Business Onboarding (`/onboarding`):** Workspace creation, Indian state/GSTIN validation, invoice prefix setup, and PNG/JPEG logo upload verified by magic bytes.

### Phase 2: Core Billing, Dashboard, Customers & PDF Engine
- **Pure GST Calculation Engine:** Line-item discount, taxable value, basis-point (`tax_rate_bps`) GST math, `CGST + SGST` / `IGST` / `None` modes, overall invoice discount, additional charges, and IST-aware `overdue` status derivation.
- **App Shell & Dashboard (`/dashboard`):** Responsive desktop sidebar + mobile drawer/bottom navigation, KPI cards (total invoiced, collected, outstanding, overdue), 6-month Recharts INR bar chart, recent invoices, and quick actions.
- **Customer Management (`/customers`, `/customers/[id]`):** Searchable customer directory, active/archived tabs, inline/modal creation & editing, soft archive/restore, and per-customer invoice & payment ledger.
- **Split-Screen Invoice Builder (`/invoices`, `/invoices/new`, `/invoices/[id]/edit`, `/invoices/[id]`):** Live A4 preview, inline customer creation, draft saving, atomic finalization (`INV-YYYY-XXXX` numbering + immutable `business_snapshot` & `customer_snapshot`), duplication, and cancellation.
- **Server-Side PDF Generation (`/api/invoices/[id]/pdf`):** Authenticated A4 PDF streaming (`attachment` and `inline` dispositions), snapshot-preserving rendering, multi-page item tables, safe PNG/JPEG logo fetching, and bundled `Geist-Regular.ttf` font for `₹`.

### Phase 3: Payment Management
- **Payments Ledger (`/payments`) & Invoice Payment Actions:** Atomic payment recording (UPI, Bank Transfer, Cash, Card, Cheque, Other) via `record_invoice_payment` RPC, overpayment prevention, full/partial payment status transitions, and audited payment reversal (`reverse_invoice_payment` with mandatory reason).

### Phase 4: WhatsApp Workflows & Public Invoice Link
- **Public Share View (`/i/[token]`):** Unauthenticated read-only invoice view backed by `get_public_invoice_by_token` RPC, payment summary, print button, cancelled state banner, and share token regeneration.
- **WhatsApp Click-to-Chat & Reminder History:** Pre-filled invoice sharing message and 4 reminder templates (`gentle`, `due_today`, `overdue`, `final_notice`) with live editable text, clipboard/native share fallbacks, `wa.me` launch, and `reminder_logs` audit trail (`status = 'initiated'`).

### Phase 5: Reports, Settings & Verification
- **Reports & CSV Export (`/reports`, `/api/reports/export`):** IST date range presets (`Today`, `This Week`, `This Month`, `Last Month`, `This Year`, custom range), Revenue, Invoice, and Customer reports, payment method breakdown, and RFC-4180 formula-safe CSV downloads.
- **Workspace Settings (`/settings`):** 5-tab settings UI covering Business Profile & Logo, Invoice Preferences (prefix & next sequence), Tax Settings (GSTIN & default GST mode/rate), Payment Information (UPI & bank details), and Account Security (password update & sign out).

---

## Local Setup

### 1. Prerequisites
- Node.js 20+ and npm
- A [Supabase](https://supabase.com) project

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:

```bash
cp .env.example .env.local
```

Required variables in `.env.local`:
- `NEXT_PUBLIC_SUPABASE_URL` — Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Your Supabase anonymous/publishable key
- `SUPABASE_SERVICE_ROLE_KEY` — Server-only service role key (never import or expose in client bundles)
- `NEXT_PUBLIC_APP_URL` — Application base URL (e.g. `http://localhost:3000`)

### 4. Apply Database Migrations, RLS & Storage Bucket
Apply all SQL migrations in order to your Supabase database (either via the Supabase SQL Editor or `supabase db push` if using the Supabase CLI):

1. `supabase/migrations/20261126000001_initial_schema.sql` — Creates all 7 tables, indexes, `updated_at` triggers, `invoices_with_effective_status` view, initial RLS policies, core RPCs (`finalize_invoice`, `record_payment`, `reverse_payment`, `get_public_invoice`), and the `business-logos` storage bucket (`public = true`, 2 MB limit, PNG/JPEG/WebP allowed MIME types) with per-user folder policies (`auth.uid()::text`).
2. `supabase/migrations/20261126000002_harden_rls_and_atomic_rpcs.sql` — Hardens `set_updated_at()` `search_path`, restricts direct `invoices` / `invoice_items` mutations to `status = 'draft'`, removes direct `payments` insert/update policies in favor of RPCs, and adds atomic `cancel_invoice`, `update_draft_invoice_with_items`, and `regenerate_invoice_share_token` RPCs.
3. `supabase/migrations/20261126000003_grant_table_privileges.sql` — Grants explicit least-privilege DML permissions to `authenticated` and `service_role` on `public` tables and views while revoking broad `anon` table access.

> **Note:** In Supabase Auth settings, ensure **Site URL** is set to `http://localhost:3000` (for local dev) and add `http://localhost:3000/auth/callback` to **Redirect URLs**.

---

## Running Locally & Verification

```bash
# Start development server
npm run dev

# Run unit & route test suite (Vitest)
npm test

# Run TypeScript type check
npm run typecheck

# Run ESLint
npm run lint

# Build production bundle
npm run build
```

---

## Deployment (Vercel + Supabase)

1. Push the repository to GitHub/GitLab/Bitbucket and import the project into **Vercel**.
2. Set the environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` (your production `https://...` URL)
3. Update **Supabase Authentication → URL Configuration**:
   - Set **Site URL** to your production domain (`https://your-domain.com`)
   - Add `https://your-domain.com/auth/callback` to **Redirect URLs**
4. `next.config.ts` configures `outputFileTracingIncludes` for `/api/invoices/[id]/pdf` so `src/lib/pdf/fonts/Geist-Regular.ttf` is automatically traced and bundled into serverless deployments for `₹` PDF rendering.

---

## Remaining Limitations & External Configuration Notes

- **Live Supabase Credentials Required at Runtime:** Database queries, authentication, and logo storage require a configured Supabase project with both `20261126000001_initial_schema.sql` and `20261126000002_harden_rls_and_atomic_rpcs.sql` applied.
- **WhatsApp Click-to-Chat (Manual Send):** Invoice sharing and payment reminders open WhatsApp (`wa.me`) with pre-filled text and log reminders as `initiated`. Automated background delivery via the WhatsApp Business Cloud API is intentionally outside MVP scope.
- **No Automated GST Portal Filing:** HisaabPro computes line-item and invoice-level CGST/SGST/IGST totals and exports CSV reports, but does not submit GSTR-1/GSTR-3B filings directly to the GSTN portal.
- **Single Business Workspace per User:** MVP enforces one business per authenticated owner (`businesses.owner_id` unique constraint).
- **Single Currency (`INR`):** Currency is locked to `INR` (`₹`) with integer paise (`bigint`) storage and Indian numbering format.
