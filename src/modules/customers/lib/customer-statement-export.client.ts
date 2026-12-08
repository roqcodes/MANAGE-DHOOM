import { format } from "date-fns";

import { extractReportRows, getReportBySlug } from "@/common/erp/report-types";
import { adminGet } from "@/modules/admin/lib/admin-api-client";
import {
  formatReportPeriodRange,
  reportColumnsToTabular,
} from "@/modules/admin/views/reports/business-overview/report-format";
import { buildErpReportApiPath } from "@/modules/erp/lib/erp-report-api-path";
import {
  buildErpReportTablePdf,
  downloadErpReportTablePdf,
  sharePdfViaWhatsApp,
  slugifyPdfFilenamePart,
  type PdfWhatsAppShareResult,
} from "@/modules/erp/lib/erp-report-pdf-share.client";

export { normalizeWhatsAppPhone } from "@/modules/erp/lib/erp-report-pdf-share.client";

function statementPdfFilename(customerName: string) {
  const slug = slugifyPdfFilenamePart(customerName);
  return `customer-statement-${slug || "export"}-${format(new Date(), "yyyy-MM-dd")}.pdf`;
}

export async function fetchCustomerStatementReportRows(opts: {
  customerId: string;
  customerSearch: string;
  dateFrom: string;
  dateTo: string;
  storeId: string;
}): Promise<Record<string, unknown>[]> {
  const report = getReportBySlug("customer-statement");
  if (!report) throw new Error("Customer statement report is not configured.");

  const path = buildErpReportApiPath(report, {
    dateFrom: opts.dateFrom,
    dateTo: opts.dateTo,
    asOf: opts.dateTo || opts.dateFrom,
    storeId: opts.storeId,
    channel: "all",
    accountId: "",
    search: opts.customerSearch.trim() || undefined,
  });

  const res = await adminGet<{ data: unknown }>(path);
  const raw = extractReportRows(res.data);
  return raw.filter((row) => String(row.customer_id ?? "") === opts.customerId);
}

export async function buildCustomerStatementPdf(opts: {
  customerId: string;
  customerName: string;
  customerSearch: string;
  dateFrom: string;
  dateTo: string;
  storeId: string;
  storeLabel?: string;
}): Promise<{ blob: Blob; filename: string; rowCount: number }> {
  const report = getReportBySlug("customer-statement");
  if (!report) throw new Error("Customer statement report is not configured.");

  const rows = await fetchCustomerStatementReportRows(opts);
  const columns = report.columns.filter((c) => c.key !== "customer_name");
  const periodLabel = formatReportPeriodRange(opts.dateFrom, opts.dateTo);
  const subtitleParts = [periodLabel];
  if (opts.storeLabel?.trim()) subtitleParts.push(opts.storeLabel.trim());

  return buildErpReportTablePdf({
    title: `Statement — ${opts.customerName}`,
    subtitle: subtitleParts.join(" · "),
    columns,
    rows,
    filename: statementPdfFilename(opts.customerName),
  });
}

export async function downloadCustomerStatementPdf(
  opts: Parameters<typeof buildCustomerStatementPdf>[0],
): Promise<void> {
  const report = getReportBySlug("customer-statement");
  if (!report) throw new Error("Customer statement report is not configured.");

  const rows = await fetchCustomerStatementReportRows(opts);
  const columns = report.columns.filter((c) => c.key !== "customer_name");
  const periodLabel = formatReportPeriodRange(opts.dateFrom, opts.dateTo);
  const subtitleParts = [periodLabel];
  if (opts.storeLabel?.trim()) subtitleParts.push(opts.storeLabel.trim());

  await downloadErpReportTablePdf({
    title: `Statement — ${opts.customerName}`,
    subtitle: subtitleParts.join(" · "),
    columns,
    rows,
    filename: statementPdfFilename(opts.customerName),
  });
}

export type CustomerStatementWhatsAppResult = PdfWhatsAppShareResult;

export async function shareCustomerStatementViaWhatsApp(opts: {
  customerName: string;
  phone: string;
  periodLabel: string;
  pdfBlob: Blob;
  filename: string;
}): Promise<CustomerStatementWhatsAppResult> {
  return sharePdfViaWhatsApp({
    partyName: opts.customerName,
    phone: opts.phone,
    periodLabel: opts.periodLabel,
    documentLabel: "account statement",
    pdfBlob: opts.pdfBlob,
    filename: opts.filename,
  });
}