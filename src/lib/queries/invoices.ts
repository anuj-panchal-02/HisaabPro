import { z } from "zod";
import { deriveEffectiveStatus, getTodayIstDate } from "@/lib/billing/status";
import { fetchAllPaged } from "@/lib/supabase/paginate";
import { createClient } from "@/lib/supabase/server";
import type {
  BusinessSettingsRow,
  Customer,
  EffectiveInvoiceStatus,
  InvoiceItemRow,
  InvoiceRow,
  PaymentRow,
  ReminderLogRow,
} from "@/types/database";

export type InvoiceStatusFilter = "all" | EffectiveInvoiceStatus;

export interface InvoiceListFilter {
  status?: InvoiceStatusFilter;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface InvoiceListItem {
  id: string;
  invoice_number: string | null;
  reference_number: string | null;
  invoice_date: string;
  due_date: string;
  total_paise: number;
  amount_paid_paise: number;
  outstanding_paise: number;
  status: InvoiceRow["status"];
  effective_status: EffectiveInvoiceStatus;
  customer_id: string | null;
  customer_name: string | null;
  customer_business_name: string | null;
  created_at: string;
}

export type InvoiceStatusCounts = Record<InvoiceStatusFilter, number>;

export interface InvoiceListResult {
  items: InvoiceListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  statusCounts: InvoiceStatusCounts;
  todayIst: string;
}

export interface InvoiceDetailData {
  invoice: InvoiceRow;
  effective_status: EffectiveInvoiceStatus;
  items: InvoiceItemRow[];
  customer: Customer | null;
  payments: PaymentRow[];
  reminder_logs: ReminderLogRow[];
  settings: BusinessSettingsRow | null;
  todayIst: string;
}

export interface InvoiceBuilderContext {
  customers: Customer[];
  settings: BusinessSettingsRow | null;
}

type InvoiceQueryRow = InvoiceRow & {
  customers: {
    id: string;
    name: string;
    business_name: string | null;
  } | null;
};

const DEFAULT_PAGE_SIZE = 15;
const uuidSchema = z.string().uuid();

function createEmptyStatusCounts(): InvoiceStatusCounts {
  return {
    all: 0,
    draft: 0,
    sent: 0,
    partially_paid: 0,
    paid: 0,
    overdue: 0,
    cancelled: 0,
  };
}

/**
 * Pure filter, status-count aggregation, and pagination helper for invoice lists.
 */
export function filterAndPaginateInvoices(
  rows: InvoiceListItem[],
  filter: InvoiceListFilter = {},
): Omit<InvoiceListResult, "todayIst"> {
  const status = filter.status ?? "all";
  const search = filter.search?.trim().toLowerCase() ?? "";
  const pageSize = Math.max(1, filter.pageSize ?? DEFAULT_PAGE_SIZE);

  const searchFiltered = search
    ? rows.filter((row) => {
        const haystack = [
          row.invoice_number ?? "",
          row.reference_number ?? "",
          row.customer_name ?? "",
          row.customer_business_name ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(search);
      })
    : rows;

  const statusCounts = createEmptyStatusCounts();
  for (const row of searchFiltered) {
    statusCounts.all += 1;
    statusCounts[row.effective_status] += 1;
  }

  const statusFiltered =
    status === "all"
      ? searchFiltered
      : searchFiltered.filter((row) => row.effective_status === status);

  const totalCount = statusFiltered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const requestedPage = Math.max(1, filter.page ?? 1);
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * pageSize;

  return {
    items: statusFiltered.slice(start, start + pageSize),
    totalCount,
    page,
    pageSize,
    totalPages,
    statusCounts,
  };
}

/**
 * Fetches all invoices for a business, derives IST effective statuses,
 * and applies search, status tab filtering, and pagination.
 */
export async function listInvoices(
  businessId: string,
  filter: InvoiceListFilter = {},
): Promise<InvoiceListResult> {
  const supabase = await createClient();
  const todayIst = getTodayIstDate();

  const data = await fetchAllPaged((from, to) =>
    supabase
      .from("invoices")
      .select("*, customers(id, name, business_name)")
      .eq("business_id", businessId)
      .order("invoice_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  ).catch((err: Error) => {
    throw new Error(`Failed to load invoices: ${err.message}`);
  });

  const rows = data as InvoiceQueryRow[];
  const mapped: InvoiceListItem[] = rows.map((row) => ({
    id: row.id,
    invoice_number: row.invoice_number,
    reference_number: row.reference_number,
    invoice_date: row.invoice_date,
    due_date: row.due_date,
    total_paise: row.total_paise,
    amount_paid_paise: row.amount_paid_paise,
    outstanding_paise: row.outstanding_paise,
    status: row.status,
    effective_status: deriveEffectiveStatus(row, todayIst),
    customer_id: row.customer_id,
    customer_name:
      row.customer_snapshot?.name ?? row.customers?.name ?? null,
    customer_business_name:
      row.customer_snapshot?.business_name ??
      row.customers?.business_name ??
      null,
    created_at: row.created_at,
  }));

  return {
    ...filterAndPaginateInvoices(mapped, filter),
    todayIst,
  };
}

/**
 * Loads a single invoice with its line items, customer, payments, and business settings.
 */
export async function getInvoiceDetail(
  businessId: string,
  invoiceId: string,
): Promise<InvoiceDetailData | null> {
  if (!uuidSchema.safeParse(invoiceId).success) {
    return null;
  }

  const supabase = await createClient();
  const todayIst = getTodayIstDate();

  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .eq("business_id", businessId)
    .maybeSingle();

  if (invoiceError) {
    throw new Error(`Failed to load invoice: ${invoiceError.message}`);
  }

  if (!invoice) {
    return null;
  }

  const [
    itemsResult,
    paymentsResult,
    reminderLogsResult,
    settingsResult,
    customerResult,
  ] = await Promise.all([
    supabase
      .from("invoice_items")
      .select("*")
      .eq("invoice_id", invoice.id)
      .order("sort_order", { ascending: true }),
    supabase
      .from("payments")
      .select("*")
      .eq("invoice_id", invoice.id)
      .eq("business_id", businessId)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("reminder_logs")
      .select("*")
      .eq("invoice_id", invoice.id)
      .eq("business_id", businessId)
      .order("initiated_at", { ascending: false }),
    supabase
      .from("business_settings")
      .select("*")
      .eq("business_id", businessId)
      .maybeSingle(),
    invoice.customer_id
      ? supabase
          .from("customers")
          .select("*")
          .eq("id", invoice.customer_id)
          .eq("business_id", businessId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (itemsResult.error) {
    throw new Error(`Failed to load invoice items: ${itemsResult.error.message}`);
  }
  if (paymentsResult.error) {
    throw new Error(`Failed to load payments: ${paymentsResult.error.message}`);
  }
  if (reminderLogsResult.error) {
    throw new Error(
      `Failed to load reminder logs: ${reminderLogsResult.error.message}`,
    );
  }
  if (settingsResult.error) {
    throw new Error(
      `Failed to load business settings: ${settingsResult.error.message}`,
    );
  }
  if (customerResult.error) {
    throw new Error(`Failed to load customer: ${customerResult.error.message}`);
  }

  return {
    invoice,
    effective_status: deriveEffectiveStatus(invoice, todayIst),
    items: itemsResult.data ?? [],
    customer: customerResult.data ?? null,
    payments: paymentsResult.data ?? [],
    reminder_logs: reminderLogsResult.data ?? [],
    settings: settingsResult.data ?? null,
    todayIst,
  };
}

/**
 * Loads active customers and business settings for the Invoice Builder.
 */
export async function getInvoiceBuilderContext(
  businessId: string,
): Promise<InvoiceBuilderContext> {
  const supabase = await createClient();

  const [customers, settingsResult] = await Promise.all([
    fetchAllPaged((from, to) =>
      supabase
        .from("customers")
        .select("*")
        .eq("business_id", businessId)
        .is("archived_at", null)
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ).catch((err: Error) => {
      throw new Error(`Failed to load customers: ${err.message}`);
    }),
    supabase
      .from("business_settings")
      .select("*")
      .eq("business_id", businessId)
      .maybeSingle(),
  ]);

  if (settingsResult.error) {
    throw new Error(
      `Failed to load business settings: ${settingsResult.error.message}`,
    );
  }

  return {
    customers,
    settings: settingsResult.data ?? null,
  };
}
