"use client";

import { useCallback } from "react";

import { useAdminAlert } from "@/modules/admin/components/admin-alert-provider";
import { useAdminDateRangeContext } from "@/modules/admin/providers/admin-date-range-provider";
import { formatReportPeriodRange } from "@/modules/admin/views/reports/business-overview/report-format";
import { ReportPdfShareActions } from "@/modules/erp/components/report-pdf-share-actions";
import { useErpStores } from "@/modules/erp/components/use-erp-stores";
import { buildVendorStatementPdf } from "@/modules/vendors/lib/vendor-statement-export.client";

export function VendorStatementActions({
  vendorId,
  vendorName,
  phone,
  vendorSearch,
  disabled,
}: {
  vendorId: string;
  vendorName: string;
  phone: string | null | undefined;
  vendorSearch: string;
  disabled?: boolean;
}) {
  const { value: globalDateRange } = useAdminDateRangeContext();
  const { activeStoreId, stores } = useErpStores();
  const { showError } = useAdminAlert();

  const storeId = activeStoreId ?? "";
  const storeLabel = storeId
    ? stores.find((s) => s.id === storeId)?.name ?? "Selected store"
    : "";

  const buildOpts = useCallback(
    () => ({
      vendorId,
      vendorName,
      vendorSearch,
      dateFrom: globalDateRange.from,
      dateTo: globalDateRange.to,
      storeId,
      storeLabel,
    }),
    [
      vendorId,
      vendorName,
      vendorSearch,
      globalDateRange.from,
      globalDateRange.to,
      storeId,
      storeLabel,
    ],
  );

  const periodLabel = formatReportPeriodRange(
    globalDateRange.from,
    globalDateRange.to,
  );

  return (
    <ReportPdfShareActions
      disabled={disabled}
      phone={phone}
      partyName={vendorName}
      periodLabel={periodLabel}
      documentLabel="account statement"
      downloadLabel="Download statement"
      whatsAppRequiresPhone
      onBuildPdf={async () => {
        if (!storeId) {
          showError("Select a store in the header before exporting a statement.");
          throw new Error("Store required");
        }
        return buildVendorStatementPdf(buildOpts());
      }}
    />
  );
}