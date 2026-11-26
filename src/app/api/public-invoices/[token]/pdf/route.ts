import { NextResponse, type NextRequest } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import {
  InvoicePdfDocument,
  resolveSafeLogoDataUri,
} from "@/lib/pdf/invoice-pdf";
import { getPublicInvoiceByToken } from "@/lib/queries/public-invoice";
import type { InvoiceItemRow, InvoiceRow } from "@/types/database";

function sanitizePdfFilename(rawName: string): string {
  const cleaned = rawName
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned.length > 0 ? `${cleaned}.pdf` : "invoice.pdf";
}

/**
 * Streams an A4 PDF for a finalized/cancelled public invoice share token.
 * Enforces token validity via `getPublicInvoiceByToken` RPC and preserves frozen snapshots.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const publicInvoice = await getPublicInvoiceByToken(token);

  if (!publicInvoice) {
    return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  }

  const invoiceRow: InvoiceRow = {
    id: publicInvoice.id,
    business_id: publicInvoice.business_snapshot.id,
    customer_id: publicInvoice.customer_snapshot.id,
    invoice_number: publicInvoice.invoice_number,
    reference_number: null,
    invoice_date: publicInvoice.invoice_date,
    due_date: publicInvoice.due_date,
    tax_type: publicInvoice.tax_type,
    subtotal_paise: publicInvoice.subtotal_paise,
    discount_paise: publicInvoice.discount_paise,
    additional_charges_paise: publicInvoice.additional_charges_paise,
    tax_paise: publicInvoice.tax_paise,
    cgst_paise: publicInvoice.cgst_paise,
    sgst_paise: publicInvoice.sgst_paise,
    igst_paise: publicInvoice.igst_paise,
    total_paise: publicInvoice.total_paise,
    amount_paid_paise: publicInvoice.amount_paid_paise,
    outstanding_paise: publicInvoice.outstanding_paise,
    notes: publicInvoice.notes,
    terms: publicInvoice.terms,
    status:
      publicInvoice.effective_status === "overdue"
        ? publicInvoice.amount_paid_paise > 0
          ? "partially_paid"
          : "sent"
        : publicInvoice.effective_status,
    share_token: token,
    business_snapshot: publicInvoice.business_snapshot,
    customer_snapshot: publicInvoice.customer_snapshot,
    finalized_at: null,
    cancelled_at: null,
    created_at: publicInvoice.invoice_date,
    updated_at: publicInvoice.invoice_date,
  };

  const itemRows: InvoiceItemRow[] = publicInvoice.items.map((item) => ({
    id: item.id,
    invoice_id: publicInvoice.id,
    sort_order: item.sort_order,
    name: item.name,
    description: item.description,
    quantity: item.quantity,
    unit_price_paise: item.unit_price_paise,
    discount_paise: item.discount_paise,
    taxable_paise: item.taxable_paise,
    tax_rate_bps: item.tax_rate_bps,
    tax_paise: item.tax_paise,
    line_total_paise: item.line_total_paise,
    created_at: publicInvoice.invoice_date,
    updated_at: publicInvoice.invoice_date,
  }));

  const isProWhiteLabel = publicInvoice.show_branding === false;
  const rawSignatureUrl = isProWhiteLabel
    ? (publicInvoice.business_snapshot.signature_url ?? null)
    : null;

  const [logoSource, signatureSource] = await Promise.all([
    resolveSafeLogoDataUri(publicInvoice.business_snapshot.logo_url),
    resolveSafeLogoDataUri(rawSignatureUrl),
  ]);

  const pdfBuffer = await renderToBuffer(
    InvoicePdfDocument({
      invoice: invoiceRow,
      items: itemRows,
      business: publicInvoice.business_snapshot,
      customer: publicInvoice.customer_snapshot,
      paymentInformation:
        publicInvoice.business_snapshot.payment_information ?? null,
      effectiveStatus: publicInvoice.effective_status,
      logoSource,
      signatureSource,
      showBranding: !isProWhiteLabel,
    }),
  );

  const filename = sanitizePdfFilename(publicInvoice.invoice_number);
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
