import { describe, expect, it } from "vitest";
import {
  buildInvoiceShareMessage,
  buildReminderMessage,
  buildWhatsAppUrl,
} from "@/lib/whatsapp/templates";

const BASE_SHARE_INPUT = {
  customerName: "Rohan Sharma",
  businessName: "Mehta Digital",
  invoiceNumber: "INV-2026-0042",
  totalPaise: 11_800_000, // ₹1,18,000.00
  dueDateLabel: "15 Dec 2026",
  shareUrl: "https://hisaabpro.in/i/abc123token",
};

describe("buildInvoiceShareMessage", () => {
  it("builds a WhatsApp-ready invoice share message with INR amount, due date, and public share link", () => {
    const message = buildInvoiceShareMessage(BASE_SHARE_INPUT);

    expect(message).toContain("Rohan Sharma");
    expect(message).toContain("Mehta Digital");
    expect(message).toContain("INV-2026-0042");
    expect(message).toContain("₹1,18,000.00");
    expect(message).toContain("15 Dec 2026");
    expect(message).toContain("https://hisaabpro.in/i/abc123token");
  });

  it("falls back gracefully when customerName is blank", () => {
    const message = buildInvoiceShareMessage({
      ...BASE_SHARE_INPUT,
      customerName: "   ",
    });

    expect(message).toContain("Hi Customer,");
    expect(message).toContain("INV-2026-0042");
  });
});

describe("buildReminderMessage", () => {
  it("builds distinct messages for all 4 reminder templates with outstanding balance and share URL", () => {
    const templates = [
      "gentle",
      "due_today",
      "overdue",
      "final_notice",
    ] as const;

    const outputs = templates.map((template) =>
      buildReminderMessage({
        template,
        customerName: "Priya Nair",
        businessName: "Mehta Digital",
        invoiceNumber: "INV-2026-0042",
        totalPaise: 11_800_000,
        outstandingPaise: 5_900_000, // ₹59,000.00
        dueDateLabel: "15 Dec 2026",
        shareUrl: "https://hisaabpro.in/i/abc123token",
      }),
    );

    // Every template must include core invoice & balance context
    for (const msg of outputs) {
      expect(msg).toContain("Priya Nair");
      expect(msg).toContain("Mehta Digital");
      expect(msg).toContain("INV-2026-0042");
      expect(msg).toContain("₹59,000.00");
      expect(msg).toContain("₹1,18,000.00");
      expect(msg).toContain("15 Dec 2026");
      expect(msg).toContain("https://hisaabpro.in/i/abc123token");
    }

    // All 4 templates must be distinct
    expect(new Set(outputs).size).toBe(4);

    // Template-specific tone checks
    expect(outputs[0]).toMatch(/gentle|upcoming|due on/i);
    expect(outputs[1]).toMatch(/due today/i);
    expect(outputs[2]).toMatch(/overdue/i);
    expect(outputs[3]).toMatch(/follow-up|pending/i);
  });

  it("does not duplicate invoice total when outstanding equals total", () => {
    const msg = buildReminderMessage({
      template: "gentle",
      customerName: "Priya Nair",
      businessName: "Mehta Digital",
      invoiceNumber: "INV-2026-0042",
      totalPaise: 5_900_000,
      outstandingPaise: 5_900_000,
      dueDateLabel: "15 Dec 2026",
      shareUrl: "https://hisaabpro.in/i/abc123token",
    });

    expect(msg).toContain("₹59,000.00");
    expect(msg).not.toContain("Invoice Total");
  });
});

describe("buildWhatsAppUrl", () => {
  it("normalizes Indian phone numbers and encodes the message into a wa.me URL", () => {
    const url = buildWhatsAppUrl(
      "9876543210",
      "Hi Rohan,\nBalance: ₹1,180.00 & link",
    );

    expect(url).toBe(
      `https://wa.me/919876543210?text=${encodeURIComponent(
        "Hi Rohan,\nBalance: ₹1,180.00 & link",
      )}`,
    );
  });

  it("handles +91 formatted numbers and international numbers", () => {
    expect(buildWhatsAppUrl("+91 98765-43210", "Hello")).toBe(
      "https://wa.me/919876543210?text=Hello",
    );
    expect(buildWhatsAppUrl("+1 415 555 1234", "Hello")).toBe(
      "https://wa.me/14155551234?text=Hello",
    );
  });

  it("returns null when phone is missing or invalid", () => {
    expect(buildWhatsAppUrl(null, "Hello")).toBeNull();
    expect(buildWhatsAppUrl(undefined, "Hello")).toBeNull();
    expect(buildWhatsAppUrl("   ", "Hello")).toBeNull();
    expect(buildWhatsAppUrl("12345", "Hello")).toBeNull();
    expect(buildWhatsAppUrl("not-a-phone", "Hello")).toBeNull();
  });
});
