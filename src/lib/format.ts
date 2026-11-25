function assertSafeIntegerPaise(paise: number): void {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(`Expected safe integer paise, received: ${paise}`);
  }
}

function splitPaiseDigits(paise: number): {
  isNegative: boolean;
  wholeDigits: string;
  fracDigits: string;
} {
  assertSafeIntegerPaise(paise);
  const isNegative = paise < 0;
  const padded = String(Math.abs(paise)).padStart(3, "0");
  return {
    isNegative,
    wholeDigits: padded.slice(0, -2),
    fracDigits: padded.slice(-2),
  };
}

function formatIndianIntegerDigits(digits: string): string {
  if (digits.length <= 3) {
    return digits;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${groupedRest},${lastThree}`;
}

/**
 * Formats an integer paise amount into Indian Rupee currency notation (e.g. ₹1,23,456.78).
 * Uses string/integer digit manipulation only (no floating-point arithmetic).
 */
export function formatINR(paise: number): string {
  const { isNegative, wholeDigits, fracDigits } = splitPaiseDigits(paise);
  const prefix = isNegative ? "-₹" : "₹";
  return `${prefix}${formatIndianIntegerDigits(wholeDigits)}.${fracDigits}`;
}

/**
 * Converts integer paise into a plain two-decimal rupee string suitable for numeric form inputs.
 */
export function paiseToRupeesInput(paise: number): string {
  const { isNegative, wholeDigits, fracDigits } = splitPaiseDigits(paise);
  const sign = isNegative ? "-" : "";
  return `${sign}${wholeDigits}.${fracDigits}`;
}

/**
 * Parses a rupee string or number into integer paise without floating-point arithmetic.
 */
export function rupeesToPaise(input: string | number): number {
  if (typeof input === "number" && !Number.isFinite(input)) {
    throw new RangeError(`Invalid rupee amount: ${input}`);
  }

  const raw = typeof input === "number" ? String(input) : input;
  const cleaned = raw.trim().replace(/₹/g, "").replace(/,/g, "").trim();
  const match = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))$/.exec(cleaned);

  if (!match) {
    throw new RangeError(`Invalid rupee amount: "${input}"`);
  }

  const sign = match[1] === "-" ? -1 : 1;
  const wholeDigits = match[2] ?? "0";
  const fracDigits = match[3] ?? match[4] ?? "";

  const wholePaise = Number(wholeDigits) * 100;
  const fracTwo = Number((fracDigits + "00").slice(0, 2));
  const roundUp = fracDigits.length > 2 && Number(fracDigits[2]) >= 5 ? 1 : 0;
  const absPaise = wholePaise + fracTwo + roundUp;

  if (!Number.isSafeInteger(absPaise)) {
    throw new RangeError(`Rupee amount exceeds safe integer paise range: "${input}"`);
  }

  return absPaise === 0 ? 0 : sign * absPaise;
}

/**
 * Normalizes an Indian phone number to `91XXXXXXXXXX` for WhatsApp `wa.me` links.
 * Preserves explicit international `+` country codes; returns `null` for invalid inputs.
 */
export function normalizeIndianPhone(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) {
    return null;
  }

  const hasPlusPrefix = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");

  if (hasPlusPrefix) {
    if (digits.startsWith("91")) {
      return digits.length === 12 ? digits : null;
    }
    if (digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0")) {
      return digits;
    }
    return null;
  }

  if (digits.length === 10) {
    return `91${digits}`;
  }

  if (digits.length === 11 && digits.startsWith("0")) {
    return `91${digits.slice(1)}`;
  }

  if (digits.length === 12 && digits.startsWith("91")) {
    return digits;
  }

  if (digits.length === 14 && digits.startsWith("0091")) {
    return digits.slice(2);
  }

  return null;
}
