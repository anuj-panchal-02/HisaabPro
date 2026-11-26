import { deriveEffectiveStatus, getTodayIstDate } from "@/lib/billing/status";
import { buildCsv } from "@/lib/csv";
import { paiseToRupeesInput } from "@/lib/format";
import type { MonthlyRevenuePoint } from "@/lib/queries/dashboard";
import { fetchAllPaged } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";
import type {
  CustomerSnapshot,
  EffectiveInvoiceStatus,
  InvoiceStatus,
  PaymentMethod,
  PaymentStatus,
} from "@/types/database";

export type DateRangePreset =
  | "today"
  | "this_week"
  | "this_month"
  | "last_month"
  | "this_year"
  | "custom";

export type ReportType = "revenue" | "invoices" | "customers";

export interface DateRange {
  from: string;
  to: string;
}

export interface ReportInvoiceSource {
  id: string;
  invoice_number: string | null;
  reference_number: string | null;
  customer_id: string | null;
  customer_snapshot: CustomerSnapshot | null;
  invoice_date: string;
  due_date: string;
  subtotal_paise: number;
  tax_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  outstanding_paise: number;
  status: InvoiceStatus;
  created_at: string;
}

export interface ReportPaymentSource {
  id: string;
  invoice_id: string;
  amount_paise: number;
  payment_method: PaymentMethod;
  payment_date: string;
  transaction_reference: string | null;
  status: PaymentStatus;
  created_at: string;
  invoice_number?: string | null;
  customer_id?: string | null;
  customer_snapshot?: CustomerSnapshot | null;
}

export interface ReportCustomerSource {
  id: string;
  name: string;
  business_name: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  archived_at: string | null;
}

export interface InvoiceReportRow {
  id: string;
  invoice_number: string | null;
  reference_number: string | null;
  customer_id: string | null;
  customer_name: string;
  invoice_date: string;
  due_date: string;
  subtotal_paise: number;
  tax_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  outstanding_paise: number;
  status: InvoiceStatus;
  effective_status: EffectiveInvoiceStatus;
}

export interface CustomerRecentPayment {
  id: string;
  invoice_id: string;
  invoice_number: string | null;
  amount_paise: number;
  payment_method: PaymentMethod;
  payment_date: string;
  transaction_reference: string | null;
}

export interface CustomerReportRow {
  customerId: string;
  customerName: string;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  invoiceCount: number;
  invoicedPaise: number;
  collectedPaise: number;
  outstandingPaise: number;
  recentPayments: CustomerRecentPayment[];
}

export interface RevenueReportSummary {
  totalInvoicedPaise: number;
  totalTaxPaise: number;
  totalCollectedPaise: number;
  outstandingPaise: number;
  monthlyTrends: MonthlyRevenuePoint[];
}

export interface InvoiceReportSummary {
  totalInvoices: number;
  paidInvoices: number;
  unpaidInvoices: number;
  overdueInvoices: number;
  cancelledInvoices: number;
  draftInvoices: number;
  rows: InvoiceReportRow[];
}

export interface CustomerReportSummary {
  rows: CustomerReportRow[];
}

export interface ReportsData {
  range: DateRange;
  todayIst: string;
  revenue: RevenueReportSummary;
  invoiceReport: InvoiceReportSummary;
  customerReport: CustomerReportSummary;
}

type PaymentJoinedQueryRow = {
  id: string;
  invoice_id: string;
  amount_paise: number;
  payment_method: PaymentMethod;
  payment_date: string;
  transaction_reference: string | null;
  status: PaymentStatus;
  created_at: string;
  invoices: {
    invoice_number: string | null;
    customer_id: string | null;
    customer_snapshot: CustomerSnapshot | null;
  } | null;
};

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_PRESETS = new Set<DateRangePreset>([
  "today",
  "this_week",
  "this_month",
  "last_month",
  "this_year",
  "custom",
]);

const VALID_REPORT_TYPES = new Set<ReportType>([
  "revenue",
  "invoices",
  "customers",
]);

const MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

export function isDateRangePreset(value: string): value is DateRangePreset {
  return VALID_PRESETS.has(value as DateRangePreset);
}

export function isReportType(value: string): value is ReportType {
  return VALID_REPORT_TYPES.has(value as ReportType);
}

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format.
 */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

function parseUtcDate(isoDate: string): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const dt = parseUtcDate(isoDate);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcIsoDate(dt);
}

/**
 * Resolves a report preset or custom bounds into inclusive IST YYYY-MM-DD dates.
 * Weeks start on Monday.
 */
export function resolveDateRange(
  preset: DateRangePreset,
  todayIst: string,
  customFrom?: string,
  customTo?: string,
): DateRange {
  if (!isValidIsoDate(todayIst)) {
    throw new Error(`Invalid IST reference date: "${todayIst}"`);
  }

  if (preset === "today") {
    return { from: todayIst, to: todayIst };
  }

  if (preset === "this_week") {
    const dt = parseUtcDate(todayIst);
    const daysSinceMonday = (dt.getUTCDay() + 6) % 7;
    return {
      from: addDaysToIsoDate(todayIst, -daysSinceMonday),
      to: todayIst,
    };
  }

  if (preset === "this_month") {
    return {
      from: `${todayIst.slice(0, 7)}-01`,
      to: todayIst,
    };
  }

  if (preset === "last_month") {
    const [year, month] = todayIst.split("-").map(Number);
    const firstOfLastMonth = new Date(Date.UTC(year, month - 2, 1));
    const lastOfLastMonth = new Date(Date.UTC(year, month - 1, 0));
    return {
      from: formatUtcIsoDate(firstOfLastMonth),
      to: formatUtcIsoDate(lastOfLastMonth),
    };
  }

  if (preset === "this_year") {
    return {
      from: `${todayIst.slice(0, 4)}-01-01`,
      to: todayIst,
    };
  }

  if (!customFrom || !customTo) {
    throw new Error("Custom date range requires both 'from' and 'to' dates.");
  }
  if (!isValidIsoDate(customFrom) || !isValidIsoDate(customTo)) {
    throw new Error("Custom dates must be valid YYYY-MM-DD values.");
  }
  if (customFrom > customTo) {
    throw new Error("Custom start date cannot be after end date.");
  }

  return { from: customFrom, to: customTo };
}

const MAX_MONTH_BUCKETS = 120;

function buildMonthBuckets(range: DateRange): MonthlyRevenuePoint[] {
  const [startYear, startMonth] = range.from.slice(0, 7).split("-").map(Number);
  const [endYear, endMonth] = range.to.slice(0, 7).split("-").map(Number);

  const buckets: MonthlyRevenuePoint[] = [];
  let cursorYear = startYear;
  let cursorMonth = startMonth;

  while (
    (cursorYear < endYear ||
      (cursorYear === endYear && cursorMonth <= endMonth)) &&
    buckets.length < MAX_MONTH_BUCKETS
  ) {
    const utcMonthStart = new Date(Date.UTC(cursorYear, cursorMonth - 1, 1));
    buckets.push({
      monthKey: utcMonthStart.toISOString().slice(0, 7),
      monthLabel: MONTH_LABEL_FORMATTER.format(utcMonthStart),
      revenuePaise: 0,
      collectionPaise: 0,
    });
    cursorMonth += 1;
    if (cursorMonth > 12) {
      cursorMonth = 1;
      cursorYear += 1;
    }
  }

  return buckets;
}

function resolveCustomerDisplayName(
  customer: ReportCustomerSource | undefined,
  snapshot: CustomerSnapshot | null | undefined,
): string {
  if (snapshot) {
    const fromSnapshot =
      snapshot.business_name?.trim() || snapshot.name.trim();
    if (fromSnapshot) {
      return fromSnapshot;
    }
  }
  if (customer) {
    const fromCustomer =
      customer.business_name?.trim() || customer.name.trim();
    if (fromCustomer) {
      return fromCustomer;
    }
  }
  return "Unassigned customer";
}

function isWithinRange(isoDate: string, range: DateRange): boolean {
  return isoDate >= range.from && isoDate <= range.to;
}

/**
 * Pure aggregation of Revenue, Invoice, and Customer reports for a given IST date range.
 * Customer `collectedPaise` sums `amount_paid_paise` across each customer's finalized
 * non-cancelled invoices in range so `invoicedPaise = collectedPaise + outstandingPaise`.
 */
export function computeReportsData({
  invoices,
  payments,
  customers,
  range,
  todayIst = getTodayIstDate(),
}: {
  invoices: ReportInvoiceSource[];
  payments: ReportPaymentSource[];
  customers: ReportCustomerSource[];
  range: DateRange;
  todayIst?: string;
}): ReportsData {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const invoiceMap = new Map(invoices.map((inv) => [inv.id, inv]));

  const monthlyTrends = buildMonthBuckets(range);
  const monthlyMap = new Map(monthlyTrends.map((m) => [m.monthKey, m]));

  let totalInvoicedPaise = 0;
  let totalTaxPaise = 0;
  let totalCollectedPaise = 0;
  let outstandingPaise = 0;

  let totalInvoices = 0;
  let paidInvoices = 0;
  let unpaidInvoices = 0;
  let overdueInvoices = 0;
  let cancelledInvoices = 0;
  let draftInvoices = 0;

  const invoiceRowsWithCreatedAt: Array<
    InvoiceReportRow & { created_at: string }
  > = [];

  type CustomerAccumulator = {
    customerId: string;
    customerName: string;
    email: string | null;
    phone: string | null;
    gstin: string | null;
    invoiceCount: number;
    invoicedPaise: number;
    collectedPaise: number;
    outstandingPaise: number;
    recentPayments: Array<CustomerRecentPayment & { created_at: string }>;
  };

  const customerAccumulators = new Map<string, CustomerAccumulator>();

  for (const invoice of invoices) {
    if (!isWithinRange(invoice.invoice_date, range)) {
      continue;
    }

    const effectiveStatus = deriveEffectiveStatus(invoice, todayIst);
    totalInvoices += 1;

    if (effectiveStatus === "paid") {
      paidInvoices += 1;
    } else if (effectiveStatus === "draft") {
      draftInvoices += 1;
    } else if (effectiveStatus === "cancelled") {
      cancelledInvoices += 1;
    } else {
      unpaidInvoices += 1;
      if (effectiveStatus === "overdue") {
        overdueInvoices += 1;
      }
    }

    const linkedCustomer = invoice.customer_id
      ? customerMap.get(invoice.customer_id)
      : undefined;
    const customerName = resolveCustomerDisplayName(
      linkedCustomer,
      invoice.customer_snapshot,
    );

    invoiceRowsWithCreatedAt.push({
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      reference_number: invoice.reference_number,
      customer_id: invoice.customer_id,
      customer_name: customerName,
      invoice_date: invoice.invoice_date,
      due_date: invoice.due_date,
      subtotal_paise: invoice.subtotal_paise,
      tax_paise: invoice.tax_paise,
      total_paise: invoice.total_paise,
      amount_paid_paise: invoice.amount_paid_paise,
      outstanding_paise: invoice.outstanding_paise,
      status: invoice.status,
      effective_status: effectiveStatus,
      created_at: invoice.created_at,
    });

    const isFinalizedActive =
      invoice.status !== "draft" && invoice.status !== "cancelled";

    if (!isFinalizedActive) {
      continue;
    }

    totalInvoicedPaise += invoice.total_paise;
    totalTaxPaise += invoice.tax_paise;
    outstandingPaise += invoice.outstanding_paise;

    const monthBucket = monthlyMap.get(invoice.invoice_date.slice(0, 7));
    if (monthBucket) {
      monthBucket.revenuePaise += invoice.total_paise;
    }

    const customerKey = invoice.customer_id ?? "unassigned";
    let acc = customerAccumulators.get(customerKey);
    if (!acc) {
      acc = {
        customerId: customerKey,
        customerName,
        email: linkedCustomer?.email ?? invoice.customer_snapshot?.email ?? null,
        phone: linkedCustomer?.phone ?? invoice.customer_snapshot?.phone ?? null,
        gstin: linkedCustomer?.gstin ?? invoice.customer_snapshot?.gstin ?? null,
        invoiceCount: 0,
        invoicedPaise: 0,
        collectedPaise: 0,
        outstandingPaise: 0,
        recentPayments: [],
      };
      customerAccumulators.set(customerKey, acc);
    }

    acc.invoiceCount += 1;
    acc.invoicedPaise += invoice.total_paise;
    acc.collectedPaise += invoice.amount_paid_paise;
    acc.outstandingPaise += invoice.outstanding_paise;
  }

  for (const payment of payments) {
    if (payment.status !== "valid" || !isWithinRange(payment.payment_date, range)) {
      continue;
    }

    totalCollectedPaise += payment.amount_paise;

    const monthBucket = monthlyMap.get(payment.payment_date.slice(0, 7));
    if (monthBucket) {
      monthBucket.collectionPaise += payment.amount_paise;
    }

    const linkedInvoice = invoiceMap.get(payment.invoice_id);
    const customerKey =
      linkedInvoice?.customer_id ?? payment.customer_id ?? "unassigned";
    const customerAcc = customerAccumulators.get(customerKey);

    if (customerAcc) {
      customerAcc.recentPayments.push({
        id: payment.id,
        invoice_id: payment.invoice_id,
        invoice_number:
          linkedInvoice?.invoice_number ?? payment.invoice_number ?? null,
        amount_paise: payment.amount_paise,
        payment_method: payment.payment_method,
        payment_date: payment.payment_date,
        transaction_reference: payment.transaction_reference,
        created_at: payment.created_at,
      });
    }
  }

  invoiceRowsWithCreatedAt.sort((a, b) => {
    if (a.invoice_date !== b.invoice_date) {
      return b.invoice_date.localeCompare(a.invoice_date);
    }
    return b.created_at.localeCompare(a.created_at);
  });

  const invoiceRows: InvoiceReportRow[] = invoiceRowsWithCreatedAt.map(
    ({ created_at, ...row }) => {
      void created_at;
      return row;
    },
  );

  const customerRows: CustomerReportRow[] = Array.from(
    customerAccumulators.values(),
  )
    .map((acc) => {
      acc.recentPayments.sort((a, b) => {
        if (a.payment_date !== b.payment_date) {
          return b.payment_date.localeCompare(a.payment_date);
        }
        return b.created_at.localeCompare(a.created_at);
      });

      return {
        customerId: acc.customerId,
        customerName: acc.customerName,
        email: acc.email,
        phone: acc.phone,
        gstin: acc.gstin,
        invoiceCount: acc.invoiceCount,
        invoicedPaise: acc.invoicedPaise,
        collectedPaise: acc.collectedPaise,
        outstandingPaise: acc.outstandingPaise,
        recentPayments: acc.recentPayments
          .slice(0, 5)
          .map(({ created_at, ...paymentRow }) => {
            void created_at;
            return paymentRow;
          }),
      };
    })
    .sort((a, b) => {
      if (a.invoicedPaise !== b.invoicedPaise) {
        return b.invoicedPaise - a.invoicedPaise;
      }
      return a.customerName.localeCompare(b.customerName);
    });

  return {
    range,
    todayIst,
    revenue: {
      totalInvoicedPaise,
      totalTaxPaise,
      totalCollectedPaise,
      outstandingPaise,
      monthlyTrends,
    },
    invoiceReport: {
      totalInvoices,
      paidInvoices,
      unpaidInvoices,
      overdueInvoices,
      cancelledInvoices,
      draftInvoices,
      rows: invoiceRows,
    },
    customerReport: {
      rows: customerRows,
    },
  };
}

/**
 * Loads real invoices, valid payments, and customers for a business within the given
 * IST date range and computes Revenue, Invoice, and Customer reports.
 */
export async function getReportsData(
  businessId: string,
  range: DateRange,
  todayIst: string = getTodayIstDate(),
): Promise<ReportsData> {
  const supabase = await createClient();

  const [invoices, payments, customers] = await Promise.all([
    fetchAllPaged((from, to) =>
      supabase
        .from("invoices")
        .select(
          "id, invoice_number, reference_number, customer_id, customer_snapshot, invoice_date, due_date, subtotal_paise, tax_paise, total_paise, amount_paid_paise, outstanding_paise, status, created_at",
        )
        .eq("business_id", businessId)
        .gte("invoice_date", range.from)
        .lte("invoice_date", range.to)
        .order("invoice_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load report invoices: ${err.message}`);
    }),
    fetchAllPaged((from, to) =>
      supabase
        .from("payments")
        .select(
          "id, invoice_id, amount_paise, payment_method, payment_date, transaction_reference, status, created_at, invoices(invoice_number, customer_id, customer_snapshot)",
        )
        .eq("business_id", businessId)
        .eq("status", "valid")
        .gte("payment_date", range.from)
        .lte("payment_date", range.to)
        .order("payment_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load report payments: ${err.message}`);
    }),
    fetchAllPaged((from, to) =>
      supabase
        .from("customers")
        .select("id, name, business_name, email, phone, gstin, archived_at")
        .eq("business_id", businessId)
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load report customers: ${err.message}`);
    }),
  ]);

  const normalizedPayments: ReportPaymentSource[] = (
    payments as PaymentJoinedQueryRow[]
  ).map((row) => ({
    id: row.id,
    invoice_id: row.invoice_id,
    amount_paise: row.amount_paise,
    payment_method: row.payment_method,
    payment_date: row.payment_date,
    transaction_reference: row.transaction_reference,
    status: row.status,
    created_at: row.created_at,
    invoice_number: row.invoices?.invoice_number ?? null,
    customer_id: row.invoices?.customer_id ?? null,
    customer_snapshot: row.invoices?.customer_snapshot ?? null,
  }));

  return computeReportsData({
    invoices: invoices as ReportInvoiceSource[],
    payments: normalizedPayments,
    customers: customers as ReportCustomerSource[],
    range,
    todayIst,
  });
}

/**
 * Formats a computed report (`revenue`, `invoices`, or `customers`) as an RFC-4180
 * formula-safe CSV string with plain two-decimal INR amounts.
 */
export function buildReportCsv(type: ReportType, data: ReportsData): string {
  if (type === "revenue") {
    return buildCsv(
      ["Month", "Month Key", "Invoiced (INR)", "Collected (INR)"],
      data.revenue.monthlyTrends.map((point) => [
        point.monthLabel,
        point.monthKey,
        paiseToRupeesInput(point.revenuePaise),
        paiseToRupeesInput(point.collectionPaise),
      ]),
    );
  }

  if (type === "invoices") {
    return buildCsv(
      [
        "Invoice Number",
        "Reference",
        "Customer",
        "Invoice Date",
        "Due Date",
        "Status",
        "Subtotal (INR)",
        "Tax (INR)",
        "Total (INR)",
        "Paid (INR)",
        "Outstanding (INR)",
      ],
      data.invoiceReport.rows.map((row) => [
        row.invoice_number ?? "DRAFT",
        row.reference_number ?? "",
        row.customer_name,
        row.invoice_date,
        row.due_date,
        row.effective_status,
        paiseToRupeesInput(row.subtotal_paise),
        paiseToRupeesInput(row.tax_paise),
        paiseToRupeesInput(row.total_paise),
        paiseToRupeesInput(row.amount_paid_paise),
        paiseToRupeesInput(row.outstanding_paise),
      ]),
    );
  }

  return buildCsv(
    [
      "Customer",
      "Email",
      "Phone",
      "GSTIN",
      "Finalized Invoices",
      "Invoiced (INR)",
      "Collected (INR)",
      "Outstanding (INR)",
    ],
    data.customerReport.rows.map((row) => [
      row.customerName,
      row.email ?? "",
      row.phone ?? "",
      row.gstin ?? "",
      row.invoiceCount,
      paiseToRupeesInput(row.invoicedPaise),
      paiseToRupeesInput(row.collectedPaise),
      paiseToRupeesInput(row.outstandingPaise),
    ]),
  );
}
