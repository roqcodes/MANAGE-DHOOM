"use client";

import { useCallback } from "react";

import { useAdminAlert } from "@/modules/admin/components/admin-alert-provider";
import { useAdminDateRangeContext } from "@/modules/admin/providers/admin-date-range-provider";
import { formatReportPeriodRange } from "@/modules/admin/views/reports/business-overview/report-format";
import { buildCustomerStatementPdf } from "@/modules/customers/lib/customer-statement-export.client";
import { ReportPdfShareActions } from "@/modules/erp/components/report-pdf-share-actions";
import { useErpStores } from "@/modules/erp/components/use-erp-stores";

export function CustomerStatementActions({
  customerId,
  customerName,
  phone,
  customerSearch,
  disabled,
}: {
  customerId: string;
  customerName: string;
  phone: string | null | undefined;
  customerSearch: string;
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
      customerId,
      customerName,
      customerSearch,
      dateFrom: globalDateRange.from,
      dateTo: globalDateRange.to,
      storeId,
      storeLabel,
    }),
    [
      customerId,
      customerName,
      customerSearch,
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
      partyName={customerName}
      periodLabel={periodLabel}
      documentLabel="account statement"
      downloadLabel="Download statement"
      whatsAppRequiresPhone
      onBuildPdf={async () => {
        if (!storeId) {
          showError("Select a store in the header before exporting a statement.");
          throw new Error("Store required");
        }
        return buildCustomerStatementPdf(buildOpts());
      }}
    />
  );
}