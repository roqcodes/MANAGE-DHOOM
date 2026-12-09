"use client";

import { useCallback } from "react";

import type { ReportColumn } from "@/common/erp/report-types";
import { useAdminAlert } from "@/modules/admin/components/admin-alert-provider";
import {
  reportColumnsToTabularWithBalanceDueFooter,
  reportFiltersSubtitle,
} from "@/modules/admin/views/reports/business-overview/report-format";
import { ReportPdfShareActions } from "@/modules/erp/components/report-pdf-share-actions";
import { useErpStores } from "@/modules/erp/components/use-erp-stores";
import { buildTabularPdfBlob } from "@/lib/export/tabular-pdf";
import { defaultReportPdfFilename } from "@/modules/erp/lib/erp-report-pdf-share.client";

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
    const tabular = reportColumnsToTabularWithBalanceDueFooter(columns, rows, {
      balanceDueKey: "payment_balance",
      labelColumnKey: "credit",
    });
    const orientation = tabular.headers.length > 6 ? "landscape" : "portrait";
    const blob = await buildTabularPdfBlob(
      {
        title: `${reportTitle} — ${partyName}`,
        subtitle,
        headers: tabular.headers,
        rows: tabular.rows,
      },
      orientation,
    );
    return {
      blob,
      filename: defaultReportPdfFilename(`${reportSlug}-${partyName}`),
    };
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