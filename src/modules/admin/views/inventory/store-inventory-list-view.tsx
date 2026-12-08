"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import type { StockDetailRow } from "@/common/erp/inventory-types";
import type { StoreInventoryProductDetail } from "@/common/erp/store-inventory-types";
import { adminGet } from "@/modules/admin/lib/admin-api-client";
import { adminQueryKeys } from "@/modules/admin/lib/admin-query-keys";
import { adminListPath, useAdminGetQuery } from "@/modules/admin/lib/use-admin-get-query";
import { formatCurrencyAmount } from "@/lib/format-currency";
import {
  AdminDataTable,
  AdminDataTableRowsSkeleton,
  AdminListCard,
  AdminPageHeader,
  AdminPageLayout,
  AdminTableBody,
  AdminTableCell,
  AdminTableHeader,
  AdminTableRow,
  SortableTableHead,
  useDebouncedValue,
  useSortableData,
} from "@/modules/admin/ui";
import { StoreInventoryPurchaseGlancePopover } from "@/modules/erp/components/store-inventory-purchase-glance-popover";
import { StockBadge } from "@/modules/erp/components/store-inventory-shared";
import { StoreInventoryViewStoreFilter } from "@/modules/erp/components/store-inventory-view-store-filter";
import { useStoreInventoryViewScope } from "@/modules/erp/hooks/use-store-inventory-view-scope";

function detailHref(
  productId: string,
  searchParams: URLSearchParams,
  storeId: string | undefined,
  isAllStores: boolean,
) {
  const params = new URLSearchParams(searchParams.toString());
  if (isAllStores) {
    params.delete("viewStore");
  }
  if (storeId) {
    params.set("storeId", storeId);
  }
  const qs = params.toString();
  const base = `/admin/erp/store-inventory/${productId}`;
  return qs ? `${base}?${qs}` : base;
}

export function StoreInventoryListView() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const {
    stores,
    viewScope,
    isAllStores,
    showViewStoreFilter,
    selectValue,
    setViewScope,
    erpContextLoading,
    activeStoreId,
  } = useStoreInventoryViewScope();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const page = Math.max(0, parseInt(searchParams.get("page") ?? "0", 10));

  const listPath = useMemo(() => {
    const params: Record<string, string | number> = { page };
    if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
    if (isAllStores) {
      params.scope = "all";
    } else {
      const storeId =
        typeof viewScope === "string" && viewScope !== "all" ? viewScope : activeStoreId;
      if (storeId) params.storeId = storeId;
    }
    return adminListPath("erp/stock-details", params);
  }, [page, debouncedSearch, isAllStores, viewScope, activeStoreId]);

  const { data, isPending } = useAdminGetQuery<{
    data: StockDetailRow[];
    total: number;
    scope?: "store" | "all";
  }>({
    path: listPath,
    enabled: !erpContextLoading && (isAllStores || Boolean(activeStoreId || viewScope)),
  });

  const rows = data?.data ?? [];
  const scope = data?.scope ?? (isAllStores ? "all" : "store");
  const initialLoading = isPending && !data;
  const total = data?.total ?? 0;

  const { sorted, sortKey, sortDirection, toggleSort } = useSortableData(
    rows,
    "product_name",
    "asc",
  );

  const storeIdForGlance =
    !isAllStores && typeof viewScope === "string" && viewScope !== "all"
      ? viewScope
      : activeStoreId;

  function prefetchDetail(pid: string) {
    const sid = storeIdForGlance || activeStoreId;
    if (!sid) return;
    const path = adminListPath(`erp/store-inventory/${pid}`, { storeId: sid });
    void queryClient.prefetchQuery({
      queryKey: adminQueryKeys.erpGet(path),
      queryFn: async () => {
        const res = await adminGet<{ data: StoreInventoryProductDetail }>(path);
        return res.data;
      },
      staleTime: 2 * 60 * 1000,
    });
  }

  return (
    <AdminPageLayout>
      <AdminPageHeader
        title="Store inventory"
        breadcrumb={[{ label: "Store inventory", href: "/admin/erp/store-inventory" }]}
        actions={
          showViewStoreFilter ? (
            <StoreInventoryViewStoreFilter
              stores={stores}
              value={selectValue}
              onChange={setViewScope}
            />
          ) : undefined
        }
      />

      <AdminListCard
        isLoading={initialLoading}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search product or barcode…"
        isEmpty={!initialLoading && sorted.length === 0}
        emptyMessage="No inventory records found."
        isFiltering={Boolean(debouncedSearch.trim())}
        onClearFilters={() => setSearch("")}
        footer={<span>{total} items</span>}
      >
        <AdminDataTable>
          <AdminTableHeader>
            <SortableTableHead
              label="Product"
              sortKey="product_name"
              activeKey={sortKey}
              direction={sortDirection}
              onSort={toggleSort}
            />
            <SortableTableHead
              label="Barcode"
              sortKey="barcode"
              activeKey={sortKey}
              direction={sortDirection}
              onSort={toggleSort}
            />
            {scope === "all" ? (
              <>
                <SortableTableHead
                  label="Total on hand"
                  sortKey="store_stock"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
                <SortableTableHead
                  label="Stores w/ stock"
                  sortKey="store_count"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
                <SortableTableHead
                  label="Avg cost"
                  sortKey="purchase_price"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
                <SortableTableHead
                  label="Avg list"
                  sortKey="sales_price"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
                <SortableTableHead
                  label="Stock value"
                  sortKey="stock_value"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
              </>
            ) : (
              <>
                <SortableTableHead
                  label="Central stock"
                  sortKey="central_stock"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
                <SortableTableHead
                  label="Store stock"
                  sortKey="store_stock"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
                <SortableTableHead
                  label="Purchase price"
                  sortKey="purchase_price"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
                <SortableTableHead
                  label="Sales price"
                  sortKey="sales_price"
                  activeKey={sortKey}
                  direction={sortDirection}
                  onSort={toggleSort}
                  align="right"
                />
              </>
            )}
          </AdminTableHeader>
          {initialLoading ? (
            <AdminDataTableRowsSkeleton rows={8} columns={scope === "all" ? 7 : 6} />
          ) : (
            <AdminTableBody>
              {sorted.map((r) => (
                <AdminTableRow
                  key={r.product_id}
                  className="cursor-pointer"
                  onMouseEnter={() => prefetchDetail(r.product_id)}
                >
                  <AdminTableCell className="p-0 font-medium">
                    <Link
                      href={detailHref(
                        r.product_id,
                        searchParams,
                        storeIdForGlance || activeStoreId,
                        isAllStores,
                      )}
                      className="block px-4 py-3 font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                    >
                      {r.product_name}
                    </Link>
                  </AdminTableCell>
                  <AdminTableCell>{r.barcode ?? "—"}</AdminTableCell>
                  {scope === "all" ? (
                    <>
                      <AdminTableCell align="right">
                        {r.store_stock != null ? <StockBadge value={r.store_stock} /> : "—"}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="tabular-nums">
                        {r.store_count ?? "—"}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="tabular-nums">
                        {r.purchase_price != null ? formatCurrencyAmount(r.purchase_price) : "—"}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="tabular-nums">
                        {r.sales_price != null ? formatCurrencyAmount(r.sales_price) : "—"}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="tabular-nums">
                        {r.stock_value != null ? formatCurrencyAmount(r.stock_value) : "—"}
                      </AdminTableCell>
                    </>
                  ) : (
                    <>
                      <AdminTableCell align="right">
                        <StockBadge value={r.central_stock} />
                      </AdminTableCell>
                      <AdminTableCell align="right">
                        {r.store_stock != null ? <StockBadge value={r.store_stock} /> : "—"}
                      </AdminTableCell>
                      <AdminTableCell align="right">
                        {r.purchase_price != null && storeIdForGlance ? (
                          <StoreInventoryPurchaseGlancePopover
                            productId={r.product_id}
                            storeId={storeIdForGlance}
                            displayPrice={formatCurrencyAmount(r.purchase_price)}
                          />
                        ) : (
                          "—"
                        )}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="tabular-nums">
                        {r.sales_price != null ? formatCurrencyAmount(r.sales_price) : "—"}
                      </AdminTableCell>
                    </>
                  )}
                </AdminTableRow>
              ))}
            </AdminTableBody>
          )}
        </AdminDataTable>
      </AdminListCard>
    </AdminPageLayout>
  );
}

/** @deprecated Use StoreInventoryListView */
export const StockDetailsListView = StoreInventoryListView;