# Full UI/UX & Product Polish Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve all visual, responsive, accessibility, copy, and workflow polish issues identified during the live Desktop (`1440x900`) and Mobile (`390x844`) UI/UX audit across public, auth, and workspace routes.

**Architecture:** Group fixes cleanly by UI layer without changing core billing/GST calculations or database behavior: (1) shared primitives, address formatting, and route metadata; (2) unified public marketing/pricing header & footer plus 404/exit UX on invalid share links; (3) auth semantic hierarchy & AppShell/Dashboard layout decluttering; (4) invoice builder sticky clearance, action toolbar consolidation into a `DropdownMenu`, and mobile ledger filters; and (5) settings mobile tab scrolling, card spacing, billing overflow, and copy cleanup. All CSS changes preserve existing design tokens in `src/app/globals.css`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4, `@base-ui/react`, `lucide-react`, Recharts, Vitest, Playwright/browser verification on `http://localhost:3000`.

**Audit Source:** Live UI/UX Pro Max audit findings (Desktop `1440x900` & Mobile `390x844` on `http://localhost:3000`) paired with `docs/superpowers/specs/2026-11-26-saas-stripe-ui-roadmap-design.md`.

## Global Constraints

- Do not alter database schemas, server-side paise/GST math, RLS policies, or Stripe billing webhook behavior.
- Maintain light-mode semantic CSS variables (`bg-background`, `text-foreground`, `border-border`, `bg-card`, `text-primary`) and tabular numerals (`tabular-nums`) for all INR amounts.
- Mobile viewports (`375px–390px`) must have zero unintended page-level horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
- Interactive mobile controls (header menu trigger, primary CTAs, form buttons, action pills) should meet >= 40–44px tap comfort without breaking compact desktop table rows.
- Zero internal engineering jargon (`bigint paise`, `integer-paise`, `Postgres Row-Level Security`, `locked for MVP`, `Supabase authentication`) in user-facing copy.
- Keep existing Vitest suites passing and verify final changes with `npm run typecheck`, `npm run lint`, `npm test`, `npx next build --webpack`, and live browser spot-checks.

## Review Focus

- Native `<select>` styling across Windows Chromium (`block` + `appearance-none` + `[-webkit-appearance:none]`) so no double chevron (`▼ ⌄`) appears and long option text truncates cleanly instead of wrapping onto 2 lines inside fixed-height inputs.
- Fixed/sticky header offset clearance (`h-16` = `64px`) on `/invoices/new` (`xl:top-20`) so scrolled sticky preview cards never clip underneath the workspace top bar.
- Unauthenticated vs. authenticated header rendering on `/` and `/pricing` driven purely server-side via `getWorkspaceStatus()`, preventing hydration flicker and broken guest links to `/dashboard`.
- Invalid `/i/[token]` links returning HTTP `404` (`notFound()` or dedicated unavailable component with status) instead of `200 OK`, with clear navigation back to `/` and `/login`.
- Horizontal overflow on `/`, `/pricing`, and `/settings?tab=billing` at `390px` width caused by `whitespace-nowrap` CTAs or unstacked mobile containers.

---

### Task 1: Fix `<Select>` Double Arrows, Normalize Address Punctuation, and Add Missing Route Metadata

**Files:**
- Modify: `src/components/ui/select.tsx:24-35`
- Modify: `src/components/customers/customer-form-dialog.tsx:260-282`
- Modify: `src/components/payments/record-payment-dialog.tsx:198-220,305-328`
- Modify: `src/lib/format.ts` (add `normalizeDisplayAddress` helper)
- Modify: `src/components/invoices/invoice-preview.tsx` & `src/app/(app)/customers/[id]/page.tsx:270-276` (apply `normalizeDisplayAddress` on displayed addresses)
- Modify: `src/app/page.tsx`, `src/app/(app)/invoices/page.tsx`, `src/app/(app)/invoices/new/page.tsx`, `src/app/(app)/invoices/[id]/page.tsx`, `src/app/(app)/invoices/[id]/edit/page.tsx`
- Test: `tests/components/ui-primitives.test.tsx`, `tests/lib/format.test.ts`, `tests/components/invoices-customers.test.tsx`

**Interfaces:**
- Produces: `normalizeDisplayAddress(address: string | null | undefined): string | null` in `src/lib/format.ts` (collapses whitespace before commas/periods like `"Marol Naka , Andheri"` -> `"Marol Naka, Andheri"` and trims extra internal whitespace).
- Produces: Unified `<Select>` primitive (`src/components/ui/select.tsx`) using `block w-full appearance-none [-webkit-appearance:none] truncate pr-8` across every dropdown in dialogs and forms.

- [ ] **Step 1: Add failing tests for `Select` single-arrow styling and `normalizeDisplayAddress`**

In `tests/components/ui-primitives.test.tsx`, assert rendered `<Select>` includes `block`, `appearance-none`, and `[-webkit-appearance:none]` (never `flex` directly on `<select>`).
In `tests/lib/format.test.ts`, add cases verifying `normalizeDisplayAddress("Marol Naka , Andheri East") === "Marol Naka, Andheri East"` and `normalizeDisplayAddress("   ") === null`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run tests/components/ui-primitives.test.tsx tests/lib/format.test.ts`
Expected: FAIL on missing `normalizeDisplayAddress` export and `block` / `[-webkit-appearance:none]` classes.

- [ ] **Step 3: Fix `<Select>`, migrate raw dialog `<select>` elements, add `normalizeDisplayAddress`, and export missing `metadata`**

1. In `src/components/ui/select.tsx`, replace `flex` on `<select>` with `block truncate` and add `appearance-none [-webkit-appearance:none] bg-none` so Chromium never renders a second native dropdown glyph or wraps multi-line text vertically inside fixed `h-9` selects.
2. Replace raw `<select>` tags in `src/components/customers/customer-form-dialog.tsx` (`customer-state`) and `src/components/payments/record-payment-dialog.tsx` (invoice selector & payment method selector) with `<Select>`.
3. Implement `normalizeDisplayAddress` in `src/lib/format.ts` and apply it where seller/buyer/customer addresses render in `src/components/invoices/invoice-preview.tsx` and `src/app/(app)/customers/[id]/page.tsx`.
4. Add `export const metadata: Metadata` with clear `<Section> | HisaabPro` titles to `src/app/page.tsx` (`HisaabPro — WhatsApp-First GST Invoicing & Payment Ledger`), `src/app/(app)/invoices/page.tsx` (`Invoices | HisaabPro`), `src/app/(app)/invoices/new/page.tsx` (`Create Invoice | HisaabPro`), `src/app/(app)/invoices/[id]/page.tsx` (`Invoice Details | HisaabPro`), and `src/app/(app)/invoices/[id]/edit/page.tsx` (`Edit Invoice | HisaabPro`).

- [ ] **Step 4: Run targeted tests to verify pass**

Run: `npx vitest run tests/components/ui-primitives.test.tsx tests/lib/format.test.ts tests/components/invoices-customers.test.tsx`
Expected: PASS across all 3 test files.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/components/ui/select.tsx src/components/customers/customer-form-dialog.tsx src/components/payments/record-payment-dialog.tsx src/lib/format.ts src/components/invoices/invoice-preview.tsx 'src/app/(app)/customers/[id]/page.tsx' src/app/page.tsx 'src/app/(app)/invoices/page.tsx' 'src/app/(app)/invoices/new/page.tsx' 'src/app/(app)/invoices/[id]/page.tsx' 'src/app/(app)/invoices/[id]/edit/page.tsx' tests/components/ui-primitives.test.tsx tests/lib/format.test.ts
git commit -m "fix(ui): normalize select dropdowns, address spacing, and route metadata"
```

---

### Task 2: Unify Public Header/Footer, Fix Landing/Pricing Mobile Layout, and Polish Unavailable Share View

**Files:**
- Create: `src/components/marketing/public-site-chrome.tsx` (`PublicSiteHeader`, `PublicSiteFooter`)
- Modify: `src/app/page.tsx`
- Modify: `src/components/marketing/landing-pricing.tsx:60-115`
- Modify: `src/app/pricing/page.tsx:35-100`
- Modify: `src/components/billing/pricing-cards.tsx:160-200,482-532`
- Modify: `src/components/invoices/public-invoice-view.tsx:34-63,290-311`
- Test: `tests/components/landing-page.test.tsx`, `tests/components/billing-ui.test.tsx`, `tests/components/phase-5a-invoice-views.test.tsx`

**Interfaces:**
- Produces: `PublicSiteHeader({ isAuthenticated, hasBusiness, redirectTo? })` and `PublicSiteFooter({ isAuthenticated })` in `src/components/marketing/public-site-chrome.tsx`.
- Consumes: `getWorkspaceStatus()` in both `src/app/page.tsx` and `src/app/pricing/page.tsx` so header/footer links are server-rendered cleanly with zero hydration jump.

- [ ] **Step 1: Add failing assertions for shared public chrome, copy cleanup, and share unavailable CTAs**

1. In `tests/components/landing-page.test.tsx`, assert `/` output does **not** contain `"bigint paise"` or `"Postgres Row-Level Security"`, does render consistent CTA/navigation, and does not show `"Dashboard"` / `"Workspace"` when rendered for a signed-out visitor.
2. In `tests/components/phase-5a-invoice-views.test.tsx`, assert `UnavailableInvoiceState` (when `/i/invalid-token` resolves null) includes links back to `/` (`"Go to HisaabPro"`) and `/login` (`"Sign in"`).

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run tests/components/landing-page.test.tsx tests/components/phase-5a-invoice-views.test.tsx`
Expected: FAIL on existing technical hero copy and missing navigation links on unavailable public invoice screen.

- [ ] **Step 3: Build shared `PublicSiteHeader`/`PublicSiteFooter` and polish `/`, `/pricing`, and `/i/[token]`**

1. Create `src/components/marketing/public-site-chrome.tsx`:
   - `PublicSiteHeader`: single responsive header (`h-16`) used identically by `/` and `/pricing`. Uses `min-h-10 sm:min-h-9` mobile-friendly touch targets, compact `"Get started"` label on `< 400px` (`<span className="sm:hidden">Start free</span><span className="hidden sm:inline">Get started free</span>`) so `375px–390px` viewports never overflow horizontally, an accessible mobile nav menu/quick link to `#workflow` & `/pricing`, and server-determined right actions (`Open Workspace` if `isAuthenticated && hasBusiness`, `Finish setup` if `isAuthenticated && !hasBusiness`, else `Sign in` + `Get started`).
   - `PublicSiteFooter`: consistent footer across `/` and `/pricing` without broken guest `"Workspace"` links when unauthenticated.
2. Update `src/app/page.tsx`:
   - Keep `HomePage` synchronous (`renderToStaticMarkup(<HomePage />)`-compatible) and render `PublicSiteHeader` / `PublicSiteFooter` via a `<Suspense fallback={<PublicSiteHeader isAuthenticated={false} hasBusiness={false} />}>` boundary backed by `getWorkspaceStatus()`, so guest visitors see zero `/dashboard` flicker and signed-in users see `Open Workspace`. Update `tests/components/landing-page.test.tsx` where it previously asserted `href="/dashboard"` for guest SSR markup.
   - Replace `"Exact bigint paise math with Indian numbering (₹1,23,456.00)"` -> `"Accurate INR totals with Indian numbering (₹1,23,456.00)"`, `"integer-paise CGST..."` -> `"exact GST calculations (CGST, SGST, IGST)..."`, and `"Postgres Row-Level Security"` -> `"Encrypted, isolated workspace data for your business"`.
   - Balance the bottom CTA card (`lg:grid-cols-[1fr_auto]` or balanced feature badge / right-aligned action cluster so the right half on desktop never looks empty).
3. Update `src/components/marketing/landing-pricing.tsx` & `src/components/billing/pricing-cards.tsx`:
   - Use `md:grid-cols-2` on card grids (`max-w-4xl`) so cards sit side-by-side cleanly on tablet and desktop.
   - Make billing interval toggle equal-width (`grid grid-cols-2` or concise mobile copy `<span className="sm:hidden">Monthly</span><span className="hidden sm:inline">Monthly (₹499/mo)</span>`) so mobile toggle pills stay single-line and symmetric.
   - In `PricingCards` Comparison Table (`min-w` + mobile card stack or sticky first column + subtle `"Swipe to compare ->"` hint on `< md`), eliminate mid-word clipping on `FREE` at `390px`.
4. Update `UnavailableInvoiceState` in `src/components/invoices/public-invoice-view.tsx`:
   - Link the top `HisaabPro` brand mark to `/`, balance text with `text-balance`, add `"Go to HisaabPro"` (`/`) and `"Sign in to workspace"` (`/login`) buttons, and emit `status` via `notFound()` or a clean `404` not-found boundary (`src/app/i/[token]/not-found.tsx` triggered when `getPublicInvoiceByToken` returns `null`, Wait — check `tests/components/phase-5a-invoice-views.test.tsx` lines 60-90 first during execution so `PublicInvoiceView` tests continue passing!).

- [ ] **Step 4: Run targeted tests to verify pass**

Run: `npx vitest run tests/components/landing-page.test.tsx tests/components/billing-ui.test.tsx tests/components/phase-5a-invoice-views.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/components/marketing/public-site-chrome.tsx src/app/page.tsx src/components/marketing/landing-pricing.tsx src/app/pricing/page.tsx src/components/billing/pricing-cards.tsx src/components/invoices/public-invoice-view.tsx tests/components/landing-page.test.tsx tests/components/phase-5a-invoice-views.test.tsx
git commit -m "feat(ui): unify public site header/footer and polish landing, pricing, and public invoice UX"
```

---

### Task 3: Auth Hierarchy, AppShell Header/Mobile Nav Cleanup, and Dashboard Meter/Chart Polish

**Files:**
- Modify: `src/app/(auth)/layout.tsx:56-88`
- Modify: `src/components/auth/login-form.tsx:76-82,104-154`
- Modify: `src/components/auth/register-form.tsx:169-185`
- Modify: `src/components/auth/forgot-password-form.tsx`
- Modify: `src/components/layout/app-shell.tsx:200-542`
- Modify: `src/components/dashboard/dashboard-overview.tsx:123-174,430-490`
- Modify: `src/components/dashboard/revenue-chart.tsx:160-186`
- Test: `tests/components/auth-onboarding.test.tsx`, `tests/components/app-shell.test.tsx`, `tests/components/dashboard-page.test.tsx`

**Interfaces:**
- Uses semantic `<h1>` or `role="heading"` inside mobile-visible auth card headers (preserving visual font scale) while keeping `<aside>` heading (`<h2>` on desktop or visible across breakpoints appropriately so every auth route has exactly one accessible `<h1>`).

- [ ] **Step 1: Update failing tests for auth semantic headings, AppShell context-aware CTA, and chart legend order**

1. In `tests/components/auth-onboarding.test.tsx`, assert `<h1` appears in the rendered `<LoginForm />` / `<RegisterForm />` card markup independently of the hidden desktop `<aside>`, and mobile trust summary appears inside `AuthLayout`.
2. In `tests/components/app-shell.test.tsx`, assert when `pathname === "/invoices/new"`, the redundant top-bar `Create Invoice` link is omitted (or hidden).
3. In `tests/components/dashboard-page.test.tsx`, assert `Revenue (Invoiced)` precedes `Collection (Paid)` in chart legend rendering and Free Plan usage labels render cleanly without awkward breaks.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run tests/components/auth-onboarding.test.tsx tests/components/app-shell.test.tsx tests/components/dashboard-page.test.tsx`
Expected: FAIL on missing card `<h1` and `/invoices/new` duplicate CTA check.

- [ ] **Step 3: Apply auth, AppShell, and dashboard UI polish**

1. **Auth (`(auth)/layout.tsx` & auth forms):**
   - Give the desktop sidebar extra vertical balance (`p-8 xl:p-10`, tighter `mt-8`/`mt-10`) so the bottom caption stays well above the viewport edge at `900px` height.
   - Render a concise mobile-only Free plan trust line beneath `<div className="w-full max-w-md">` (`lg:hidden mt-4 text-center text-xs text-muted-foreground`).
   - Change card titles in `LoginForm`, `RegisterForm`, and `ForgotPasswordForm` to `<CardTitle render={<h1 />} ...>` or `<h1 className="text-xl font-semibold text-foreground">` (demoting `<aside>` headline to `<h2 className="...">`) so there is a single semantic `<h1>` on both desktop and mobile. Enlarge auth primary button (`h-11`) and mobile tap padding on secondary links.
2. **AppShell (`src/components/layout/app-shell.tsx`):**
   - Increase mobile hamburger trigger from `icon-sm` (`28x28`) to `size-10` (`40x40` with generous tap padding).
   - Remove redundant desktop sidebar vs. top-bar duplication: keep Business switcher/identity + Sign out + Plan badge cleanly anchored in the **sidebar**, and let the top header stay light & focused (page-context breadcrumb/workspace title + single primary `+ Create Invoice` CTA, hidden when already on `/invoices/new` or `/invoices` mobile where a full-width page CTA sits right below!).
   - Vertically center all 5 mobile bottom-nav slots using uniform grid cells and `size-7` rounded-full `+` icon + `mt-0.5` label alignment so `Invoice` aligns dead-level with `Dashboard`, `Invoices`, `Customers`, and `Payments`.
3. **Dashboard (`dashboard-overview.tsx`, `revenue-chart.tsx`):**
   - Give `FreePlanUsageBanner` meters `min-w-[200px]` stacked/spaced cleanly (`sm:grid-cols-2 lg:flex-1`) with `whitespace-nowrap` counts (`1 / 10 used`) so labels never wrap across 3 lines.
   - Remove `truncate` clipping on Quick Actions card descriptions (`line-clamp-2` + slightly shorter crisp copy) and unify the `Create Invoice` icon (`Plus`).
   - Fix `RevenueChart` legend order in `src/components/dashboard/revenue-chart.tsx` using a custom `Legend` content renderer or `itemSorter={null}` so `Revenue (Invoiced)` appears first (matching the left indigo bar) followed by `Collection (Paid)` (matching the right green bar).

- [ ] **Step 4: Run targeted tests to verify pass**

Run: `npx vitest run tests/components/auth-onboarding.test.tsx tests/components/app-shell.test.tsx tests/components/dashboard-page.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit Task 3**

```bash
git add 'src/app/(auth)/layout.tsx' src/components/auth/login-form.tsx src/components/auth/register-form.tsx src/components/auth/forgot-password-form.tsx src/components/layout/app-shell.tsx src/components/dashboard/dashboard-overview.tsx src/components/dashboard/revenue-chart.tsx tests/components/auth-onboarding.test.tsx tests/components/app-shell.test.tsx tests/components/dashboard-page.test.tsx
git commit -m "feat(ui): polish auth hierarchy, AppShell mobile alignment, and dashboard meters"
```

---

### Task 4: Polish Invoice Builder Sticky Clearance, Detail Action Menu, and Ledger Filters (`/invoices*`, `/customers*`, `/payments`, `/reports`)

**Files:**
- Modify: `src/components/invoices/invoice-builder.tsx:1175-1205`
- Modify: `src/components/invoices/invoice-preview.tsx:150-165` (`whitespace-nowrap` on date tokens)
- Modify: `src/components/invoices/invoice-detail-actions.tsx:225-390`
- Modify: `src/app/(app)/invoices/page.tsx:115-190`
- Modify: `src/components/customers/customers-list-client.tsx` & `src/app/(app)/customers/[id]/page.tsx`
- Modify: `src/components/payments/payments-ledger-client.tsx:225-320`
- Modify: `src/components/reports/reports-client.tsx:325-360,450-470`
- Test: `tests/components/invoice-builder.test.tsx`, `tests/components/invoices-customers.test.tsx`, `tests/components/phase-5a-invoice-views.test.tsx`, `tests/components/phase-5b-views.test.tsx`

- [ ] **Step 1: Add failing assertions for detail action consolidation, clean reports copy, and sticky offset**

1. In `tests/components/phase-5a-invoice-views.test.tsx`, assert `InvoiceDetailActions` renders primary actions (`Download PDF`, `Share WhatsApp` / `Share`, `Copy Link`) alongside a `"More actions"` trigger for secondary actions (`Print`, `Duplicate`, `Regenerate Link`, `Cancel Invoice`, `Delete Draft`) on finalized invoices, keeping tests matching dialog/cancel/regenerate flows working when triggered.
2. In `tests/components/phase-5b-views.test.tsx`, assert `ReportsClient` does **not** render `"integer-paise"`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run tests/components/phase-5a-invoice-views.test.tsx tests/components/phase-5b-views.test.tsx`
Expected: FAIL on missing `"More actions"` menu trigger and presence of `"integer-paise"`.

- [ ] **Step 3: Implement workspace workflow & mobile layout polish**

1. **`InvoiceBuilder` (`src/components/invoices/invoice-builder.tsx`) & `InvoicePreview`:**
   - Update sticky right column class from `xl:sticky xl:top-6` -> `xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto` so scrolling never slides the preview under `AppShell`'s `h-16` header, and keep `Save Draft` + `Finalize & Issue` cleanly accessible via a sticky bottom action bar or top summary strip on scroll.
   - Wrap individual date values in `InvoicePreview` header subline in `<span className="whitespace-nowrap">` so `2026` never orphans onto a new line.
2. **`InvoiceDetailActions` (`src/components/invoices/invoice-detail-actions.tsx`):**
   - Hide irrelevant disabled actions when `isPaid` or `isCancelled` (show `Paid in Full` badge/note cleanly in summary instead of disabled `Record Payment` + disabled `Send Reminder` buttons), keep 3–4 primary buttons (`Record Payment` when unpaid, `Download PDF`, `WhatsApp` share slot, `Copy Link`), and move secondary/destructive actions (`Print`, `Public View`, `Duplicate`, `Regenerate Link`, `Cancel Invoice`, `Delete Draft`) inside an accessible `DropdownMenu` (`More actions`) using `@/components/ui/dropdown-menu`. Raise button height on `< sm` (`h-10 sm:h-9`).
3. **`/invoices`, `/customers`, `/payments`, `/reports`:**
   - `/invoices/page.tsx`: Keep mobile search input + `Search` button on one clean row (`flex items-center gap-2` with `flex-1` input + compact submit button) and make status filter pills horizontally scrollable on mobile (`flex-nowrap overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`).
   - `/customers` (`customers-list-client.tsx`) & `/customers/[id]/page.tsx`: Shorten search placeholder to `"Search name, phone, or GSTIN..."`, use `h-10 sm:h-9` mobile tap targets, and give `Archive` subtle spacing/visual separation from `Edit`.
   - `/payments/payments-ledger-client.tsx`: Shorten search placeholder to `"Search invoice #, customer, ref..."` with responsive padding; when no unpaid invoices exist, disable `+ Record Payment` with neutral `variant="outline"`/`opacity-50` styling and add an accessible `title` + inline hint (*"All finalized invoices are paid"*).
   - `/reports/reports-client.tsx`: Replace `"Exact integer-paise totals aggregated by calendar month."` -> `"Monthly invoiced and collected totals."`; add `flex-nowrap overflow-x-auto` / compact padding (`px-3 py-1.5 text-xs sm:text-sm`) to report category tabs (`Revenue`, `Invoices`, `Customers`) so all 3 stay on one row at `390px`.

- [ ] **Step 4: Run targeted tests to verify pass**

Run: `npx vitest run tests/components/invoice-builder.test.tsx tests/components/invoices-customers.test.tsx tests/components/phase-5a-invoice-views.test.tsx tests/components/phase-5b-views.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit Task 4**

```bash
git add src/components/invoices/invoice-builder.tsx src/components/invoices/invoice-preview.tsx src/components/invoices/invoice-detail-actions.tsx 'src/app/(app)/invoices/page.tsx' src/components/customers/customers-list-client.tsx 'src/app/(app)/customers/[id]/page.tsx' src/components/payments/payments-ledger-client.tsx src/components/reports/reports-client.tsx tests/components/phase-5a-invoice-views.test.tsx tests/components/phase-5b-views.test.tsx
git commit -m "feat(ui): consolidate invoice detail actions and polish mobile workspace flows"
```

---

### Task 5: Fix Settings Tab Scrolling, Billing Mobile Overflow, Card Header Spacing & Copy Cleanup

**Files:**
- Modify: `src/components/settings/settings-tabs.tsx:565-580,765-855,1605-1635,1720-1790`
- Modify: `src/components/billing/billing-settings-tab.tsx:220-238,340-405`
- Test: `tests/actions/settings.test.ts`, `tests/components/billing-ui.test.tsx`, `tests/components/phase-5b-views.test.tsx`

- [ ] **Step 1: Add failing assertions for copy cleanup and mobile-safe billing buttons**

1. In `tests/components/phase-5b-views.test.tsx`, assert `SettingsTabs` does **not** render `"locked for MVP"` or `"Supabase authentication"`.
2. In `tests/components/billing-ui.test.tsx`, assert `BillingSettingsTab` Free-plan annual upgrade button supports wrapping (`whitespace-normal`) and avoids foregrounding `"Manage Billing in Stripe"` when `!hasStripeCustomer`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npx vitest run tests/components/phase-5b-views.test.tsx tests/components/billing-ui.test.tsx tests/actions/settings.test.ts`
Expected: FAIL on existing `"locked for MVP"` / `"Supabase authentication"` strings.

- [ ] **Step 3: Polish `SettingsTabs` and `BillingSettingsTab`**

1. **`SettingsTabs` (`src/components/settings/settings-tabs.tsx`):**
   - Hide the thick native scrollbar on the mobile `tablist` (`[scrollbar-width:none] [&::-webkit-scrollbar]:hidden`) and attach a `useEffect` + ref on the active tab button calling `activeTabRef.current?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })` whenever `activeTab` changes (fixes deep links like `?tab=billing` / `?tab=account` hiding off-screen on `390px`).
   - Add consistent bottom padding (`pb-4 sm:pb-5`) on Settings `CardHeader` elements (`border-b`) so header descriptions never touch the divider line.
   - In `AuthorisedSignatureCard`: stack preview container and helper/action controls cleanly on mobile (`flex-col sm:flex-row sm:items-center`) and remove `cursor-pointer` from Free-locked disabled buttons.
   - Copy cleanup: replace `"Workspace currency (locked for MVP)"` -> `"Workspace currency"` and `"Your Supabase authentication email and session controls."` -> `"Your sign-in email and password security controls."`.
2. **`BillingSettingsTab` (`src/components/billing/billing-settings-tab.tsx`):**
   - Give upgrade buttons `h-auto min-h-10 w-full sm:w-auto whitespace-normal text-center leading-snug py-2.5` so `"Upgrade Pro Yearly (₹4,990/yr · Save 2 months)"` never overflows `390px` cards.
   - Tailor card description on Free without a Stripe customer (`"Choose a Pro billing plan when you're ready for unlimited invoicing and watermark-free PDFs."`) instead of referencing Stripe portal controls before a subscription exists.

- [ ] **Step 4: Run targeted tests to verify pass**

Run: `npx vitest run tests/components/phase-5b-views.test.tsx tests/components/billing-ui.test.tsx tests/actions/settings.test.ts`
Expected: PASS.

- [ ] **Step 5: Final full build, full test verification, and live browser QA**

1. Run full checks:
   ```powershell
   npm run typecheck; if ($?) { npm run lint }; if ($?) { npm test }; if ($?) { npx next build --webpack }
   ```
   Expected: `tsc --noEmit` 0 errors, `eslint` 0 errors, 36 Vitest files passing, production Next.js build succeeding.
2. Open `http://localhost:3000` in the browser across desktop (`1440x900`) and mobile (`390x844`) to verify zero horizontal overflow on `/` & `/settings?tab=billing`, single `<Select>` arrows, sticky builder clearance on `/invoices/new`, consolidated `More actions` menu on `/invoices/[id]`, single-row mobile tabs on `/invoices` & `/reports`, and scrolled settings tabs on `?tab=billing`.

- [ ] **Step 6: Commit Task 5**

```bash
git add src/components/settings/settings-tabs.tsx src/components/billing/billing-settings-tab.tsx tests/components/billing-ui.test.tsx tests/components/phase-5b-views.test.tsx
git commit -m "feat(ui): fix settings mobile overflow, tab auto-scroll, and customer copy"
```
