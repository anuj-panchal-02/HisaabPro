import type { TaxType } from "@/types/database";

export type LineItemInput = {
  quantity: number;
  unitPricePaise: number;
  discountPaise: number;
  taxRateBps: number;
};

export type LineItemCalculation = {
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxRateBps: number;
  taxPaise: number;
  lineTotalPaise: number;
};

export type InvoiceTotalsCalculation = {
  items: LineItemCalculation[];
  subtotalPaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  discountPaise: number;
  additionalChargesPaise: number;
  totalPaise: number;
};

const MAX_TAX_RATE_BPS = 10_000;

function assertNonNegativeSafeInteger(value: number, fieldName: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(
      `${fieldName} must be a non-negative safe integer, received: ${value}`
    );
  }
}

function toSafeNumber(value: bigint, fieldName: string): number {
  const num = Number(value);
  if (!Number.isSafeInteger(num)) {
    throw new RangeError(`${fieldName} exceeds safe integer paise range`);
  }
  return num;
}

function roundHalfUpProductRatio(
  left: number,
  right: number,
  denominator: number,
  fieldName: string
): number {
  const numerator = BigInt(left) * BigInt(right);
  const half = BigInt(denominator / 2);
  const rounded = (numerator + half) / BigInt(denominator);
  return toSafeNumber(rounded, fieldName);
}

/**
 * Scales a quantity (up to 3 decimal places) into integer milli-units
 * and multiplies by unitPricePaise with integer half-up rounding.
 */
export function computeLineSubtotalPaise(
  quantity: number,
  unitPricePaise: number
): number {
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new RangeError(
      `quantity must be a non-negative finite number, received: ${quantity}`
    );
  }
  assertNonNegativeSafeInteger(unitPricePaise, "unitPricePaise");

  const quantityMilli = Math.round(quantity * 1000);
  if (!Number.isSafeInteger(quantityMilli)) {
    throw new RangeError(`quantity exceeds safe integer range: ${quantity}`);
  }

  return roundHalfUpProductRatio(
    quantityMilli,
    unitPricePaise,
    1000,
    "subtotalPaise"
  );
}

function splitGstTax(
  taxPaise: number,
  taxType: TaxType
): { cgstPaise: number; sgstPaise: number; igstPaise: number } {
  if (taxType === "cgst_sgst") {
    const cgstPaise = Math.floor(taxPaise / 2);
    const sgstPaise = taxPaise - cgstPaise;
    return { cgstPaise, sgstPaise, igstPaise: 0 };
  }

  if (taxType === "igst") {
    return { cgstPaise: 0, sgstPaise: 0, igstPaise: taxPaise };
  }

  return { cgstPaise: 0, sgstPaise: 0, igstPaise: 0 };
}

/**
 * Calculates integer-paise subtotal, taxable amount, GST tax, and line total
 * for a single invoice line item.
 */
export function calculateLineItem(
  input: LineItemInput,
  taxType: TaxType
): LineItemCalculation {
  const subtotalPaise = computeLineSubtotalPaise(
    input.quantity,
    input.unitPricePaise
  );
  assertNonNegativeSafeInteger(input.discountPaise, "discountPaise");
  assertNonNegativeSafeInteger(input.taxRateBps, "taxRateBps");

  if (input.taxRateBps > MAX_TAX_RATE_BPS) {
    throw new RangeError(
      `taxRateBps cannot exceed ${MAX_TAX_RATE_BPS}, received: ${input.taxRateBps}`
    );
  }

  if (input.discountPaise > subtotalPaise) {
    throw new RangeError(
      `discountPaise (${input.discountPaise}) cannot exceed line subtotal (${subtotalPaise})`
    );
  }

  const taxablePaise = subtotalPaise - input.discountPaise;
  const taxPaise =
    taxType === "none"
      ? 0
      : roundHalfUpProductRatio(
          taxablePaise,
          input.taxRateBps,
          MAX_TAX_RATE_BPS,
          "taxPaise"
        );
  const lineTotalPaise = taxablePaise + taxPaise;

  if (!Number.isSafeInteger(lineTotalPaise)) {
    throw new RangeError("lineTotalPaise exceeds safe integer paise range");
  }

  return {
    subtotalPaise,
    discountPaise: input.discountPaise,
    taxablePaise,
    taxRateBps: input.taxRateBps,
    taxPaise,
    lineTotalPaise,
  };
}

/**
 * Calculates full invoice totals in integer paise.
 * Overall discount and additional charges apply post-tax.
 */
export function calculateInvoiceTotals(
  items: LineItemInput[],
  taxType: TaxType,
  overallDiscountPaise = 0,
  additionalChargesPaise = 0
): InvoiceTotalsCalculation {
  assertNonNegativeSafeInteger(overallDiscountPaise, "overallDiscountPaise");
  assertNonNegativeSafeInteger(
    additionalChargesPaise,
    "additionalChargesPaise"
  );

  const calculatedItems = items.map((item) => calculateLineItem(item, taxType));

  let subtotalPaise = 0;
  let taxPaise = 0;

  for (const item of calculatedItems) {
    subtotalPaise += item.taxablePaise;
    taxPaise += item.taxPaise;
  }

  if (!Number.isSafeInteger(subtotalPaise) || !Number.isSafeInteger(taxPaise)) {
    throw new RangeError("Invoice subtotal or tax exceeds safe integer range");
  }

  const preDiscountTotal = subtotalPaise + taxPaise;
  if (overallDiscountPaise > preDiscountTotal) {
    throw new RangeError(
      `overallDiscountPaise (${overallDiscountPaise}) cannot exceed subtotal + tax (${preDiscountTotal})`
    );
  }

  const { cgstPaise, sgstPaise, igstPaise } = splitGstTax(taxPaise, taxType);
  const totalPaise =
    preDiscountTotal - overallDiscountPaise + additionalChargesPaise;

  if (!Number.isSafeInteger(totalPaise)) {
    throw new RangeError("Invoice totalPaise exceeds safe integer range");
  }

  return {
    items: calculatedItems,
    subtotalPaise,
    taxPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    discountPaise: overallDiscountPaise,
    additionalChargesPaise,
    totalPaise,
  };
}
