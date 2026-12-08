import { format } from "date-fns";

import { extractReportRows, getReportBySlug } from "@/common/erp/report-types";
import { adminGet } from "@/modules/admin/lib/admin-api-client";
import {
  formatReportPeriodRange,
} from "@/modules/admin/views/reports/business-overview/report-format";
import { buildErpReportApiPath } from "@/modules/erp/lib/erp-report-api-path";
import {
  buildErpReportTablePdf,
  downloadErpReportTablePdf,
  sharePdfViaWhatsApp,
  slugifyPdfFilenamePart,
  type PdfWhatsAppShareResult,
} from "@/modules/erp/lib/erp-report-pdf-share.client";

function statementPdfFilename(vendorName: string) {
  const slug = slugifyPdfFilenamePart(vendorName);
  return `vendor-statement-${slug || "export"}-${format(new Date(), "yyyy-MM-dd")}.pdf`;
}

export async function fetchVendorStatementReportRows(opts: {
  vendorId: string;
  vendorSearch: string;
  dateFrom: string;
  dateTo: string;
  storeId: string;
}): Promise<Record<string, unknown>[]> {
  const report = getReportBySlug("vendor-statement");
  if (!report) throw new Error("Vendor statement report is not configured.");

  const path = buildErpReportApiPath(report, {
    dateFrom: opts.dateFrom,
    dateTo: opts.dateTo,
    asOf: opts.dateTo || opts.dateFrom,
    storeId: opts.storeId,
    channel: "all",
    accountId: "",
    search: opts.vendorSearch.trim() || undefined,
  });

  const res = await adminGet<{ data: unknown }>(path);
  const raw = extractReportRows(res.data);
  return raw.filter((row) => String(row.vendor_id ?? "") === opts.vendorId);
}

export async function buildVendorStatementPdf(opts: {
  vendorId: string;
  vendorName: string;
  vendorSearch: string;
  dateFrom: string;
  dateTo: string;
  storeId: string;
  storeLabel?: string;
}): Promise<{ blob: Blob; filename: string; rowCount: number }> {
  const report = getReportBySlug("vendor-statement");
  if (!report) throw new Error("Vendor statement report is not configured.");

  const rows = await fetchVendorStatementReportRows(opts);
  const columns = report.columns.filter((c) => c.key !== "vendor_name");
  const periodLabel = formatReportPeriodRange(opts.dateFrom, opts.dateTo);
  const subtitleParts = [periodLabel];
  if (opts.storeLabel?.trim()) subtitleParts.push(opts.storeLabel.trim());

  return buildErpReportTablePdf({
    title: `Statement — ${opts.vendorName}`,
    subtitle: subtitleParts.join(" · "),
    columns,
    rows,
    filename: statementPdfFilename(opts.vendorName),
  });
}

export async function downloadVendorStatementPdf(
  opts: Parameters<typeof buildVendorStatementPdf>[0],
): Promise<void> {
  const report = getReportBySlug("vendor-statement");
  if (!report) throw new Error("Vendor statement report is not configured.");

  const rows = await fetchVendorStatementReportRows(opts);
  const columns = report.columns.filter((c) => c.key !== "vendor_name");
  const periodLabel = formatReportPeriodRange(opts.dateFrom, opts.dateTo);
  const subtitleParts = [periodLabel];
  if (opts.storeLabel?.trim()) subtitleParts.push(opts.storeLabel.trim());

  await downloadErpReportTablePdf({
    title: `Statement — ${opts.vendorName}`,
    subtitle: subtitleParts.join(" · "),
    columns,
    rows,
    filename: statementPdfFilename(opts.vendorName),
  });
}

export type VendorStatementWhatsAppResult = PdfWhatsAppShareResult;

export async function shareVendorStatementViaWhatsApp(opts: {
  vendorName: string;
  phone: string;
  periodLabel: string;
  pdfBlob: Blob;
  filename: string;
}): Promise<VendorStatementWhatsAppResult> {
  return sharePdfViaWhatsApp({
    partyName: opts.vendorName,
    phone: opts.phone,
    periodLabel: opts.periodLabel,
    documentLabel: "account statement",
    pdfBlob: opts.pdfBlob,
    filename: opts.filename,
  });
}