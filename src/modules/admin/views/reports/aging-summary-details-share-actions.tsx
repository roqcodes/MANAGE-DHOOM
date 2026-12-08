"use client";

import { useCallback } from "react";

import type { ReportColumn } from "@/common/erp/report-types";
import { useAdminAlert } from "@/modules/admin/components/admin-alert-provider";
import { reportFiltersSubtitle } from "@/modules/admin/views/reports/business-overview/report-format";
import { ReportPdfShareActions } from "@/modules/erp/components/report-pdf-share-actions";
import { useErpStores } from "@/modules/erp/components/use-erp-stores";
import {
  buildErpReportTablePdf,
  defaultReportPdfFilename,
} from "@/modules/erp/lib/erp-report-pdf-share.client";

export function AgingSummaryDetailsShareActions({
  reportTitle,
  reportSlug,
  partyName,
  phone,
  asOf,
  storeId,
  columns,
  rows,
  disabled,
  documentLabel = "open invoice aging",
}: {
  reportTitle: string;
  reportSlug: string;
  partyName: string;
  phone?: string | null;
  asOf: string;
  storeId: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  disabled?: boolean;
  documentLabel?: string;
}) {
  const { stores } = useErpStores();
  const { showError } = useAdminAlert();

  const periodLabel = reportFiltersSubtitle(
    { dateFrom: "", dateTo: "", asOf },
    "asOf",
  );

  const buildPdf = useCallback(async () => {
    if (!storeId) {
      showError("Select a store before downloading.");
      throw new Error("Store required");
    }
    const storeLabel = stores.find((s) => s.id === storeId)?.name?.trim();
    const subtitle = [periodLabel, storeLabel].filter(Boolean).join(" · ");
    return buildErpReportTablePdf({
      title: `${reportTitle} — ${partyName}`,
      subtitle,
      columns,
      rows,
      filename: defaultReportPdfFilename(`${reportSlug}-${partyName}`),
    });
  }, [
    columns,
    partyName,
    periodLabel,
    reportSlug,
    reportTitle,
    rows,
    showError,
    storeId,
    stores,
  ]);

  return (
    <ReportPdfShareActions
      disabled={disabled}
      phone={phone}
      partyName={partyName}
      periodLabel={periodLabel}
      documentLabel={documentLabel}
      downloadLabel="Download PDF"
      whatsAppRequiresPhone
      onBuildPdf={buildPdf}
    />
  );
}