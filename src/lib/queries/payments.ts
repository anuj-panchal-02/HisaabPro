import { deriveEffectiveStatus, getTodayIstDate } from "@/lib/billing/status";
import {
  computePaymentSummary,
  filterPayments,
  type PayableInvoiceOption,
  type PaymentLedgerFilter,
  type PaymentLedgerItem,
  type PaymentSummary,
} from "@/lib/payments/ledger";
import { fetchAllPaged } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";
import type {
  CustomerSnapshot,
  InvoiceStatus,
  PaymentRow,
} from "@/types/database";

export {
  computePaymentSummary,
  filterPayments,
  type PayableInvoiceOption,
  type PaymentLedgerFilter,
  type PaymentLedgerItem,
  type PaymentSummary,
};

type PaymentQueryRow = PaymentRow & {
  invoices: {
    id: string;
    invoice_number: string | null;
    customer_id: string | null;
    customer_snapshot: CustomerSnapshot | null;
    customers: {
      id: string;
      name: string;
      business_name: string | null;
    } | null;
  } | null;
};

type PayableInvoiceQueryRow = {
  id: string;
  invoice_number: string | null;
  invoice_date: string;
  due_date: string;
  total_paise: number;
  outstanding_paise: number;
  status: InvoiceStatus;
  customer_snapshot: CustomerSnapshot | null;
  customers: {
    name: string;
    business_name: string | null;
  } | null;
};

/**
 * Loads all payments for the business workspace ordered newest-first,
 * joined with invoice numbers and customer display names.
 */
export async function listPayments(
  businessId: string,
): Promise<PaymentLedgerItem[]> {
  const supabase = await createClient();

  const data = await fetchAllPaged((from, to) =>
    supabase
      .from("payments")
      .select(
        "*, invoices(id, invoice_number, customer_id, customer_snapshot, customers(id, name, business_name))",
      )
      .eq("business_id", businessId)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  ).catch((err: Error) => {
    throw new Error(`Failed to load payments: ${err.message}`);
  });

  const rows = data as PaymentQueryRow[];
  return rows.map((row) => ({
    id: row.id,
    business_id: row.business_id,
    invoice_id: row.invoice_id,
    amount_paise: row.amount_paise,
    payment_method: row.payment_method,
    payment_date: row.payment_date,
    transaction_reference: row.transaction_reference,
    notes: row.notes,
    status: row.status,
    reversal_reason: row.reversal_reason,
    reversed_at: row.reversed_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    invoice_number: row.invoices?.invoice_number ?? null,
    customer_id: row.invoices?.customer_id ?? null,
    customer_name:
      row.invoices?.customer_snapshot?.name ??
      row.invoices?.customers?.name ??
      null,
    customer_business_name:
      row.invoices?.customer_snapshot?.business_name ??
      row.invoices?.customers?.business_name ??
      null,
  }));
}

/**
 * Lists finalized unpaid or partially paid invoices with positive outstanding balances
 * so payments can be recorded from the global `/payments` ledger.
 */
export async function listPayableInvoices(
  businessId: string,
): Promise<PayableInvoiceOption[]> {
  const supabase = await createClient();
  const todayIst = getTodayIstDate();

  const data = await fetchAllPaged((from, to) =>
    supabase
      .from("invoices")
      .select(
        "id, invoice_number, invoice_date, due_date, total_paise, outstanding_paise, status, customer_snapshot, customers(name, business_name)",
      )
      .eq("business_id", businessId)
      .in("status", ["sent", "partially_paid"])
      .gt("outstanding_paise", 0)
      .order("due_date", { ascending: true })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  ).catch((err: Error) => {
    throw new Error(`Failed to load payable invoices: ${err.message}`);
  });

  const rows = data as PayableInvoiceQueryRow[];
  return rows
    .filter((row) => Boolean(row.invoice_number))
    .map((row) => {
      const customerName =
        row.customer_snapshot?.business_name ||
        row.customer_snapshot?.name ||
        row.customers?.business_name ||
        row.customers?.name ||
        "Customer";

      return {
        id: row.id,
        invoice_number: row.invoice_number as string,
        invoice_date: row.invoice_date,
        due_date: row.due_date,
        total_paise: row.total_paise,
        outstanding_paise: row.outstanding_paise,
        effective_status: deriveEffectiveStatus(row, todayIst),
        customer_name: customerName,
      };
    });
}
