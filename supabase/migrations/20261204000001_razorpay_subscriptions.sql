-- Razorpay Subscriptions Migration (rename Stripe columns/table & add short_url)

-- ============================================================================
-- 1. ALTER public.subscriptions
-- ============================================================================

ALTER TABLE public.subscriptions
  RENAME COLUMN stripe_customer_id TO razorpay_customer_id;

ALTER TABLE public.subscriptions
  RENAME COLUMN stripe_subscription_id TO razorpay_subscription_id;

ALTER TABLE public.subscriptions
  RENAME COLUMN stripe_price_id TO razorpay_plan_id;

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS short_url text;

-- ============================================================================
-- 2. RENAME WEBHOOK IDEMPOTENCY LOG TABLE
-- ============================================================================
-- PostgreSQL preserves primary key, RLS state, and REVOKE/GRANT privileges
-- (service_role only) across ALTER TABLE ... RENAME TO.

ALTER TABLE public.stripe_webhook_events
  RENAME TO billing_webhook_events;
