import { deriveEffectiveStatus, getTodayIstDate } from "@/lib/billing/status";
import { fetchAllPaged } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";
import type {
  Customer,
  EffectiveInvoiceStatus,
  InvoiceStatus,
} from "@/types/database";

export interface CustomerInvoiceMetrics {
  invoiceCount: number;
  totalInvoicedPaise: number;
  totalPaidPaise: number;
  outstandingPaise: number;
}

export interface CustomerWithMetrics extends Customer {
  metrics: CustomerInvoiceMetrics;
}

export interface CustomerInvoiceMetricSource {
  customer_id: string | null;
  status: InvoiceStatus;
  total_paise: number;
  amount_paid_paise: number;
  outstanding_paise: number;
}

export interface CustomerLedgerInvoiceSource extends CustomerInvoiceMetricSource {
  id: string;
  invoice_number: string | null;
  reference_number: string | null;
  invoice_date: string;
  due_date: string;
  created_at: string;
}

export interface CustomerLedgerInvoice {
  id: string;
  invoice_number: string | null;
  reference_number: string | null;
  invoice_date: string;
  due_date: string;
  total_paise: number;
  amount_paid_paise: number;
  outstanding_paise: number;
  effective_status: EffectiveInvoiceStatus;
}

export interface CustomerDetailData {
  customer: Customer;
  metrics: CustomerInvoiceMetrics;
  invoices: CustomerLedgerInvoice[];
  todayIst: string;
}

function createEmptyMetrics(): CustomerInvoiceMetrics {
  return {
    invoiceCount: 0,
    totalInvoicedPaise: 0,
    totalPaidPaise: 0,
    outstandingPaise: 0,
  };
}

function accumulateInvoiceMetric(
  target: CustomerInvoiceMetrics,
  invoice: CustomerInvoiceMetricSource,
): void {
  target.invoiceCount += 1;

  if (invoice.status !== "draft" && invoice.status !== "cancelled") {
    target.totalInvoicedPaise += invoice.total_paise;
    target.totalPaidPaise += invoice.amount_paid_paise;
    target.outstandingPaise += invoice.outstanding_paise;
  }
}

function compareDescByInvoiceDate(
  a: { invoice_date: string; created_at: string },
  b: { invoice_date: string; created_at: string },
): number {
  if (a.invoice_date !== b.invoice_date) {
    return b.invoice_date.localeCompare(a.invoice_date);
  }
  return b.created_at.localeCompare(a.created_at);
}

/**
 * Pure aggregation joining customers with integer-paise invoiced, paid, and outstanding metrics.
 * Draft and cancelled invoices are excluded from financial totals.
 */
export function computeCustomersWithMetrics({
  customers,
  invoices,
}: {
  customers: Customer[];
  invoices: CustomerInvoiceMetricSource[];
}): CustomerWithMetrics[] {
  const metricsByCustomer = new Map<string, CustomerInvoiceMetrics>();

  for (const invoice of invoices) {
    if (!invoice.customer_id) {
      continue;
    }
    let metrics = metricsByCustomer.get(invoice.customer_id);
    if (!metrics) {
      metrics = createEmptyMetrics();
      metricsByCustomer.set(invoice.customer_id, metrics);
    }
    accumulateInvoiceMetric(metrics, invoice);
  }

  return [...customers]
    .sort((a, b) => a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" }))
    .map((customer) => ({
      ...customer,
      metrics: metricsByCustomer.get(customer.id) ?? createEmptyMetrics(),
    }));
}

/**
 * Pure computation of a single customer's ledger metrics and sorted invoice history.
 */
export function computeCustomerDetailData({
  customer,
  invoices,
  todayIst = getTodayIstDate(),
}: {
  customer: Customer;
  invoices: CustomerLedgerInvoiceSource[];
  todayIst?: string;
}): CustomerDetailData {
  const metrics = createEmptyMetrics();
  const sortedInvoices = [...invoices].sort(compareDescByInvoiceDate);

  const ledgerInvoices: CustomerLedgerInvoice[] = sortedInvoices.map((invoice) => {
    accumulateInvoiceMetric(metrics, invoice);
    return {
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      reference_number: invoice.reference_number,
      invoice_date: invoice.invoice_date,
      due_date: invoice.due_date,
      total_paise: invoice.total_paise,
      amount_paid_paise: invoice.amount_paid_paise,
      outstanding_paise: invoice.outstanding_paise,
      effective_status: deriveEffectiveStatus(invoice, todayIst),
    };
  });

  return {
    customer,
    metrics,
    invoices: ledgerInvoices,
    todayIst,
  };
}

/**
 * Fetches all customers and their aggregated invoice metrics scoped to `businessId`.
 */
export async function getCustomersWithMetrics(
  businessId: string,
): Promise<CustomerWithMetrics[]> {
  const supabase = await createClient();

  const [customers, invoices] = await Promise.all([
    fetchAllPaged((from, to) =>
      supabase
        .from("customers")
        .select("*")
        .eq("business_id", businessId)
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load customers: ${err.message}`);
    }),
    fetchAllPaged((from, to) =>
      supabase
        .from("invoices")
        .select("customer_id, status, total_paise, amount_paid_paise, outstanding_paise")
        .eq("business_id", businessId)
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load customer invoice metrics: ${err.message}`);
    }),
  ]);

  return computeCustomersWithMetrics({
    customers: customers as Customer[],
    invoices: invoices as CustomerInvoiceMetricSource[],
  });
}

/**
 * Fetches a single customer and their full invoice ledger scoped to `businessId`.
 * Returns `null` when the customer does not exist or belongs to another workspace.
 */
export async function getCustomerDetail(
  businessId: string,
  customerId: string,
  now: Date = new Date(),
): Promise<CustomerDetailData | null> {
  const supabase = await createClient();
  const todayIst = getTodayIstDate(now);

  const [customerResult, invoices] = await Promise.all([
    supabase
      .from("customers")
      .select("*")
      .eq("id", customerId)
      .eq("business_id", businessId)
      .maybeSingle(),
    fetchAllPaged((from, to) =>
      supabase
        .from("invoices")
        .select(
          "id, customer_id, invoice_number, reference_number, invoice_date, due_date, total_paise, amount_paid_paise, outstanding_paise, status, created_at",
        )
        .eq("business_id", businessId)
        .eq("customer_id", customerId)
        .order("invoice_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load customer invoices: ${err.message}`);
    }),
  ]);

  if (customerResult.error) {
    throw new Error(`Failed to load customer: ${customerResult.error.message}`);
  }

  if (!customerResult.data) {
    return null;
  }

  return computeCustomerDetailData({
    customer: customerResult.data as Customer,
    invoices: invoices as CustomerLedgerInvoiceSource[],
    todayIst,
  });
}
