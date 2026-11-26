export const DEFAULT_SUPABASE_PAGE_SIZE = 1000;

export type PagedQueryResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

/**
 * Fetches all rows across Supabase PostgREST's 1,000-row range cap by paging
 * sequentially until a page returns fewer than `pageSize` rows.
 *
 * Callers must supply a deterministic `.order(...)` (with a unique tie-breaker
 * such as `.order("id", { ascending: true })`) so range offsets stay stable.
 */
export async function fetchAllPaged<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedQueryResult<T>>,
  pageSize: number = DEFAULT_SUPABASE_PAGE_SIZE,
): Promise<T[]> {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("pageSize must be a positive integer");
  }

  const all: T[] = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);

    if (error) {
      throw new Error(error.message);
    }

    const rows = data ?? [];
    all.push(...rows);

    if (rows.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  return all;
}
