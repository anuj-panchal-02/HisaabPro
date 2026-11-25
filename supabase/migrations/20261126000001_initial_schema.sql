-- HisaabPro MVP Initial Schema, Views, Atomic RPCs, Storage & RLS Policies

-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

-- Businesses (one workspace per owner in MVP)
CREATE TABLE public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  business_name text NOT NULL,
  owner_name text NOT NULL,
  email text,
  phone text,
  address text,
  state text,
  pincode text,
  gstin text,
  logo_url text,
  currency text NOT NULL DEFAULT 'INR',
  invoice_prefix text NOT NULL DEFAULT 'INV-',
  next_invoice_seq integer NOT NULL DEFAULT 1 CHECK (next_invoice_seq >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_businesses_updated_at
  BEFORE UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Business Settings
CREATE TABLE public.business_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  tax_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  invoice_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  payment_information jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_business_settings_updated_at
  BEFORE UPDATE ON public.business_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Customers
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  business_name text,
  email text,
  phone text,
  billing_address text,
  state text,
  pincode text,
  gstin text,
  notes text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX customers_business_id_idx ON public.customers (business_id);
CREATE INDEX customers_business_archived_idx ON public.customers (business_id, archived_at);

CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Invoices (all monetary columns in integer paise)
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE RESTRICT,
  invoice_number text,
  reference_number text,
  invoice_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kolkata')::date,
  due_date date NOT NULL,
  tax_type text NOT NULL DEFAULT 'none' CHECK (tax_type IN ('none', 'cgst_sgst', 'igst')),
  subtotal_paise bigint NOT NULL DEFAULT 0 CHECK (subtotal_paise >= 0),
  discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  additional_charges_paise bigint NOT NULL DEFAULT 0 CHECK (additional_charges_paise >= 0),
  tax_paise bigint NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  cgst_paise bigint NOT NULL DEFAULT 0 CHECK (cgst_paise >= 0),
  sgst_paise bigint NOT NULL DEFAULT 0 CHECK (sgst_paise >= 0),
  igst_paise bigint NOT NULL DEFAULT 0 CHECK (igst_paise >= 0),
  total_paise bigint NOT NULL DEFAULT 0 CHECK (total_paise >= 0),
  amount_paid_paise bigint NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),
  outstanding_paise bigint NOT NULL DEFAULT 0 CHECK (outstanding_paise >= 0),
  notes text,
  terms text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'partially_paid', 'paid', 'cancelled')),
  share_token text UNIQUE,
  business_snapshot jsonb,
  customer_snapshot jsonb,
  finalized_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Partial unique index: drafts have NULL invoice_number; finalized invoices are unique per business
CREATE UNIQUE INDEX invoices_business_invoice_number_uidx
  ON public.invoices (business_id, invoice_number)
  WHERE invoice_number IS NOT NULL;

CREATE INDEX invoices_business_status_idx ON public.invoices (business_id, status);
CREATE INDEX invoices_business_due_date_idx ON public.invoices (business_id, due_date);
CREATE INDEX invoices_customer_id_idx ON public.invoices (customer_id);

CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Invoice Line Items
CREATE TABLE public.invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  name text NOT NULL,
  description text,
  quantity numeric(12,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_paise bigint NOT NULL DEFAULT 0 CHECK (unit_price_paise >= 0),
  discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  taxable_paise bigint NOT NULL DEFAULT 0 CHECK (taxable_paise >= 0),
  tax_rate_bps integer NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 10000),
  tax_paise bigint NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  line_total_paise bigint NOT NULL DEFAULT 0 CHECK (line_total_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX invoice_items_invoice_sort_idx ON public.invoice_items (invoice_id, sort_order);

CREATE TRIGGER trg_invoice_items_updated_at
  BEFORE UPDATE ON public.invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Payments (never hard-deleted; reversed via audit trail)
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('upi', 'bank_transfer', 'cash', 'cheque', 'card', 'other')),
  payment_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kolkata')::date,
  transaction_reference text,
  notes text,
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'reversed')),
  reversal_reason text,
  reversed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX payments_business_date_idx ON public.payments (business_id, payment_date DESC);
CREATE INDEX payments_invoice_status_idx ON public.payments (invoice_id, status);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- WhatsApp Reminder Logs
CREATE TABLE public.reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  reminder_type text NOT NULL CHECK (reminder_type IN ('invoice_share', 'gentle', 'due_today', 'overdue', 'final_notice')),
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp')),
  message_preview text NOT NULL,
  initiated_at timestamptz NOT NULL DEFAULT now(),
  initiated_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated'))
);

CREATE INDEX reminder_logs_invoice_idx ON public.reminder_logs (invoice_id, initiated_at DESC);
CREATE INDEX reminder_logs_business_idx ON public.reminder_logs (business_id, initiated_at DESC);

-- ============================================================================
-- 2. VIEWS
-- ============================================================================

-- Dynamic IST overdue evaluation while preserving RLS via security_invoker
CREATE OR REPLACE VIEW public.invoices_with_effective_status
WITH (security_invoker = true) AS
SELECT
  i.*,
  CASE
    WHEN i.status IN ('draft', 'cancelled', 'paid') THEN i.status
    WHEN i.status IN ('sent', 'partially_paid')
      AND i.outstanding_paise > 0
      AND i.due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date
    THEN 'overdue'
    ELSE i.status
  END AS effective_status
FROM public.invoices i;

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- ============================================================================

ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_logs ENABLE ROW LEVEL SECURITY;

-- businesses
CREATE POLICY businesses_select_own ON public.businesses
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

CREATE POLICY businesses_insert_own ON public.businesses
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY businesses_update_own ON public.businesses
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY businesses_delete_own ON public.businesses
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- business_settings
CREATE POLICY business_settings_select_own ON public.business_settings
  FOR SELECT TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY business_settings_insert_own ON public.business_settings
  FOR INSERT TO authenticated
  WITH CHECK (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY business_settings_update_own ON public.business_settings
  FOR UPDATE TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()))
  WITH CHECK (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY business_settings_delete_own ON public.business_settings
  FOR DELETE TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

-- customers
CREATE POLICY customers_select_own ON public.customers
  FOR SELECT TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY customers_insert_own ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY customers_update_own ON public.customers
  FOR UPDATE TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()))
  WITH CHECK (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY customers_delete_own ON public.customers
  FOR DELETE TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

-- invoices
CREATE POLICY invoices_select_own ON public.invoices
  FOR SELECT TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY invoices_insert_own ON public.invoices
  FOR INSERT TO authenticated
  WITH CHECK (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY invoices_update_own ON public.invoices
  FOR UPDATE TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()))
  WITH CHECK (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY invoices_delete_own ON public.invoices
  FOR DELETE TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

-- invoice_items
CREATE POLICY invoice_items_select_own ON public.invoice_items
  FOR SELECT TO authenticated
  USING (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
    )
  );

CREATE POLICY invoice_items_insert_own ON public.invoice_items
  FOR INSERT TO authenticated
  WITH CHECK (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
    )
  );

CREATE POLICY invoice_items_update_own ON public.invoice_items
  FOR UPDATE TO authenticated
  USING (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
    )
  );

CREATE POLICY invoice_items_delete_own ON public.invoice_items
  FOR DELETE TO authenticated
  USING (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
    )
  );

-- payments (no DELETE policy: payments are immutable except reversal via RPC)
CREATE POLICY payments_select_own ON public.payments
  FOR SELECT TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY payments_insert_own ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY payments_update_own ON public.payments
  FOR UPDATE TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()))
  WITH CHECK (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

-- reminder_logs
CREATE POLICY reminder_logs_select_own ON public.reminder_logs
  FOR SELECT TO authenticated
  USING (business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid()));

CREATE POLICY reminder_logs_insert_own ON public.reminder_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    initiated_by = auth.uid()
    AND business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid())
  );

-- ============================================================================
-- 4. ATOMIC RPC FUNCTIONS
-- ============================================================================

-- 4.1 finalize_invoice
CREATE OR REPLACE FUNCTION public.finalize_invoice(
  p_invoice_id uuid,
  p_invoice_number text DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_invoice public.invoices%ROWTYPE;
  v_business public.businesses%ROWTYPE;
  v_settings public.business_settings%ROWTYPE;
  v_customer public.customers%ROWTYPE;
  v_item_count integer;
  v_invoice_number text;
  v_share_token text;
  v_business_snapshot jsonb;
  v_customer_snapshot jsonb;
  v_updated public.invoices%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT i.*
  INTO v_invoice
  FROM public.invoices i
  JOIN public.businesses b ON b.id = i.business_id
  WHERE i.id = p_invoice_id
    AND b.owner_id = v_user_id
  FOR UPDATE OF i;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found or access denied';
  END IF;

  IF v_invoice.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft invoices can be finalized';
  END IF;

  IF v_invoice.customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer is required before finalizing';
  END IF;

  SELECT COUNT(*)
  INTO v_item_count
  FROM public.invoice_items
  WHERE invoice_id = p_invoice_id;

  IF v_item_count < 1 THEN
    RAISE EXCEPTION 'At least one line item is required before finalizing';
  END IF;

  SELECT *
  INTO v_business
  FROM public.businesses
  WHERE id = v_invoice.business_id
    AND owner_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found or access denied';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.business_settings
  WHERE business_id = v_business.id;

  SELECT *
  INTO v_customer
  FROM public.customers
  WHERE id = v_invoice.customer_id
    AND business_id = v_business.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found for this business';
  END IF;

  IF p_invoice_number IS NOT NULL AND btrim(p_invoice_number) <> '' THEN
    v_invoice_number := btrim(p_invoice_number);
  ELSE
    v_invoice_number := v_business.invoice_prefix || lpad(v_business.next_invoice_seq::text, 4, '0');
    UPDATE public.businesses
    SET next_invoice_seq = next_invoice_seq + 1
    WHERE id = v_business.id;
  END IF;

  v_share_token := COALESCE(v_invoice.share_token, encode(gen_random_bytes(24), 'hex'));

  v_business_snapshot := jsonb_build_object(
    'id', v_business.id,
    'business_name', v_business.business_name,
    'owner_name', v_business.owner_name,
    'email', v_business.email,
    'phone', v_business.phone,
    'address', v_business.address,
    'state', v_business.state,
    'pincode', v_business.pincode,
    'gstin', v_business.gstin,
    'logo_url', v_business.logo_url,
    'currency', v_business.currency,
    'payment_information', COALESCE(v_settings.payment_information, '{}'::jsonb)
  );

  v_customer_snapshot := jsonb_build_object(
    'id', v_customer.id,
    'name', v_customer.name,
    'business_name', v_customer.business_name,
    'email', v_customer.email,
    'phone', v_customer.phone,
    'billing_address', v_customer.billing_address,
    'state', v_customer.state,
    'pincode', v_customer.pincode,
    'gstin', v_customer.gstin
  );

  UPDATE public.invoices
  SET
    invoice_number = v_invoice_number,
    business_snapshot = v_business_snapshot,
    customer_snapshot = v_customer_snapshot,
    share_token = v_share_token,
    status = 'sent',
    amount_paid_paise = 0,
    outstanding_paise = total_paise,
    finalized_at = now()
  WHERE id = v_invoice.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 4.2 record_payment
CREATE OR REPLACE FUNCTION public.record_payment(
  p_invoice_id uuid,
  p_amount_paise bigint,
  p_payment_method text,
  p_payment_date date,
  p_transaction_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_invoice public.invoices%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_new_paid bigint;
  v_new_outstanding bigint;
  v_new_status text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT i.*
  INTO v_invoice
  FROM public.invoices i
  JOIN public.businesses b ON b.id = i.business_id
  WHERE i.id = p_invoice_id
    AND b.owner_id = v_user_id
  FOR UPDATE OF i;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found or access denied';
  END IF;

  IF v_invoice.status IN ('draft', 'cancelled', 'paid') THEN
    RAISE EXCEPTION 'Cannot record payment for invoice with status %', v_invoice.status;
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  IF p_amount_paise > v_invoice.outstanding_paise THEN
    RAISE EXCEPTION 'Payment amount exceeds outstanding balance';
  END IF;

  INSERT INTO public.payments (
    business_id,
    invoice_id,
    amount_paise,
    payment_method,
    payment_date,
    transaction_reference,
    notes,
    status
  ) VALUES (
    v_invoice.business_id,
    v_invoice.id,
    p_amount_paise,
    p_payment_method,
    p_payment_date,
    NULLIF(btrim(COALESCE(p_transaction_reference, '')), ''),
    NULLIF(btrim(COALESCE(p_notes, '')), ''),
    'valid'
  )
  RETURNING * INTO v_payment;

  v_new_paid := v_invoice.amount_paid_paise + p_amount_paise;
  v_new_outstanding := v_invoice.outstanding_paise - p_amount_paise;
  v_new_status := CASE WHEN v_new_outstanding = 0 THEN 'paid' ELSE 'partially_paid' END;

  UPDATE public.invoices
  SET
    amount_paid_paise = v_new_paid,
    outstanding_paise = v_new_outstanding,
    status = v_new_status
  WHERE id = v_invoice.id;

  RETURN v_payment;
END;
$$;

-- 4.3 reverse_payment
CREATE OR REPLACE FUNCTION public.reverse_payment(
  p_payment_id uuid,
  p_reason text
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_payment public.payments%ROWTYPE;
  v_updated_payment public.payments%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_paid_paise bigint;
  v_outstanding_paise bigint;
  v_new_status text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Reversal reason is required';
  END IF;

  SELECT p.*
  INTO v_payment
  FROM public.payments p
  JOIN public.businesses b ON b.id = p.business_id
  WHERE p.id = p_payment_id
    AND b.owner_id = v_user_id
  FOR UPDATE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found or access denied';
  END IF;

  IF v_payment.status <> 'valid' THEN
    RAISE EXCEPTION 'Only valid payments can be reversed';
  END IF;

  SELECT *
  INTO v_invoice
  FROM public.invoices
  WHERE id = v_payment.invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Associated invoice not found';
  END IF;

  UPDATE public.payments
  SET
    status = 'reversed',
    reversal_reason = btrim(p_reason),
    reversed_at = now()
  WHERE id = v_payment.id
  RETURNING * INTO v_updated_payment;

  SELECT COALESCE(SUM(amount_paise), 0)::bigint
  INTO v_paid_paise
  FROM public.payments
  WHERE invoice_id = v_invoice.id
    AND status = 'valid';

  v_outstanding_paise := GREATEST(v_invoice.total_paise - v_paid_paise, 0);

  v_new_status := CASE
    WHEN v_invoice.status = 'cancelled' THEN 'cancelled'
    WHEN v_paid_paise = 0 THEN 'sent'
    WHEN v_outstanding_paise = 0 THEN 'paid'
    ELSE 'partially_paid'
  END;

  UPDATE public.invoices
  SET
    amount_paid_paise = v_paid_paise,
    outstanding_paise = v_outstanding_paise,
    status = v_new_status
  WHERE id = v_invoice.id;

  RETURN v_updated_payment;
END;
$$;

-- 4.4 get_public_invoice (read-only public view by share_token)
CREATE OR REPLACE FUNCTION public.get_public_invoice(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invoice record;
  v_items jsonb;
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
    i.customer_snapshot
  INTO v_invoice
  FROM public.invoices i
  WHERE i.share_token = btrim(p_token)
    AND i.status <> 'draft'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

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
    'items', v_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_invoice(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_invoice(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.record_payment(uuid, bigint, text, date, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_payment(uuid, bigint, text, date, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reverse_payment(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reverse_payment(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_public_invoice(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_invoice(text) TO anon, authenticated;

-- ============================================================================
-- 5. STORAGE BUCKET & POLICIES (business-logos)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'business-logos',
  'business-logos',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY business_logos_public_read ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'business-logos');

CREATE POLICY business_logos_auth_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'business-logos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY business_logos_auth_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'business-logos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'business-logos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY business_logos_auth_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'business-logos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
