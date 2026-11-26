-- Harden Direct-Client RLS & Add Atomic Draft Replacement, Cancellation, and Share-Token RPCs

-- 1. Fix mutable search_path on updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 2. Tighten invoices RLS so non-draft invoices are immutable from direct client writes
DROP POLICY IF EXISTS invoices_insert_own ON public.invoices;
CREATE POLICY invoices_insert_own ON public.invoices
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'draft'
    AND business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid())
  );

DROP POLICY IF EXISTS invoices_update_own ON public.invoices;
CREATE POLICY invoices_update_own ON public.invoices
  FOR UPDATE TO authenticated
  USING (
    status = 'draft'
    AND business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid())
  )
  WITH CHECK (
    status = 'draft'
    AND business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid())
  );

DROP POLICY IF EXISTS invoices_delete_own ON public.invoices;
CREATE POLICY invoices_delete_own ON public.invoices
  FOR DELETE TO authenticated
  USING (
    status = 'draft'
    AND business_id IN (SELECT id FROM public.businesses WHERE owner_id = auth.uid())
  );

-- 3. Tighten invoice_items RLS so line items can only be mutated on draft invoices
DROP POLICY IF EXISTS invoice_items_insert_own ON public.invoice_items;
CREATE POLICY invoice_items_insert_own ON public.invoice_items
  FOR INSERT TO authenticated
  WITH CHECK (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
        AND i.status = 'draft'
    )
  );

DROP POLICY IF EXISTS invoice_items_update_own ON public.invoice_items;
CREATE POLICY invoice_items_update_own ON public.invoice_items
  FOR UPDATE TO authenticated
  USING (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
        AND i.status = 'draft'
    )
  )
  WITH CHECK (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
        AND i.status = 'draft'
    )
  );

DROP POLICY IF EXISTS invoice_items_delete_own ON public.invoice_items;
CREATE POLICY invoice_items_delete_own ON public.invoice_items
  FOR DELETE TO authenticated
  USING (
    invoice_id IN (
      SELECT i.id
      FROM public.invoices i
      JOIN public.businesses b ON b.id = i.business_id
      WHERE b.owner_id = auth.uid()
        AND i.status = 'draft'
    )
  );

-- 4. Tighten payments RLS: all payment mutations must flow through record_payment / reverse_payment RPCs
DROP POLICY IF EXISTS payments_insert_own ON public.payments;
DROP POLICY IF EXISTS payments_update_own ON public.payments;

-- 5. Atomic cancel_invoice RPC
CREATE OR REPLACE FUNCTION public.cancel_invoice(
  p_invoice_id uuid
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_invoice public.invoices%ROWTYPE;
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

  IF v_invoice.status = 'draft' THEN
    RAISE EXCEPTION 'Draft invoices should be deleted instead of cancelled.';
  END IF;

  IF v_invoice.status = 'cancelled' THEN
    RAISE EXCEPTION 'Invoice is already cancelled.';
  END IF;

  IF v_invoice.amount_paid_paise > 0 OR EXISTS (
    SELECT 1
    FROM public.payments
    WHERE invoice_id = p_invoice_id
      AND status = 'valid'
  ) THEN
    RAISE EXCEPTION 'Reverse recorded payments before cancelling this invoice';
  END IF;

  UPDATE public.invoices
  SET
    status = 'cancelled',
    cancelled_at = now()
  WHERE id = v_invoice.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 6. Transactional draft update + line-item replacement RPC
CREATE OR REPLACE FUNCTION public.update_draft_invoice_with_items(
  p_invoice_id uuid,
  p_customer_id uuid,
  p_reference_number text,
  p_invoice_date date,
  p_due_date date,
  p_tax_type text,
  p_subtotal_paise bigint,
  p_discount_paise bigint,
  p_additional_charges_paise bigint,
  p_tax_paise bigint,
  p_cgst_paise bigint,
  p_sgst_paise bigint,
  p_igst_paise bigint,
  p_total_paise bigint,
  p_notes text,
  p_terms text,
  p_items jsonb
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_invoice public.invoices%ROWTYPE;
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
    RAISE EXCEPTION 'Finalized or cancelled invoices cannot be edited.';
  END IF;

  IF p_customer_id IS NOT NULL THEN
    PERFORM 1
    FROM public.customers c
    WHERE c.id = p_customer_id
      AND c.business_id = v_invoice.business_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected customer does not belong to your workspace.';
    END IF;
  END IF;

  IF p_tax_type NOT IN ('none', 'cgst_sgst', 'igst') THEN
    RAISE EXCEPTION 'Invalid tax type';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 THEN
    RAISE EXCEPTION 'At least one line item is required.';
  END IF;

  UPDATE public.invoices
  SET
    customer_id = p_customer_id,
    invoice_number = NULL,
    reference_number = NULLIF(btrim(COALESCE(p_reference_number, '')), ''),
    invoice_date = p_invoice_date,
    due_date = p_due_date,
    tax_type = p_tax_type,
    subtotal_paise = p_subtotal_paise,
    discount_paise = p_discount_paise,
    additional_charges_paise = p_additional_charges_paise,
    tax_paise = p_tax_paise,
    cgst_paise = p_cgst_paise,
    sgst_paise = p_sgst_paise,
    igst_paise = p_igst_paise,
    total_paise = p_total_paise,
    amount_paid_paise = 0,
    outstanding_paise = p_total_paise,
    notes = NULLIF(btrim(COALESCE(p_notes, '')), ''),
    terms = NULLIF(btrim(COALESCE(p_terms, '')), ''),
    status = 'draft'
  WHERE id = v_invoice.id
  RETURNING * INTO v_updated;

  DELETE FROM public.invoice_items
  WHERE invoice_id = v_invoice.id;

  INSERT INTO public.invoice_items (
    invoice_id,
    sort_order,
    name,
    description,
    quantity,
    unit_price_paise,
    discount_paise,
    taxable_paise,
    tax_rate_bps,
    tax_paise,
    line_total_paise
  )
  SELECT
    v_invoice.id,
    COALESCE((item->>'sort_order')::integer, (ord - 1)::integer),
    btrim(item->>'name'),
    NULLIF(btrim(COALESCE(item->>'description', '')), ''),
    (item->>'quantity')::numeric(12,3),
    (item->>'unit_price_paise')::bigint,
    (item->>'discount_paise')::bigint,
    (item->>'taxable_paise')::bigint,
    (item->>'tax_rate_bps')::integer,
    (item->>'tax_paise')::bigint,
    (item->>'line_total_paise')::bigint
  FROM jsonb_array_elements(p_items) WITH ORDINALITY AS arr(item, ord);

  RETURN v_updated;
END;
$$;

-- 7. Atomic share token regeneration RPC for non-draft invoices
CREATE OR REPLACE FUNCTION public.regenerate_invoice_share_token(
  p_invoice_id uuid
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_invoice public.invoices%ROWTYPE;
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

  IF v_invoice.status = 'draft' THEN
    RAISE EXCEPTION 'Draft invoices do not have a public share link. Finalize the invoice first.';
  END IF;

  UPDATE public.invoices
  SET share_token = encode(gen_random_bytes(24), 'hex')
  WHERE id = v_invoice.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_invoice(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_invoice(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.update_draft_invoice_with_items(
  uuid, uuid, text, date, date, text, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, text, text, jsonb
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_draft_invoice_with_items(
  uuid, uuid, text, date, date, text, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, text, text, jsonb
) TO authenticated;

REVOKE ALL ON FUNCTION public.regenerate_invoice_share_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.regenerate_invoice_share_token(uuid) TO authenticated;
