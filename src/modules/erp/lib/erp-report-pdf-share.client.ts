import { format } from "date-fns";

import { buildTabularPdfBlob, saveTabularPdf } from "@/lib/export/tabular-pdf";
import type { ReportColumnDef } from "@/modules/admin/views/reports/business-overview/report-format";
import { reportColumnsToTabular } from "@/modules/admin/views/reports/business-overview/report-format";

export function normalizeWhatsAppPhone(phone: string | null | undefined): string | null {
  if (!phone?.trim()) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  return digits;
}

export function slugifyPdfFilenamePart(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export async function buildErpReportTablePdf(opts: {
  title: string;
  subtitle: string;
  columns: ReportColumnDef[];
  rows: Record<string, unknown>[];
  filename: string;
}): Promise<{ blob: Blob; filename: string; rowCount: number }> {
  if (opts.rows.length === 0) {
    throw new Error("No rows to export.");
  }

  const tabular = reportColumnsToTabular(opts.columns, opts.rows);
  const orientation = tabular.headers.length > 6 ? "landscape" : "portrait";
  const blob = await buildTabularPdfBlob(
    {
      title: opts.title,
      subtitle: opts.subtitle,
      headers: tabular.headers,
      rows: tabular.rows,
    },
    orientation,
  );

  return { blob, filename: opts.filename, rowCount: opts.rows.length };
}

export async function downloadErpReportTablePdf(
  opts: Parameters<typeof buildErpReportTablePdf>[0],
): Promise<void> {
  const { rows, columns, title, subtitle, filename } = opts;
  if (rows.length === 0) throw new Error("No rows to export.");

  const tabular = reportColumnsToTabular(columns, rows);
  const orientation = tabular.headers.length > 6 ? "landscape" : "portrait";
  await saveTabularPdf(
    filename,
    {
      title,
      subtitle,
      headers: tabular.headers,
      rows: tabular.rows,
    },
    orientation,
  );
}

export type PdfWhatsAppShareResult = "shared" | "downloaded_and_opened";

export async function sharePdfViaWhatsApp(opts: {
  partyName?: string;
  phone?: string | null;
  periodLabel: string;
  /** e.g. "account statement", "aging details" */
  documentLabel: string;
  pdfBlob: Blob;
  filename: string;
}): Promise<PdfWhatsAppShareResult> {
  const greeting = opts.partyName?.trim()
    ? `Hello ${opts.partyName.trim()},`
    : "Hello,";
  const message = `${greeting}\n\nPlease find your ${opts.documentLabel} for ${opts.periodLabel}.\n\nThank you.`;
  const file = new File([opts.pdfBlob], opts.filename, { type: "application/pdf" });

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const canShareFiles =
        typeof navigator.canShare !== "function" || navigator.canShare({ files: [file] });
      if (canShareFiles) {
        await navigator.share({
          title: opts.documentLabel,
          text: message,
          files: [file],
        });
        return "shared";
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
    }
  }

  const url = URL.createObjectURL(opts.pdfBlob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = opts.filename;
  anchor.click();
  URL.revokeObjectURL(url);

  const waPhone = normalizeWhatsAppPhone(opts.phone);
  const attachNote =
    "\n\n(PDF was downloaded to your device — please attach it in this chat.)";
  const waBase = waPhone ? `https://wa.me/${waPhone}` : "https://wa.me/";
  const waUrl = `${waBase}?text=${encodeURIComponent(`${message}${attachNote}`)}`;
  window.open(waUrl, "_blank", "noopener,noreferrer");
  return "downloaded_and_opened";
}

export function defaultReportPdfFilename(prefix: string) {
  return `${slugifyPdfFilenamePart(prefix) || "report"}-${format(new Date(), "yyyy-MM-dd")}.pdf`;
}