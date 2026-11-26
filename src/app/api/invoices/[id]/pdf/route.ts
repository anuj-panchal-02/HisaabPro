import { NextResponse, type NextRequest } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { canUseSignature, shouldShowBranding } from "@/lib/billing/entitlements";
import {
  InvoicePdfDocument,
  resolveSafeLogoDataUri,
} from "@/lib/pdf/invoice-pdf";
import { getBusinessPlanTier } from "@/lib/queries/billing";
import { getInvoiceDetail } from "@/lib/queries/invoices";
import { createClient } from "@/lib/supabase/server";

function sanitizePdfFilename(rawName: string): string {
  const cleaned = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+|_+$/g, "");
  return cleaned.length > 0 ? `${cleaned}.pdf` : "invoice.pdf";
}

/**
 * Streams a deterministic server-rendered A4 PDF for an authenticated user's invoice.
 * Enforces workspace isolation and returns 401/404 for unauthenticated or unauthorized access.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("*")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (businessError) {
    return NextResponse.json(
      { error: "Unable to load business workspace" },
      { status: 500 },
    );
  }

  if (!business) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  const { id } = await context.params;
  const detail = await getInvoiceDetail(business.id, id);

  if (!detail) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  const { invoice, effective_status, items, customer, settings } = detail;
  const isFinalized = invoice.status !== "draft";

  const displayBusiness =
    isFinalized && invoice.business_snapshot
      ? invoice.business_snapshot
      : business;
  const displayCustomer =
    isFinalized && invoice.customer_snapshot
      ? invoice.customer_snapshot
      : customer;
  const paymentInformation =
    isFinalized && invoice.business_snapshot?.payment_information
      ? invoice.business_snapshot.payment_information
      : settings?.payment_information ?? null;

  const planTier = await getBusinessPlanTier(business.id);
  const rawSignatureUrl = canUseSignature(planTier)
    ? (isFinalized && invoice.business_snapshot?.signature_url
        ? invoice.business_snapshot.signature_url
        : settings?.invoice_preferences?.signature_url ?? null)
    : null;

  const [logoSource, signatureSource] = await Promise.all([
    resolveSafeLogoDataUri(displayBusiness.logo_url),
    resolveSafeLogoDataUri(rawSignatureUrl),
  ]);

  const pdfBuffer = await renderToBuffer(
    InvoicePdfDocument({
      invoice,
      items,
      business: displayBusiness,
      customer: displayCustomer,
      paymentInformation,
      effectiveStatus: effective_status,
      logoSource,
      signatureSource,
      showBranding: shouldShowBranding(planTier),
    }),
  );

  const baseName =
    invoice.invoice_number ?? `DRAFT-${invoice.id.slice(0, 8)}`;
  const filename = sanitizePdfFilename(baseName);
  const disposition =
    request.nextUrl.searchParams.get("disposition") === "inline"
      ? "inline"
      : "attachment";

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
