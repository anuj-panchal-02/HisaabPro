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

const ONES_WORDS = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS_WORDS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitsToWords(value: number): string {
  if (value === 0) return "";
  if (value < 20) return ONES_WORDS[value];
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return ones > 0 ? `${TENS_WORDS[tens]} ${ONES_WORDS[ones]}` : TENS_WORDS[tens];
}

function threeDigitsToWords(value: number): string {
  if (value === 0) return "";
  const hundreds = Math.floor(value / 100);
  const rem = value % 100;
  const parts: string[] = [];
  if (hundreds > 0) parts.push(`${ONES_WORDS[hundreds]} Hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(" ");
}

function integerToIndianWords(whole: number): string {
  if (whole === 0) {
    return "Zero";
  }

  const parts: string[] = [];
  const crores = Math.floor(whole / 10_000_000);
  const remAfterCrore = whole % 10_000_000;
  const lakhs = Math.floor(remAfterCrore / 100_000);
  const remAfterLakh = remAfterCrore % 100_000;
  const thousands = Math.floor(remAfterLakh / 1_000);
  const lastThree = remAfterLakh % 1_000;

  if (crores > 0) {
    parts.push(`${integerToIndianWords(crores)} Crore`);
  }
  if (lakhs > 0) {
    parts.push(`${twoDigitsToWords(lakhs)} Lakh`);
  }
  if (thousands > 0) {
    parts.push(`${twoDigitsToWords(thousands)} Thousand`);
  }
  if (lastThree > 0) {
    parts.push(threeDigitsToWords(lastThree));
  }

  return parts.join(" ");
}

/**
 * Formats integer paise into standard Indian Rupee invoice wording
 * (e.g. "Rupees Twenty Three Thousand Six Hundred Only").
 */
export function formatINRWords(paise: number): string {
  assertSafeIntegerPaise(paise);
  const isNegative = paise < 0;
  const absPaise = Math.abs(paise);
  const rupees = Math.floor(absPaise / 100);
  const remPaise = absPaise % 100;

  const prefix = isNegative ? "Minus Rupees " : "Rupees ";
  const rupeeText = integerToIndianWords(rupees);
  if (remPaise > 0) {
    return `${prefix}${rupeeText} and ${twoDigitsToWords(remPaise)} Paise Only`;
  }
  return `${prefix}${rupeeText} Only`;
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

/**
 * Normalizes a single- or multi-line address for display by collapsing
 * extra horizontal whitespace, removing stray space before commas/periods,
 * and returning `null` when empty.
 */
export function normalizeDisplayAddress(
  address: string | null | undefined,
): string | null {
  if (!address) {
    return null;
  }

  const normalizedLines = address
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/[ \t]+/g, " ")
        .replace(/ +([,.])/g, "$1")
        .trim(),
    )
    .filter((line) => line.length > 0);

  if (normalizedLines.length === 0) {
    return null;
  }

  return normalizedLines.join("\n");
}
