"use client";

import { useEffect, useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";

import { CUSTOMER_AGING_SUMMARY_DETAILS_REPORT } from "@/common/erp/report-types";
import { extractReportRows } from "@/common/erp/report-types";
import {
  AdminDataTable,
  AdminDataTableRowsSkeleton,
  AdminListCard,
  AdminListFooter,
  AdminPageHeader,
  AdminPageLayout,
  AdminSecondaryIconAction,
  AdminTableBody,
  AdminTableCell,
  AdminTableHeader,
  AdminTableRow,
  SortableTableHead,
  useSortableData,
} from "@/modules/admin/ui";
import { Button } from "@/components/ui/button";
import { DataExportMenu } from "@/components/export/data-export-menu";
import {
  buildReportExportSource,
  formatReportCell,
  reportFiltersSubtitle,
} from "./business-overview/report-format";
import { ReportTableTotalsRow } from "./business-overview/report-table-totals-row";
import { useBusinessReportFilters } from "./business-overview/use-business-report-filters";
import { useErpReportFetch } from "./business-overview/use-erp-report-fetch";
import { ReportFavoriteButton } from "./report-favorite-button";
import { AgingSummaryDetailsShareActions } from "./aging-summary-details-share-actions";
import { adminGetNullable } from "@/modules/admin/lib/admin-api-client";
import { adminQueryKeys } from "@/modules/admin/lib/admin-query-keys";
import type { CustomerDetailsResponse } from "@/modules/customers/services/customers.service";

const report = CUSTOMER_AGING_SUMMARY_DETAILS_REPORT;

type DetailsPayload = {
  customer_name?: string;
};

export function CustomerAgingSummaryDetailsView({
  customerId,
  initialAsOf,
  initialStoreId,
  initialSalesmanId,
}: {
  customerId: string;
  initialAsOf?: string;
  initialStoreId?: string;
  initialSalesmanId?: string;
}) {
  const filters = useBusinessReportFilters(report);

  useEffect(() => {
    if (initialAsOf) filters.setAsOf(initialAsOf);
    if (initialStoreId) filters.setStoreId(initialStoreId);
  }, [initialAsOf, initialStoreId, filters.setAsOf, filters.setStoreId]);

  useEffect(() => {
    if (initialSalesmanId) filters.setSalesmanId(initialSalesmanId);
  }, [initialSalesmanId, filters.setSalesmanId]);

  const { loading, error, rawData, reload } = useErpReportFetch(report, {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    asOf: filters.asOf,
    storeId: filters.storeId,
    channel: filters.channel,
    accountId: "",
    customerId,
    salesmanId: filters.salesmanId,
    cityId: filters.addressCityId ?? undefined,
    streetId: filters.addressStreetId ?? undefined,
    mallId: filters.addressMallId ?? undefined,
  });

  const payload = (rawData ?? {}) as DetailsPayload;
  const customerName = payload.customer_name ?? "Customer";

  const rows = useMemo(
    () => extractReportRows(rawData, report.rowsKey) as Record<string, unknown>[],
    [rawData],
  );

  const { sorted, sortKey, sortDirection, toggleSort } = useSortableData(
    rows,
    "due_date",
    "asc",
    (row, key) => row[key],
  );

  const isEmpty = !loading && sorted.length === 0;

  const { data: customerDetail } = useQuery({
    queryKey: adminQueryKeys.customerDetail(customerId),
    queryFn: () => adminGetNullable<CustomerDetailsResponse>(`customers/${customerId}`),
    enabled: Boolean(customerId),
    placeholderData: keepPreviousData,
  });

  const customerPhone = customerDetail?.summary?.phone ?? null;

  const exportSource = buildReportExportSource({
    slug: `customer-aging-${customerId}`,
    title: report.title,
    columns: report.columns,
    getRows: () => sorted,
    getSubtitle: () => reportFiltersSubtitle(filters, "asOf"),
  });

  const summaryBackQs = new URLSearchParams();
  if (filters.asOf) summaryBackQs.set("asOf", filters.asOf);
  if (filters.storeId) summaryBackQs.set("storeId", filters.storeId);
  if (filters.salesmanId) summaryBackQs.set("salesmanId", filters.salesmanId);
  const summaryBackHref = `/admin/erp/reports/customer-aging-summary${
    summaryBackQs.toString() ? `?${summaryBackQs.toString()}` : ""
  }`;

  return (
    <AdminPageLayout>
      <AdminPageHeader
        title={report.title}
        description={report.description}
        backHref={summaryBackHref}
        breadcrumb={[
          { label: "Reports", href: "/admin/erp/reports" },
          { label: "Aging Summary", href: summaryBackHref },
          { label: report.title },
        ]}
        actions={
          <>
            <AgingSummaryDetailsShareActions
              reportTitle={report.title}
              reportSlug={report.slug}
              partyName={customerName}
              phone={customerPhone}
              asOf={filters.asOf}
              storeId={filters.storeId}
              columns={report.columns}
              rows={sorted}
              disabled={loading || isEmpty}
            />
            <ReportFavoriteButton slug="customer-aging-summary" />
            <AdminSecondaryIconAction
              onClick={reload}
              disabled={loading}
              aria-label="Refresh report"
            >
              <RefreshCw className={loading ? "animate-spin" : undefined} />
            </AdminSecondaryIconAction>
            <DataExportMenu source={exportSource} disabled={isEmpty} />
          </>
        }
      />

      {error ? (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <AdminListCard
        isLoading={loading}
        isEmpty={isEmpty && !error}
        emptyMessage="No open invoices for this customer with the selected filters."
        search=""
        onSearchChange={() => {}}
        searchPlaceholder="Search invoices…"
        filters={filters.listFilters.length > 0 ? filters.listFilters : undefined}
        inlineAsOf={{
          value: filters.asOf,
          onChange: filters.setAsOf,
        }}
      >
        <p className="border-b bg-muted/30 px-4 py-3 text-center text-sm font-semibold">
          Customer: {customerName}
        </p>
        {loading ? (
          <AdminDataTable>
            <AdminDataTableRowsSkeleton rows={8} columns={report.columns.length} />
          </AdminDataTable>
        ) : (
          <AdminDataTable>
            <AdminTableHeader>
              {report.columns.map((col) => (
                <SortableTableHead
                  key={col.key}
                  label={col.label}
                  sortKey={col.key}
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align={col.align === "right" ? "right" : "left"}
                  className={col.align === "right" ? "text-right" : undefined}
                />
              ))}
            </AdminTableHeader>
            <AdminTableBody>
              {sorted.map((row, i) => (
                <AdminTableRow key={`${row.invoice_number ?? i}`}>
                  {report.columns.map((col) => (
                    <AdminTableCell
                      key={col.key}
                      className={col.align === "right" ? "text-right tabular-nums" : undefined}
                    >
                      {formatReportCell(row[col.key], col.format)}
                    </AdminTableCell>
                  ))}
                </AdminTableRow>
              ))}
              <ReportTableTotalsRow
                columns={report.columns}
                rows={sorted}
                label="Total balance"
                labelColumnKey="credit"
                sumColumnKeys={["payment_balance"]}
              />
            </AdminTableBody>
          </AdminDataTable>
        )}
        {!loading && sorted.length > 0 ? (
          <div className="border-t px-3 py-2">
            <AdminListFooter total={sorted.length} label="invoices" page={0} pageSize={sorted.length} />
          </div>
        ) : null}
      </AdminListCard>
    </AdminPageLayout>
  );
}
