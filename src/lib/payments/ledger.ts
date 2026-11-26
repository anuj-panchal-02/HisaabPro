import type {
  EffectiveInvoiceStatus,
  PaymentMethod,
  PaymentRow,
  PaymentStatus,
} from "@/types/database";

export interface PaymentLedgerItem extends PaymentRow {
  invoice_number: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_business_name: string | null;
}

export interface PaymentSummary {
  totalCollectedPaise: number;
  validCount: number;
  reversedCount: number;
  totalReversedPaise: number;
}

export interface PaymentLedgerFilter {
  status?: "all" | PaymentStatus;
  method?: "all" | PaymentMethod;
  search?: string;
}

export interface PayableInvoiceOption {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string;
  total_paise: number;
  outstanding_paise: number;
  effective_status: EffectiveInvoiceStatus;
  customer_name: string;
}

/**
 * Computes KPI summary totals for the Payments Ledger using integer paise only.
 * Reversed payments are excluded from `totalCollectedPaise`.
 */
export function computePaymentSummary(
  payments: PaymentLedgerItem[],
): PaymentSummary {
  let totalCollectedPaise = 0;
  let validCount = 0;
  let reversedCount = 0;
  let totalReversedPaise = 0;

  for (const payment of payments) {
    if (payment.status === "valid") {
      totalCollectedPaise += payment.amount_paise;
      validCount += 1;
    } else {
      totalReversedPaise += payment.amount_paise;
      reversedCount += 1;
    }
  }

  return {
    totalCollectedPaise,
    validCount,
    reversedCount,
    totalReversedPaise,
  };
}

/**
 * Filters payment ledger items by status, payment method, and free-text query.
 */
export function filterPayments(
  payments: PaymentLedgerItem[],
  filter: PaymentLedgerFilter = {},
): PaymentLedgerItem[] {
  const status = filter.status ?? "all";
  const method = filter.method ?? "all";
  const search = filter.search?.trim().toLowerCase() ?? "";

  return payments.filter((payment) => {
    if (status !== "all" && payment.status !== status) {
      return false;
    }
    if (method !== "all" && payment.payment_method !== method) {
      return false;
    }
    if (!search) {
      return true;
    }

    const haystack = [
      payment.invoice_number ?? "",
      payment.customer_name ?? "",
      payment.customer_business_name ?? "",
      payment.transaction_reference ?? "",
      payment.notes ?? "",
      payment.reversal_reason ?? "",
    ]
      .join(" ")
      .toLowerCase();

    return haystack.includes(search);
  });
}
