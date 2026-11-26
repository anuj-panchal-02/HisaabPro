import { deriveEffectiveStatus, getTodayIstDate } from "@/lib/billing/status";
import { fetchAllPaged } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";
import type {
  CustomerSnapshot,
  EffectiveInvoiceStatus,
  InvoiceStatus,
  PaymentStatus,
} from "@/types/database";

export interface DashboardInvoiceSource {
  id: string;
  invoice_number: string | null;
  customer_id: string | null;
  customer_snapshot: CustomerSnapshot | null;
  invoice_date: string;
  due_date: string;
  total_paise: number;
  amount_paid_paise: number;
  outstanding_paise: number;
  status: InvoiceStatus;
  created_at: string;
}

export interface DashboardPaymentSource {
  id: string;
  amount_paise: number;
  payment_date: string;
  status: PaymentStatus;
}

export interface DashboardCustomerSource {
  id: string;
  name: string;
  business_name: string | null;
  archived_at: string | null;
}

export interface DashboardInvoiceSummary {
  id: string;
  invoice_number: string | null;
  customer_name: string;
  invoice_date: string;
  due_date: string;
  total_paise: number;
  outstanding_paise: number;
  effective_status: EffectiveInvoiceStatus;
}

export interface MonthlyRevenuePoint {
  monthKey: string;
  monthLabel: string;
  revenuePaise: number;
  collectionPaise: number;
}

export interface DashboardKpis {
  totalInvoicedPaise: number;
  totalCollectedPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  overdueCount: number;
  totalInvoices: number;
  totalCustomers: number;
}

export interface DashboardData {
  todayIst: string;
  kpis: DashboardKpis;
  monthlySeries: MonthlyRevenuePoint[];
  recentInvoices: DashboardInvoiceSummary[];
  upcomingPayments: DashboardInvoiceSummary[];
  overdueInvoices: DashboardInvoiceSummary[];
}

const MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day + days));
  return utcDate.toISOString().slice(0, 10);
}

function buildLastSixMonths(todayIst: string): MonthlyRevenuePoint[] {
  const [year, month] = todayIst.split("-").map(Number);
  const points: MonthlyRevenuePoint[] = [];

  for (let offset = 5; offset >= 0; offset -= 1) {
    const utcMonthStart = new Date(Date.UTC(year, month - 1 - offset, 1));
    const monthKey = utcMonthStart.toISOString().slice(0, 7);
    points.push({
      monthKey,
      monthLabel: MONTH_LABEL_FORMATTER.format(utcMonthStart),
      revenuePaise: 0,
      collectionPaise: 0,
    });
  }

  return points;
}

function resolveCustomerName(
  snapshot: CustomerSnapshot | null,
  customer: DashboardCustomerSource | undefined,
): string {
  if (snapshot) {
    return snapshot.business_name?.trim() || snapshot.name.trim() || "Customer";
  }
  if (customer) {
    return customer.business_name?.trim() || customer.name.trim() || "Customer";
  }
  return "Unassigned customer";
}

function compareDescByDate(
  a: { invoice_date: string; created_at: string },
  b: { invoice_date: string; created_at: string },
): number {
  if (a.invoice_date !== b.invoice_date) {
    return b.invoice_date.localeCompare(a.invoice_date);
  }
  return b.created_at.localeCompare(a.created_at);
}

function compareAscByDueDate(
  a: { due_date: string; invoice_date: string },
  b: { due_date: string; invoice_date: string },
): number {
  if (a.due_date !== b.due_date) {
    return a.due_date.localeCompare(b.due_date);
  }
  return a.invoice_date.localeCompare(b.invoice_date);
}

/**
 * Pure aggregation of dashboard KPIs, 6-month revenue vs. collection series,
 * recent invoices, upcoming payments (next 7 days), and overdue invoices.
 */
export function computeDashboardData({
  invoices,
  payments,
  customers,
  todayIst = getTodayIstDate(),
}: {
  invoices: DashboardInvoiceSource[];
  payments: DashboardPaymentSource[];
  customers: DashboardCustomerSource[];
  todayIst?: string;
}): DashboardData {
  const sevenDaysLaterIst = addDaysToIsoDate(todayIst, 7);
  const customerMap = new Map(customers.map((customer) => [customer.id, customer]));
  const monthlySeries = buildLastSixMonths(todayIst);
  const monthlyMap = new Map(monthlySeries.map((point) => [point.monthKey, point]));

  let totalInvoicedPaise = 0;
  let totalCollectedPaise = 0;
  let outstandingPaise = 0;
  let overduePaise = 0;
  let overdueCount = 0;

  const enrichedInvoices: Array<DashboardInvoiceSummary & { created_at: string }> = [];
  const upcomingPayments: DashboardInvoiceSummary[] = [];
  const overdueInvoices: DashboardInvoiceSummary[] = [];

  for (const invoice of invoices) {
    const effectiveStatus = deriveEffectiveStatus(invoice, todayIst);
    const isFinalizedActive =
      invoice.status !== "draft" && invoice.status !== "cancelled";

    if (isFinalizedActive) {
      totalInvoicedPaise += invoice.total_paise;
      outstandingPaise += invoice.outstanding_paise;

      const monthBucket = monthlyMap.get(invoice.invoice_date.slice(0, 7));
      if (monthBucket) {
        monthBucket.revenuePaise += invoice.total_paise;
      }
    }

    if (effectiveStatus === "overdue") {
      overduePaise += invoice.outstanding_paise;
      overdueCount += 1;
    }

    const summary: DashboardInvoiceSummary = {
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      customer_name: resolveCustomerName(
        invoice.customer_snapshot,
        invoice.customer_id ? customerMap.get(invoice.customer_id) : undefined,
      ),
      invoice_date: invoice.invoice_date,
      due_date: invoice.due_date,
      total_paise: invoice.total_paise,
      outstanding_paise: invoice.outstanding_paise,
      effective_status: effectiveStatus,
    };

    enrichedInvoices.push({ ...summary, created_at: invoice.created_at });

    if (effectiveStatus === "overdue") {
      overdueInvoices.push(summary);
    } else if (
      (effectiveStatus === "sent" || effectiveStatus === "partially_paid") &&
      invoice.outstanding_paise > 0 &&
      invoice.due_date >= todayIst &&
      invoice.due_date <= sevenDaysLaterIst
    ) {
      upcomingPayments.push(summary);
    }
  }

  for (const payment of payments) {
    if (payment.status !== "valid") {
      continue;
    }
    totalCollectedPaise += payment.amount_paise;
    const monthBucket = monthlyMap.get(payment.payment_date.slice(0, 7));
    if (monthBucket) {
      monthBucket.collectionPaise += payment.amount_paise;
    }
  }

  enrichedInvoices.sort(compareDescByDate);
  upcomingPayments.sort(compareAscByDueDate);
  overdueInvoices.sort(compareAscByDueDate);

  const activeCustomersCount = customers.filter(
    (customer) => customer.archived_at === null,
  ).length;

  return {
    todayIst,
    kpis: {
      totalInvoicedPaise,
      totalCollectedPaise,
      outstandingPaise,
      overduePaise,
      overdueCount,
      totalInvoices: invoices.length,
      totalCustomers: activeCustomersCount,
    },
    monthlySeries,
    recentInvoices: enrichedInvoices.slice(0, 5).map(({ created_at, ...rest }) => {
      void created_at;
      return rest;
    }),
    upcomingPayments,
    overdueInvoices,
  };
}

/**
 * Queries real invoice, payment, and customer records for the given business
 * and returns computed dashboard KPIs, chart series, and action lists.
 */
export async function getDashboardData(
  businessId: string,
  now: Date = new Date(),
): Promise<DashboardData> {
  const supabase = await createClient();
  const todayIst = getTodayIstDate(now);

  const [invoices, payments, customers] = await Promise.all([
    fetchAllPaged((from, to) =>
      supabase
        .from("invoices")
        .select(
          "id, invoice_number, customer_id, customer_snapshot, invoice_date, due_date, total_paise, amount_paid_paise, outstanding_paise, status, created_at",
        )
        .eq("business_id", businessId)
        .order("invoice_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load dashboard invoices: ${err.message}`);
    }),
    fetchAllPaged((from, to) =>
      supabase
        .from("payments")
        .select("id, amount_paise, payment_date, status")
        .eq("business_id", businessId)
        .eq("status", "valid")
        .order("payment_date", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load dashboard payments: ${err.message}`);
    }),
    fetchAllPaged((from, to) =>
      supabase
        .from("customers")
        .select("id, name, business_name, archived_at")
        .eq("business_id", businessId)
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load dashboard customers: ${err.message}`);
    }),
  ]);

  return computeDashboardData({
    invoices: invoices as DashboardInvoiceSource[],
    payments: payments as DashboardPaymentSource[],
    customers: customers as DashboardCustomerSource[],
    todayIst,
  });
}
