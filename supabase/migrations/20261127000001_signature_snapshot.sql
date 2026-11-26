-- Include optional Pro authorised signature URL inside frozen finalize_invoice business_snapshot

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
    'signature_url', NULLIF(btrim(COALESCE(v_settings.invoice_preferences->>'signature_url', '')), ''),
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
