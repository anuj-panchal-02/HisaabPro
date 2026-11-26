import { describe, expect, it, vi } from "vitest";
import { fetchAllPaged } from "@/lib/supabase/paginate";

describe("fetchAllPaged", () => {
  it("returns rows in a single call when fewer than pageSize rows exist", async () => {
    const fetchPage = vi.fn().mockResolvedValue({
      data: [{ id: "1" }, { id: "2" }],
      error: null,
    });

    const result = await fetchAllPaged(fetchPage, 5);

    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith(0, 4);
    expect(result).toEqual([{ id: "1" }, { id: "2" }]);
  });

  it("handles empty results and null data gracefully", async () => {
    const emptyFetch = vi.fn().mockResolvedValue({ data: [], error: null });
    await expect(fetchAllPaged(emptyFetch, 10)).resolves.toEqual([]);
    expect(emptyFetch).toHaveBeenCalledTimes(1);

    const nullFetch = vi.fn().mockResolvedValue({ data: null, error: null });
    await expect(fetchAllPaged(nullFetch, 10)).resolves.toEqual([]);
    expect(nullFetch).toHaveBeenCalledTimes(1);
  });

  it("fetches one extra boundary page when result length equals pageSize", async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({
        data: [{ id: "1" }, { id: "2" }, { id: "3" }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [],
        error: null,
      });

    const result = await fetchAllPaged(fetchPage, 3);

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 0, 2);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 3, 5);
    expect(result).toEqual([{ id: "1" }, { id: "2" }, { id: "3" }]);
  });

  it("concatenates multiple pages until a partial page is returned", async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({
        data: [{ id: "1" }, { id: "2" }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ id: "3" }, { id: "4" }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ id: "5" }],
        error: null,
      });

    const result = await fetchAllPaged(fetchPage, 2);

    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 0, 1);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 2, 3);
    expect(fetchPage).toHaveBeenNthCalledWith(3, 4, 5);
    expect(result).toEqual([
      { id: "1" },
      { id: "2" },
      { id: "3" },
      { id: "4" },
      { id: "5" },
    ]);
  });

  it("propagates query errors immediately without requesting further pages", async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({
        data: [{ id: "1" }, { id: "2" }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: "connection timeout" },
      });

    await expect(fetchAllPaged(fetchPage, 2)).rejects.toThrow(
      "connection timeout",
    );
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("rejects non-positive page sizes", async () => {
    const fetchPage = vi.fn();

    await expect(fetchAllPaged(fetchPage, 0)).rejects.toThrow(
      /positive integer/i,
    );
    await expect(fetchAllPaged(fetchPage, -5)).rejects.toThrow(
      /positive integer/i,
    );
    expect(fetchPage).not.toHaveBeenCalled();
  });
});
