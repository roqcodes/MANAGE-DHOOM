"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import type {
  StoreInventoryProductDetail,
  StoreInventoryProductSnapshot,
  StoreInventoryStoreRow,
} from "@/common/erp/store-inventory-types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AdminDetailBodySkeleton,
  AdminPanelSkeleton,
} from "@/modules/admin/components/admin-page-skeleton";
import { adminGet } from "@/modules/admin/lib/admin-api-client";
import { adminListPath, useAdminGetQuery } from "@/modules/admin/lib/use-admin-get-query";
import { adminQueryKeys } from "@/modules/admin/lib/admin-query-keys";
import {
  AdminDataTable,
  AdminPageHeader,
  AdminPageLayout,
  AdminTableBody,
  AdminTableCell,
  AdminTableHeader,
  AdminTableRow,
} from "@/modules/admin/ui";
import {
  StoreInventoryActivityTabList,
  StoreInventoryProductActivityPanels,
} from "@/modules/erp/components/store-inventory-product-activity";
import { Tabs } from "@/components/ui/tabs";
import {
  formatStoreInventoryMoney,
  StockBadge,
  StoreInventoryStatGrid,
} from "@/modules/erp/components/store-inventory-shared";
import { StoreInventoryViewStoreFilter } from "@/modules/erp/components/store-inventory-view-store-filter";
import { useStoreInventoryViewScope } from "@/modules/erp/hooks/use-store-inventory-view-scope";
import { cn } from "@/lib/utils";

function listBackHref(searchParams: URLSearchParams) {
  const qs = searchParams.toString();
  return qs ? `/admin/erp/store-inventory?${qs}` : "/admin/erp/store-inventory";
}

export function StoreInventoryProductDetailView({ productId }: { productId: string }) {
  const searchParams = useSearchParams();
  const {
    stores,
    activeStoreId,
    multiStore,
    showViewStoreFilter,
    viewScope,
    isAllStores,
    selectValue,
    setViewScope,
    erpContextLoading,
  } = useStoreInventoryViewScope();

  const snapshotPath = `erp/store-inventory/${productId}/snapshot`;
  const { data: snapshotRes, isPending: snapshotLoading } = useAdminGetQuery<{
    data: StoreInventoryProductSnapshot;
  }>({
    path: snapshotPath,
    enabled: Boolean(productId),
  });
  const snapshot = snapshotRes?.data;

  const defaultFocusStoreId = useMemo(() => {
    if (isAllStores) return activeStoreId || stores[0]?.id || "";
    return typeof viewScope === "string" && viewScope !== "all" ? viewScope : activeStoreId;
  }, [isAllStores, viewScope, activeStoreId, stores]);

  const [focusStoreId, setFocusStoreId] = useState(defaultFocusStoreId);

  useEffect(() => {
    setFocusStoreId(defaultFocusStoreId);
  }, [defaultFocusStoreId, productId]);

  const scopedStore: StoreInventoryStoreRow | undefined = useMemo(() => {
    if (!snapshot) return undefined;
    if (isAllStores) return undefined;
    const id = typeof viewScope === "string" && viewScope !== "all" ? viewScope : activeStoreId;
    return snapshot.stores.find((s) => s.storeId === id);
  }, [snapshot, isAllStores, viewScope, activeStoreId]);

  const detailPath =
    focusStoreId && productId
      ? adminListPath(`erp/store-inventory/${productId}`, { storeId: focusStoreId })
      : "";

  const {
    data: detail,
    isPending: detailLoading,
    isError: detailError,
    error: detailQueryError,
  } = useQuery({
    queryKey: adminQueryKeys.erpGet(detailPath),
    queryFn: async () => {
      const res = await adminGet<{ data: StoreInventoryProductDetail }>(detailPath);
      return res.data;
    },
    enabled: Boolean(focusStoreId && productId),
    staleTime: 2 * 60 * 1000,
  });

  const fmt = formatStoreInventoryMoney;
  const initialLoading = (snapshotLoading && !snapshot) || erpContextLoading;
  const focusRow = snapshot?.stores.find((s) => s.storeId === focusStoreId);
  const focusStoreName =
    focusRow?.storeName ??
    stores.find((s) => s.id === focusStoreId)?.name ??
    "Store";

  const kpiItems = useMemo(() => {
    if (!snapshot) return [];
    if (isAllStores) {
      return [
        { label: "Total on hand", value: String(snapshot.totals.onHandTotal) },
        { label: "Stock value", value: fmt(snapshot.totals.stockValueTotal) },
        { label: "Avg cost (weighted)", value: fmt(snapshot.totals.qtyWeightedAvgCost) },
        { label: "Avg list (weighted)", value: fmt(snapshot.totals.qtyWeightedAvgList) },
        {
          label: "Stores with stock",
          value: `${snapshot.totals.storesWithStock} / ${snapshot.totals.storeCount}`,
        },
      ];
    }
    const row = scopedStore;
    if (!row) {
      return [
        { label: "On hand", value: "0" },
        { label: "Stock value", value: fmt(0) },
      ];
    }
    return [
      { label: "On hand", value: String(row.onHandStock) },
      { label: "Central (variants)", value: String(row.centralStock) },
      { label: "Store WAC", value: fmt(row.storeWac) },
      { label: "List price", value: fmt(row.storeSalesPrice) },
      { label: "Avg purchase", value: fmt(row.avgPurchaseRate) },
      { label: "Avg sale", value: fmt(row.avgSaleRate) },
      { label: "Stock value", value: fmt(row.stockValue) },
    ];
  }, [snapshot, isAllStores, scopedStore, fmt]);

  return (
    <AdminPageLayout>
      <AdminPageHeader
        title={snapshot?.productName ?? "Product"}
        backHref={listBackHref(searchParams)}
        breadcrumb={[
          { label: "Store inventory", href: "/admin/erp/store-inventory" },
          { label: snapshot?.productName ?? "Product" },
        ]}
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

      {initialLoading ? (
        <AdminDetailBodySkeleton />
      ) : snapshot ? (
        <div className="flex flex-col gap-4">
          {snapshot.barcode ? (
            <Card className="border border-border bg-muted/15 shadow-xs">
              <CardContent className="px-4 py-2.5 text-sm text-muted-foreground">
                <span className="text-foreground">Barcode</span>{" "}
                <span className="font-mono tabular-nums">{snapshot.barcode}</span>
              </CardContent>
            </Card>
          ) : null}

          <Card className="border border-border bg-card shadow-xs">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/15 pb-3">
              <CardTitle className="text-sm font-semibold text-foreground">Overview</CardTitle>
              <Badge variant="secondary" className="font-normal">
                {isAllStores ? "All stores" : focusStoreName}
              </Badge>
            </CardHeader>
            <CardContent className="pt-4">
              <StoreInventoryStatGrid items={kpiItems} />
            </CardContent>
          </Card>

          {multiStore ? (
            <Card className="border border-border bg-card shadow-xs">
              <CardHeader className="border-b border-border bg-muted/15 pb-3">
                <CardTitle className="text-sm font-semibold text-foreground">
                  Stock by store
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Click a row to load activity for that location.
                </p>
              </CardHeader>
              <CardContent className="p-0">
              <AdminDataTable>
                <AdminTableHeader>
                  <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    Store
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    On hand
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    WAC
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    List
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    Avg purchase
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    Avg sale
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    Value
                  </AdminTableCell>
                </AdminTableHeader>
                <AdminTableBody>
                  {snapshot.stores.map((row) => (
                    <AdminTableRow
                      key={row.storeId}
                      className={cn(
                        "cursor-pointer",
                        row.storeId === focusStoreId &&
                          "bg-accent/50 hover:bg-accent/60",
                      )}
                      onClick={() => setFocusStoreId(row.storeId)}
                    >
                      <AdminTableCell className="px-4 py-3 font-medium text-foreground">
                        {row.storeName}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="px-4 py-3">
                        <StockBadge value={row.onHandStock} />
                      </AdminTableCell>
                      <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                        {fmt(row.storeWac)}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                        {fmt(row.storeSalesPrice)}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                        {fmt(row.avgPurchaseRate)}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                        {fmt(row.avgSaleRate)}
                      </AdminTableCell>
                      <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                        {fmt(row.stockValue)}
                      </AdminTableCell>
                    </AdminTableRow>
                  ))}
                </AdminTableBody>
              </AdminDataTable>
              </CardContent>
            </Card>
          ) : null}

          <Card className="border border-border bg-card shadow-xs">
            <Tabs defaultValue="purchases" className="w-full gap-0">
              <CardHeader className="flex flex-col gap-3 border-b border-border bg-muted/15 pb-3">
                <div className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-sm font-semibold text-foreground">
                    Activity
                  </CardTitle>
                  {multiStore && snapshot.stores.length > 0 ? (
                    <Select
                      value={focusStoreId}
                      onValueChange={(id) => {
                        if (id) setFocusStoreId(id);
                      }}
                    >
                      <SelectTrigger
                        className="h-9 w-[min(100%,14rem)]"
                        aria-label="Activity store"
                      >
                        <SelectValue placeholder="Store">{focusStoreName}</SelectValue>
                      </SelectTrigger>
                      <SelectContent align="end">
                        {snapshot.stores.map((row) => (
                          <SelectItem key={row.storeId} value={row.storeId}>
                            {row.storeName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant="outline" className="font-normal text-foreground">
                      {focusStoreName}
                    </Badge>
                  )}
                </div>
                <StoreInventoryActivityTabList />
              </CardHeader>
              <CardContent className="px-4 py-4 sm:px-5">
                {detailLoading && !detail ? (
                  <AdminPanelSkeleton rows={4} />
                ) : detailError ? (
                  <p className="text-sm text-destructive">
                    {detailQueryError instanceof Error
                      ? detailQueryError.message
                      : "Failed to load activity"}
                  </p>
                ) : detail ? (
                  <StoreInventoryProductActivityPanels detail={detail} />
                ) : null}
              </CardContent>
            </Tabs>
          </Card>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Product not found.</p>
      )}
    </AdminPageLayout>
  );
}