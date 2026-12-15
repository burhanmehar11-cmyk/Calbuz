export type ImportedService = { name: string; description: string; durationMinutes: number };

// Accept quoted fields, escaped quotes and embedded line breaks in CSV exports.
function records(text: string) {
  const rows: string[][] = [];
  let field = "",
    quoted = false,
    cells: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      cells.push(field.trim());
      field = "";
      if (c === "\n") {
        rows.push(cells);
        cells = [];
      }
    } else field += c;
  }
  if (quoted) throw Error("Unclosed quote in the CSV.");
  const [headers, ...lines] = rows;
  return lines
    .filter((row) => row.some(Boolean))
    .map((row) => Object.fromEntries(headers.map((h, i) => [h.toLowerCase().replace(/\s+/g, "_"), row[i]])));
}

export function parseServices(raw: string): ImportedService[] {
  const text = raw.trim();
  if (text.length > 500000) throw Error("Choose a smaller file.");
  let rows: unknown;
  if (text.startsWith("[") || text.startsWith("{")) {
    const data = JSON.parse(text);
    rows = Array.isArray(data) ? data : (data?.collection ?? data?.data ?? data?.booking_types);
  } else rows = records(text + "\n");
  if (!Array.isArray(rows) || !rows.length || rows.length > 100)
    throw Error("Import between 1 and 100 services at a time.");
  return rows.map((r, i) => {
    const name = String(r?.name ?? r?.title ?? r?.event_type_name ?? r?.booking_type ?? "").trim();
    const durationMinutes = Number(r?.duration ?? r?.duration_minutes ?? r?.durationMinutes ?? r?.length);
    const description = String(r?.description_plain ?? r?.description ?? "")
      .replace(/<[^>]*>/g, "")
      .trim()
      .slice(0, 1000);
    if (
      name.length < 2 ||
      name.length > 80 ||
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 5 ||
      durationMinutes > 720
    ) {
      throw Error(`Row ${i + 1} needs a name (2–80 characters) and duration in minutes (5–720).`);
    }
    return { name, durationMinutes, description };
  });
}
