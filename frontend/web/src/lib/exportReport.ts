export type ExportFormat = "json" | "csv" | "pdf";

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadJson(filename: string, value: unknown) {
  downloadBlob(
    filename,
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
}

export function toCsv(rows: Record<string, unknown>[]) {
  const keys = Array.from(
    rows.reduce((set, row) => {
      Object.keys(row).forEach((key) => set.add(key));
      return set;
    }, new Set<string>()),
  );
  const escape = (value: unknown) => {
    const text =
      value == null
        ? ""
        : typeof value === "string"
          ? value
          : JSON.stringify(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [
    keys.map(escape).join(","),
    ...rows.map((row) => keys.map((key) => escape(row[key])).join(",")),
  ].join("\n");
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  downloadBlob(
    filename,
    new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }),
  );
}

function pdfEscape(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

export function toPdf(title: string, lines: string[]) {
  const wrapped = [title, "", ...lines].flatMap((line) => {
    const text = line || " ";
    const chunks: string[] = [];
    for (let index = 0; index < text.length; index += 92) {
      chunks.push(text.slice(index, index + 92));
    }
    return chunks.length ? chunks : [" "];
  });
  const commands = [
    "BT",
    "/F1 11 Tf",
    "50 760 Td",
    "14 TL",
    ...wrapped.map((line) => `(${pdfEscape(line)}) Tj T*`),
    "ET",
  ].join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    `4 0 obj << /Length ${commands.length} >> stream\n${commands}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
  ];
  let offset = 9;
  const offsets = [0];
  const body = objects
    .map((object) => {
      offsets.push(offset);
      offset += object.length + 1;
      return object;
    })
    .join("\n");
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets
      .slice(1)
      .map((value) => `${String(value).padStart(10, "0")} 00000 n `),
  ].join("\n");
  return `%PDF-1.4\n${body}\n${xref}\ntrailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF`;
}

export function downloadPdf(filename: string, title: string, lines: string[]) {
  downloadBlob(
    filename,
    new Blob([toPdf(title, lines)], { type: "application/pdf" }),
  );
}
