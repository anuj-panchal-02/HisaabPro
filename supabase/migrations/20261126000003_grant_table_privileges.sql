-- Explicit Table & View Privileges for Supabase Roles (authenticated, service_role, anon)
-- Ensures tables created directly by the postgres role have proper DML grants alongside RLS.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Service role keeps full access
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Revoke broad anon table privileges (public access goes solely through get_public_invoice RPC)
REVOKE ALL ON TABLE
  public.businesses,
  public.business_settings,
  public.customers,
  public.invoices,
  public.invoice_items,
  public.payments,
  public.reminder_logs,
  public.invoices_with_effective_status
FROM anon;

-- Authenticated workspace DML privileges (row ownership & immutability enforced by RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.businesses,
  public.business_settings,
  public.customers,
  public.invoices,
  public.invoice_items
TO authenticated;

-- Payments are read-only via PostgREST; mutations flow through record_payment / reverse_payment RPCs
GRANT SELECT ON TABLE public.payments TO authenticated;

-- Reminder logs are append-only + readable
GRANT SELECT, INSERT ON TABLE public.reminder_logs TO authenticated;

-- Effective-status view (security_invoker = true)
GRANT SELECT ON TABLE public.invoices_with_effective_status TO authenticated;
