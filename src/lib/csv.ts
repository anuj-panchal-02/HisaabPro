const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const CSV_QUOTE_NEEDED_REGEX = /[",\n\r]/;

export type CsvCellValue = string | number | null | undefined;

/**
 * Escapes a single CSV cell per RFC-4180 and neutralizes spreadsheet formula injection.
 * String values starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'`.
 */
export function escapeCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }

  const normalized = FORMULA_PREFIX_REGEX.test(value) ? `'${value}` : value;

  if (CSV_QUOTE_NEEDED_REGEX.test(normalized)) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }

  return normalized;
}

/**
 * Builds an RFC-4180 CSV document with CRLF line endings from headers and rows.
 */
export function buildCsv(
  headers: string[],
  rows: Array<Array<CsvCellValue>>,
): string {
  const headerLine = headers.map((header) => escapeCsvCell(header)).join(",");
  const rowLines = rows.map((row) =>
    row.map((cell) => escapeCsvCell(cell)).join(","),
  );
  return [headerLine, ...rowLines].join("\r\n");
}
