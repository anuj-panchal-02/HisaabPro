# Phase 1: Design System & Core UI Primitives Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unify HisaabPro's light-mode design tokens, typography, toast notifications, accessible UI primitives, and `AppShell` workspace plan slot without modifying database schemas or billing business logic.

**Architecture:** Align Tailwind v4 CSS variables in `src/app/globals.css` with HisaabPro's indigo/slate fintech palette, load bundled local Geist Sans + Mono fonts in `src/app/layout.tsx` alongside a global `sonner` `<Toaster />`, build missing `@base-ui/react` primitives under `src/components/ui/`, and refactor `AppShell` to consume design tokens and an optional `planTier` indicator.

**Tech Stack:** Next.js 16.4.6 App Router, React 19.3, Tailwind CSS v4, `@base-ui/react` (`^1.9.0`), `class-variance-authority`, `lucide-react`, `sonner`, Vitest.

**Spec:** [docs/superpowers/specs/2026-11-26-saas-stripe-ui-roadmap-design.md](file:///c:/Users/anujp/OneDrive/Desktop/Projects/HisaabPro/docs/superpowers/specs/2026-11-26-saas-stripe-ui-roadmap-design.md)

## Global Constraints

- Light-mode only: do NOT implement a dark-mode toggle or dark-mode styling beyond preserving valid CSS defaults in `.dark`.
- Offline-deterministic build: all web fonts MUST use `next/font/local` (never `next/font/google`).
- Preserve all existing routes, INR formatting (`formatINR`), and `@/components/ui/*` exports (`button.tsx`, `card.tsx`, `input.tsx`, `label.tsx`, `empty-state.tsx`, `status-badge.tsx`) without breaking existing imports.
- Do NOT introduce `SUPABASE_SERVICE_ROLE_KEY` or server-only modules into client components.

## Review Focus

- `next/font/local` fails `npm run build` if the bundled `.ttf` font path does not exist or has wrong relative casing — verify `GeistMono-Regular.ttf` exists on disk before referencing it in `src/app/layout.tsx`.
- `@base-ui/react` Dialog/Menu/Tabs/Tooltip API differences (e.g. `render` prop vs `asChild`) — compile-check every new primitive with `npm run typecheck` and avoid Radix-only `asChild` patterns.
- `AppShell` optional `planTier` prop must default cleanly (`"free"`) so all existing callers (including `src/app/(app)/layout.tsx` before Phase 2 wires live DB subscriptions) continue rendering with zero breaking changes.
- Replacing hardcoded `bg-indigo-600` in `AppShell` and `Button` must preserve contrast (`>= 4.5:1` white text on primary indigo `--primary`).
- Client components importing `sonner` `<Toaster />` inside `RootLayout` must not break Server Component rendering or SSR hydration.

---

### Task 1: Dependencies, Local Geist Mono Font & Brand CSS Tokens

**Files:**
- Modify: `package.json` (install `sonner`)
- Create: `src/lib/pdf/fonts/GeistMono-Regular.ttf` (downloaded or copied locally for `next/font/local`)
- Modify: `src/app/globals.css:7-84`
- Modify: `src/app/layout.tsx:1-26`

**Interfaces:**
- Produces: CSS tokens `--primary`, `--primary-foreground`, `--ring`, `--sidebar-primary`, `--chart-1..5`, `--font-geist-sans`, `--font-geist-mono`; `<Toaster />` mounted in `RootLayout`.

- [ ] **Step 1: Install `sonner` and verify local Geist Mono font asset**

Install `sonner` (`npm install sonner`) and copy/place `GeistMono-Regular.ttf` into `src/lib/pdf/fonts/GeistMono-Regular.ttf` (can be sourced from the installed `geist` font package or verified local TTF asset — verify file exists and is non-empty).

- [ ] **Step 2: Align brand and chart tokens in `src/app/globals.css`**

Update `:root` and `@theme inline` in `src/app/globals.css`:
- `--font-mono: var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;`
- `--primary: oklch(0.511 0.262 276.966);` (Indigo-600 equivalent `#4f46e5`)
- `--primary-foreground: oklch(0.985 0 0);`
- `--ring: oklch(0.511 0.262 276.966);`
- `--sidebar-primary: oklch(0.511 0.262 276.966);`
- `--sidebar-primary-foreground: oklch(0.985 0 0);`
- `--sidebar-accent: oklch(0.957 0.021 275.0);` (soft indigo tint)
- `--sidebar-accent-foreground: oklch(0.424 0.199 276.0);`
- `--chart-1..5`: Indigo, Emerald, Amber, Blue, Rose semantic chart tokens.

- [ ] **Step 3: Wire `geistMono` and `<Toaster />` in `src/app/layout.tsx`**

Load `GeistMono-Regular.ttf` via `next/font/local` with `variable: "--font-geist-mono"`, attach `${geistSans.variable} ${geistMono.variable}` to `<html>`, and render `<Toaster position="top-right" richColors closeButton />` after `{children}` inside `<body>`.

- [ ] **Step 4: Verify typecheck and build**

Run: `npm run typecheck && npm run build`
Expected: 0 TypeScript errors and production build succeeds offline with local fonts.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/lib/pdf/fonts/GeistMono-Regular.ttf src/app/globals.css src/app/layout.tsx
git commit -m "feat(ui): align design tokens, local Geist Mono font, and Sonner toaster"
```

---

### Task 2: Core `@base-ui/react` Primitives (`Badge`, `Skeleton`, `Select`, `Tabs`, `Tooltip`)

**Files:**
- Create: `src/components/ui/badge.tsx`
- Create: `src/components/ui/skeleton.tsx`
- Create: `src/components/ui/select.tsx`
- Create: `src/components/ui/tabs.tsx`
- Create: `src/components/ui/tooltip.tsx`
- Test: `tests/components/ui-primitives.test.tsx`

**Interfaces:**
- Produces:
  - `Badge({ variant, className, ...props })` with `badgeVariants` (`default | secondary | outline | success | warning | destructive`)
  - `Skeleton({ className, ...props })`
  - `Select({ className, ...props })` (styled `<select>` matching `Input` focus/error ring & chevron)
  - `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` wrapping `@base-ui/react/tabs`
  - `TooltipProvider`, `Tooltip`, `TooltipTrigger`, `TooltipContent` wrapping `@base-ui/react/tooltip`

- [ ] **Step 1: Write unit tests for new primitive exports and variant classes**

Create `tests/components/ui-primitives.test.tsx` verifying:
- `badgeVariants({ variant: "default" })` and `badgeVariants({ variant: "success" })` return expected semantic token classes.
- `Select`, `Skeleton`, `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`, `Tooltip`, `TooltipTrigger`, `TooltipContent` are defined and renderable via `react-dom/server` `renderToStaticMarkup` without throwing.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/ui-primitives.test.tsx`
Expected: FAIL with module-not-found errors for the new primitive files.

- [ ] **Step 3: Implement `badge.tsx`, `skeleton.tsx`, `select.tsx`, `tabs.tsx`, `tooltip.tsx`**

Follow `src/components/ui/button.tsx` and `src/components/ui/input.tsx` patterns (`data-slot`, `cn` utility, `focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50`, `aria-invalid` error ring).

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/components/ui-primitives.test.tsx && npm run typecheck`
Expected: All assertions pass, 0 type errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/badge.tsx src/components/ui/skeleton.tsx src/components/ui/select.tsx src/components/ui/tabs.tsx src/components/ui/tooltip.tsx tests/components/ui-primitives.test.tsx
git commit -m "feat(ui): add Badge, Skeleton, Select, Tabs, and Tooltip primitives"
```

---

### Task 3: Overlay & Table Primitives (`Dialog`, `DropdownMenu`, `DataTable`)

**Files:**
- Create: `src/components/ui/dialog.tsx`
- Create: `src/components/ui/dropdown-menu.tsx`
- Create: `src/components/ui/data-table.tsx`
- Modify: `tests/components/ui-primitives.test.tsx`

**Interfaces:**
- Produces:
  - `Dialog`, `DialogTrigger`, `DialogPortal`, `DialogBackdrop`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`, `DialogClose` (wrapping `@base-ui/react/dialog`)
  - `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuSeparator`, `DropdownMenuLabel` (wrapping `@base-ui/react/menu`)
  - `DataTable`, `DataTableHeader`, `DataTableBody`, `DataTableRow`, `DataTableHead`, `DataTableCell`, `DataTableEmpty`

- [ ] **Step 1: Extend `tests/components/ui-primitives.test.tsx` with Dialog, DropdownMenu, and DataTable tests**

Assert `DataTable` renders responsive overflow container, column headers, rows, and empty-state slot via `renderToStaticMarkup`, and verify all Dialog & DropdownMenu symbols export cleanly.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run tests/components/ui-primitives.test.tsx`
Expected: FAIL with missing module errors.

- [ ] **Step 3: Implement `dialog.tsx`, `dropdown-menu.tsx`, and `data-table.tsx`**

Use `@base-ui/react/dialog` and `@base-ui/react/menu` with backdrop blur (`bg-slate-950/40 backdrop-blur-[1px]`), `rounded-xl border border-border bg-card shadow-lg`, keyboard Escape handling, and focus management built in. Keep `DataTable` simple and composable (not opinionated over server vs client sorting).

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/components/ui-primitives.test.tsx && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/dialog.tsx src/components/ui/dropdown-menu.tsx src/components/ui/data-table.tsx tests/components/ui-primitives.test.tsx
git commit -m "feat(ui): add Dialog, DropdownMenu, and DataTable primitives"
```

---

### Task 4: Refactor `AppShell` to Design Tokens & Add `planTier` Slot

**Files:**
- Modify: `src/components/layout/app-shell.tsx:134-479`
- Test: `tests/components/app-shell.test.tsx`

**Interfaces:**
- Consumes: `Badge` from `@/components/ui/badge`
- Updates: `AppShellProps` to accept optional `planTier?: "free" | "pro"` (defaults to `"free"`)

- [ ] **Step 1: Write unit tests for `AppShell` plan badge & navigation rendering**

Create `tests/components/app-shell.test.tsx` (mocking `next/navigation` `usePathname` and `@/actions/auth` `signOut`) asserting:
- Renders `Free Plan` badge with link to `/pricing` (or `/settings?tab=billing`) when `planTier="free"` or omitted.
- Renders `Pro` badge when `planTier="pro"`.
- Renders all primary navigation links (`Dashboard`, `Invoices`, `Customers`, `Payments`, `Reports`, `Settings`).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/app-shell.test.tsx`
Expected: FAIL because `planTier` prop and plan badge are not implemented yet.

- [ ] **Step 3: Update `src/components/layout/app-shell.tsx`**

- Add `planTier?: "free" | "pro"` (default `"free"`) to `AppShellProps`.
- Replace hardcoded `bg-indigo-600`, `bg-indigo-50`, `text-indigo-700` active states with semantic tokens (`bg-primary`, `text-primary-foreground`, `bg-sidebar-accent`, `text-sidebar-accent-foreground`).
- Render a clean workspace plan badge in the sidebar footer (and mobile drawer footer) linking to `/pricing` when `"free"` (`Free · Upgrade`) or `/settings?tab=billing` when `"pro"` (`Pro`).

- [ ] **Step 4: Run full Phase 1 verification**

Run: `npm test && npm run typecheck && npm run lint && npm run build`
Expected: All existing tests + new UI tests pass, 0 lint/type errors, production build green.

- [ ] **Step 5: Commit**

```bash
git add src/components/layout/app-shell.tsx tests/components/app-shell.test.tsx
git commit -m "feat(ui): migrate AppShell to semantic tokens and add planTier slot"
```
