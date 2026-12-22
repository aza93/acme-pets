/**
 * The page asked for, brought back to one that exists. A list gets shorter
 * while its last page stays open in a tab, and that page then read "No report
 * matches these filters".
 */
export function pageWithin(asked: string | undefined, total: number, pageSize: number): { page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number.parseInt(asked ?? '1', 10) || 1));
  return { page, totalPages };
}
