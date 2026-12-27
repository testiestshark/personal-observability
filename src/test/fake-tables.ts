/**
 * Stands in for the request's Supabase client: it holds rows and answers the few query steps
 * the private server functions use.
 */
type Row = Record<string, unknown>;

function query(rows: Row[]) {
  return {
    select: () => query(rows),
    eq: (column: string, value: unknown) => query(rows.filter((row) => row[column] === value)),
    // Stable, so rows that tie keep their stored order.
    order: (column: string, { ascending = true }: { ascending?: boolean } = {}) =>
      query(
        [...rows].sort(
          (a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1),
        ),
      ),
    limit: (count: number) => query(rows.slice(0, count)),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
  };
}

export const OWNER_ID = "owner-id";

/** The rows each table holds. Empty it between tests with `clearTables`. */
export const tables: Record<string, Row[]> = {};

export function clearTables() {
  for (const table of Object.keys(tables)) delete tables[table];
}

export const createSupabaseRequestClient = () => ({
  auth: { getUser: async () => ({ data: { user: { id: OWNER_ID } }, error: null }) },
  from: (table: string) => query(tables[table] ?? []),
});
