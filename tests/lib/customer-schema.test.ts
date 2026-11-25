import { describe, expect, it } from "vitest";
import {
  customerSchema,
  matchesCustomerSearch,
  normalizeCustomerPayload,
} from "@/lib/schemas/customer";

describe("customerSchema", () => {
  it("accepts minimal valid customer with only name", () => {
    const result = customerSchema.safeParse({
      name: "Anita Verma",
    });

    expect(result.success).toBe(true);
  });

  it("accepts full valid customer with Indian phone, state, PIN, email, and lowercase GSTIN", () => {
    const result = customerSchema.safeParse({
      name: "Rajesh Sharma",
      business_name: "Sharma Traders",
      email: "billing@sharma.in",
      phone: "9876543210",
      billing_address: "42 MG Road, Pune",
      state: "Maharashtra",
      pincode: "411001",
      gstin: "27aabcu9603r1zm",
      notes: "Net 15 preferred",
    });

    expect(result.success).toBe(true);
  });

  it("rejects empty name, invalid phone, invalid email, invalid state, invalid PIN, and invalid GSTIN", () => {
    expect(customerSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(customerSchema.safeParse({ name: "Test", phone: "12345" }).success).toBe(false);
    expect(customerSchema.safeParse({ name: "Test", email: "not-an-email" }).success).toBe(false);
    expect(customerSchema.safeParse({ name: "Test", state: "Atlantis" }).success).toBe(false);
    expect(customerSchema.safeParse({ name: "Test", pincode: "012345" }).success).toBe(false);
    expect(customerSchema.safeParse({ name: "Test", gstin: "INVALID" }).success).toBe(false);
  });

  it("treats blank optional strings as valid", () => {
    const result = customerSchema.safeParse({
      name: "Walk-in Buyer",
      business_name: "",
      email: "",
      phone: "",
      billing_address: "",
      state: "",
      pincode: "",
      gstin: "",
      notes: "",
    });

    expect(result.success).toBe(true);
  });
});

describe("normalizeCustomerPayload", () => {
  it("normalizes Indian phone, uppercases GSTIN, and converts blank optional fields to null", () => {
    const normalized = normalizeCustomerPayload({
      name: "  Rajesh Sharma  ",
      business_name: "  ",
      email: "  billing@sharma.in ",
      phone: "+91 98765 43210",
      billing_address: "",
      state: "Maharashtra",
      pincode: "",
      gstin: "27aabcu9603r1zm",
      notes: "  VIP client ",
    });

    expect(normalized).toEqual({
      name: "Rajesh Sharma",
      business_name: null,
      email: "billing@sharma.in",
      phone: "919876543210",
      billing_address: null,
      state: "Maharashtra",
      pincode: null,
      gstin: "27AABCU9603R1ZM",
      notes: "VIP client",
    });
  });
});

describe("matchesCustomerSearch", () => {
  const customer = {
    name: "Rajesh Sharma",
    business_name: "Sharma Traders Pvt Ltd",
    phone: "919876543210",
    email: "billing@sharma.in",
  };

  it("matches case-insensitively across name, business_name, phone, and email", () => {
    expect(matchesCustomerSearch(customer, "")).toBe(true);
    expect(matchesCustomerSearch(customer, "rajesh")).toBe(true);
    expect(matchesCustomerSearch(customer, "TRADERS")).toBe(true);
    expect(matchesCustomerSearch(customer, "987654")).toBe(true);
    expect(matchesCustomerSearch(customer, "billing@sharma")).toBe(true);
    expect(matchesCustomerSearch(customer, "nonexistent")).toBe(false);
  });
});
