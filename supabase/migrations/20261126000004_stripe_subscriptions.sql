-- Stripe Subscriptions, Webhook Idempotency Log & Public Invoice Branding Entitlement

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  stripe_customer_id text UNIQUE,
  stripe_subscription_id text UNIQUE,
  stripe_price_id text,
  plan_tier text NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro')),
  billing_interval text CHECK (billing_interval IN ('month', 'year')),
  status text NOT NULL DEFAULT 'active' CHECK (
    status IN (
      'active',
      'trialing',
      'past_due',
      'canceled',
      'incomplete',
      'unpaid',
      'incomplete_expired'
    )
  ),
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX subscriptions_plan_status_idx
  ON public.subscriptions (plan_tier, status);

CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Idempotency log for verified Stripe webhook events (service_role only)
CREATE TABLE public.stripe_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. ROW LEVEL SECURITY & EXPLICIT TABLE PRIVILEGES
-- ============================================================================

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;

-- Workspace owners can read their own subscription row; mutations happen via service_role only
CREATE POLICY subscriptions_select_own ON public.subscriptions
  FOR SELECT TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

REVOKE ALL ON TABLE
  public.subscriptions,
  public.stripe_webhook_events
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.subscriptions TO authenticated;
GRANT ALL ON TABLE public.subscriptions, public.stripe_webhook_events TO service_role;

-- ============================================================================
-- 3. PUBLIC INVOICE RPC (includes plan-based show_branding flag)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_public_invoice(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invoice record;
  v_items jsonb;
  v_show_branding boolean;
BEGIN
  IF p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN NULL;
  END IF;

  SELECT
    i.id,
    i.invoice_number,
    i.invoice_date,
    i.due_date,
    i.tax_type,
    i.subtotal_paise,
    i.discount_paise,
    i.additional_charges_paise,
    i.tax_paise,
    i.cgst_paise,
    i.sgst_paise,
    i.igst_paise,
    i.total_paise,
    i.amount_paid_paise,
    i.outstanding_paise,
    i.notes,
    i.terms,
    CASE
      WHEN i.status IN ('draft', 'cancelled', 'paid') THEN i.status
      WHEN i.status IN ('sent', 'partially_paid')
        AND i.outstanding_paise > 0
        AND i.due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date
      THEN 'overdue'
      ELSE i.status
    END AS effective_status,
    i.business_snapshot,
    i.customer_snapshot,
    NOT (
      COALESCE(s.plan_tier, 'free') = 'pro'
      AND COALESCE(s.status, 'active') IN ('active', 'trialing', 'past_due')
    ) AS show_branding
  INTO v_invoice
  FROM public.invoices i
  LEFT JOIN public.subscriptions s ON s.business_id = i.business_id
  WHERE i.share_token = btrim(p_token)
    AND i.status <> 'draft'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_show_branding := v_invoice.show_branding;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ii.id,
        'sort_order', ii.sort_order,
        'name', ii.name,
        'description', ii.description,
        'quantity', ii.quantity,
        'unit_price_paise', ii.unit_price_paise,
        'discount_paise', ii.discount_paise,
        'taxable_paise', ii.taxable_paise,
        'tax_rate_bps', ii.tax_rate_bps,
        'tax_paise', ii.tax_paise,
        'line_total_paise', ii.line_total_paise
      )
      ORDER BY ii.sort_order ASC, ii.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.invoice_items ii
  WHERE ii.invoice_id = v_invoice.id;

  RETURN jsonb_build_object(
    'id', v_invoice.id,
    'invoice_number', v_invoice.invoice_number,
    'invoice_date', v_invoice.invoice_date,
    'due_date', v_invoice.due_date,
    'tax_type', v_invoice.tax_type,
    'subtotal_paise', v_invoice.subtotal_paise,
    'discount_paise', v_invoice.discount_paise,
    'additional_charges_paise', v_invoice.additional_charges_paise,
    'tax_paise', v_invoice.tax_paise,
    'cgst_paise', v_invoice.cgst_paise,
    'sgst_paise', v_invoice.sgst_paise,
    'igst_paise', v_invoice.igst_paise,
    'total_paise', v_invoice.total_paise,
    'amount_paid_paise', v_invoice.amount_paid_paise,
    'outstanding_paise', v_invoice.outstanding_paise,
    'notes', v_invoice.notes,
    'terms', v_invoice.terms,
    'effective_status', v_invoice.effective_status,
    'business_snapshot', v_invoice.business_snapshot,
    'customer_snapshot', v_invoice.customer_snapshot,
    'items', v_items,
    'show_branding', v_show_branding
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_invoice(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_invoice(text) TO anon, authenticated;
