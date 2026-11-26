import { describe, expect, it } from "vitest";
import { buildCsv, escapeCsvCell } from "@/lib/csv";

describe("escapeCsvCell", () => {
  it("returns empty string for null and undefined", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("leaves plain strings and numbers unquoted", () => {
    expect(escapeCsvCell("INV-2026-0001")).toBe("INV-2026-0001");
    expect(escapeCsvCell(1180)).toBe("1180");
    expect(escapeCsvCell(0)).toBe("0");
    expect(escapeCsvCell(-123.45)).toBe("-123.45");
  });

  it("applies RFC-4180 quoting for commas, quotes, and newlines", () => {
    expect(escapeCsvCell("Sharma, Traders")).toBe('"Sharma, Traders"');
    expect(escapeCsvCell('He said "Paid"')).toBe('"He said ""Paid"""');
    expect(escapeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
    expect(escapeCsvCell("Line 1\r\nLine 2")).toBe('"Line 1\r\nLine 2"');
  });

  it("neutralizes formula-injection prefixes on strings", () => {
    expect(escapeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-1+1")).toBe("'-1+1");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(escapeCsvCell("\r=1+1")).toBe('"\'\r=1+1"');
  });

  it("neutralizes formula injection and still applies RFC-4180 quoting when needed", () => {
    expect(escapeCsvCell('=HYPERLINK("http://evil.com","click")')).toBe(
      `"'=HYPERLINK(""http://evil.com"",""click"")"`,
    );
  });
});

describe("buildCsv", () => {
  it("formats headers and rows with CRLF line endings and safe cell escaping", () => {
    const csv = buildCsv(
      ["Invoice #", "Customer", "Amount (INR)", "Notes"],
      [
        ["INV-2026-0001", "Sharma, Traders", "1180.00", "=CMD()"],
        ["INV-2026-0002", 'A "B" Co', -50, null],
      ],
    );

    expect(csv).toBe(
      [
        "Invoice #,Customer,Amount (INR),Notes",
        'INV-2026-0001,"Sharma, Traders",1180.00,\'=CMD()',
        'INV-2026-0002,"A ""B"" Co",-50,',
      ].join("\r\n"),
    );
  });

  it("escapes formula-like headers as well", () => {
    const csv = buildCsv(["=Header", "Normal"], []);
    expect(csv).toBe("'=Header,Normal");
  });
});
