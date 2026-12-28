type Cell = string | number | null | undefined;

/** Quotes a cell. Cells that start like a formula are prefixed, so spreadsheets don't run them. */
function cell(v: Cell) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows as a CSV file to download. The mark in front tells spreadsheets that it's UTF-8. */
export const csvFile = (rows: Cell[][], name: string) =>
  new Response("\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
