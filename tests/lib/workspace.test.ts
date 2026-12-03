import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Business } from "@/types/database";

const cacheWrapSpy = vi.hoisted(() => ({ calls: 0 }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T): T => {
      cacheWrapSpy.calls += 1;
      return actual.cache(fn);
    },
  };
});

const mockGetUser = vi.fn();
const mockMaybeSingle = vi.fn();
const mockEq = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
const mockSelect = vi.fn(() => ({ eq: mockEq }));
const mockFrom = vi.fn(() => ({ select: mockSelect }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  })),
}));

const mockRedirect = vi.fn((path: string): never => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});

vi.mock("next/navigation", () => ({
  redirect: (path: string) => mockRedirect(path),
}));

import {
  getCurrentBusiness,
  getWorkspaceStatus,
  requireBusiness,
} from "@/lib/workspace";

const SAMPLE_BUSINESS: Business = {
  id: "biz-1",
  owner_id: "user-1",
  business_name: "Sharma Traders",
  owner_name: "Rajesh Sharma",
  email: "owner@sharma.in",
  phone: "919876543210",
  address: "Mumbai",
  state: "Maharashtra",
  pincode: "400001",
  gstin: null,
  logo_url: null,
  currency: "INR",
  invoice_prefix: "INV-2026-",
  next_invoice_seq: 1,
  created_at: "2026-11-26T00:00:00Z",
  updated_at: "2026-11-26T00:00:00Z",
};

describe("workspace helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("wraps loadWorkspaceContext with React.cache for per-request deduplication", () => {
    expect(cacheWrapSpy.calls).toBeGreaterThanOrEqual(1);
  });

  it("getCurrentBusiness returns null when user is unauthenticated", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const business = await getCurrentBusiness();
    expect(business).toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("getCurrentBusiness returns null when authenticated user has no business", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const business = await getCurrentBusiness();
    expect(business).toBeNull();
    expect(mockFrom).toHaveBeenCalledWith("businesses");
    expect(mockEq).toHaveBeenCalledWith("owner_id", "user-1");
  });

  it("getCurrentBusiness returns business row when present", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: SAMPLE_BUSINESS, error: null });

    const business = await getCurrentBusiness();
    expect(business).toEqual(SAMPLE_BUSINESS);
  });

  it("getCurrentBusiness throws on database query error", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mockMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: "connection timeout" },
    });

    await expect(getCurrentBusiness()).rejects.toThrow("Failed to load business workspace");
  });

  it("requireBusiness redirects to /login when unauthenticated", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(requireBusiness()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mockRedirect).toHaveBeenCalledWith("/login");
  });

  it("requireBusiness redirects to /onboarding when no business exists", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(requireBusiness()).rejects.toThrow("NEXT_REDIRECT:/onboarding");
    expect(mockRedirect).toHaveBeenCalledWith("/onboarding");
  });

  it("requireBusiness returns the business when authenticated and onboarded", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: SAMPLE_BUSINESS, error: null });

    const business = await requireBusiness();
    expect(business).toEqual(SAMPLE_BUSINESS);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("getWorkspaceStatus distinguishes unauthenticated vs authenticated-without-business", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    expect(await getWorkspaceStatus()).toEqual({
      isAuthenticated: false,
      business: null,
    });

    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    expect(await getWorkspaceStatus()).toEqual({
      isAuthenticated: true,
      business: null,
    });
  });
});
