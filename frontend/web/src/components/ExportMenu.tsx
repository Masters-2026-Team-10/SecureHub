import { Download } from "lucide-react";
import { IconAction } from "./IconAction";
import type { ExportFormat } from "../lib/exportReport";

export function ExportMenu({
  format,
  exporting = false,
  label = "Export",
  onFormat,
  onExport,
}: {
  format: ExportFormat;
  exporting?: boolean;
  label?: string;
  onFormat: (format: ExportFormat) => void;
  onExport: () => void;
}) {
  return (
    <div className="export-menu">
      <select
        aria-label="Export format"
        value={format}
        onChange={(event) => onFormat(event.target.value as ExportFormat)}
      >
        <option value="json">JSON</option>
        <option value="csv">CSV</option>
        <option value="pdf">PDF</option>
      </select>
      <IconAction
        label={exporting ? "Preparing export" : label}
        disabled={exporting}
        onClick={onExport}
      >
        <Download size={18} />
      </IconAction>
    </div>
  );
}
