"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import type { StoreInventoryProductDetail } from "@/common/erp/store-inventory-types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AdminDetailBodySkeleton,
  AdminPanelSkeleton,
} from "@/modules/admin/components/admin-page-skeleton";
import { adminGet } from "@/modules/admin/lib/admin-api-client";
import { adminListPath } from "@/modules/admin/lib/use-admin-get-query";
import { adminQueryKeys } from "@/modules/admin/lib/admin-query-keys";
import { AdminPageHeader, AdminPageLayout } from "@/modules/admin/ui";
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
import { useErpStores } from "@/modules/erp/components/use-erp-stores";

function normalizeProductDetail(
  res: StoreInventoryProductDetail | { data: StoreInventoryProductDetail },
): StoreInventoryProductDetail {
  if (res && typeof res === "object" && "productId" in res) {
    return res;
  }
  if (res && typeof res === "object" && "data" in res && res.data?.productId) {
    return res.data;
  }
  throw new Error("Invalid product detail response");
}

function listBackHref(searchParams: URLSearchParams) {
  const qs = searchParams.toString();
  return qs ? `/admin/erp/store-inventory?${qs}` : "/admin/erp/store-inventory";
}

/** Product drill-down is always scoped to one store (list filter or header working store). */
function resolveDetailStoreId(
  searchParams: URLSearchParams,
  viewStore: string | null,
  activeStoreId: string,
  storeIds: Set<string>,
): string {
  const fromQuery = searchParams.get("storeId");
  if (fromQuery && storeIds.has(fromQuery)) return fromQuery;
  if (viewStore && viewStore !== "all" && storeIds.has(viewStore)) return viewStore;
  return activeStoreId;
}

export function StoreInventoryProductDetailView({ productId }: { productId: string }) {
  const searchParams = useSearchParams();
  const { stores, activeStoreId, loading: erpContextLoading } = useErpStores();
  const viewStore = searchParams.get("viewStore");

  const storeId = useMemo(
    () =>
      resolveDetailStoreId(
        searchParams,
        viewStore,
        activeStoreId,
        new Set(stores.map((s) => s.id)),
      ),
    [searchParams, viewStore, activeStoreId, stores],
  );

  const storeName =
    stores.find((s) => s.id === storeId)?.name ??
    (erpContextLoading ? "…" : "Store");

  const detailPath =
    storeId && productId
      ? adminListPath(`erp/store-inventory/${productId}`, { storeId })
      : "";

  const {
    data: detail,
    isPending: detailLoading,
    isError: detailError,
    error: detailQueryError,
  } = useQuery({
    queryKey: adminQueryKeys.erpGet(detailPath),
    queryFn: async () => {
      const res = await adminGet<
        StoreInventoryProductDetail | { data: StoreInventoryProductDetail }
      >(detailPath);
      return normalizeProductDetail(res);
    },
    enabled: Boolean(storeId && productId) && !erpContextLoading,
    staleTime: 2 * 60 * 1000,
  });

  const fmt = formatStoreInventoryMoney;
  const initialLoading = (detailLoading && !detail) || erpContextLoading;

  const kpiItems = useMemo(() => {
    if (!detail) return [];
    return [
      { label: "On hand", value: String(detail.onHandStock) },
      { label: "Central (variants)", value: String(detail.centralStock) },
      { label: "Store WAC", value: fmt(detail.storeWac) },
      { label: "List price", value: fmt(detail.storeSalesPrice) },
      { label: "Avg purchase", value: fmt(detail.purchase?.avgUnitCost ?? null) },
      { label: "Avg sale", value: fmt(detail.sales?.avgUnitPrice ?? null) },
      {
        label: "Stock value",
        value: fmt(
          detail.onHandStock > 0 && detail.storeWac != null
            ? detail.onHandStock * detail.storeWac
            : null,
        ),
      },
    ];
  }, [detail, fmt]);

  return (
    <AdminPageLayout>
      <AdminPageHeader
        title={detail?.productName ?? "Product"}
        backHref={listBackHref(searchParams)}
        breadcrumb={[
          { label: "Store inventory", href: "/admin/erp/store-inventory" },
          { label: detail?.productName ?? "Product" },
        ]}
      />

      {initialLoading ? (
        <AdminDetailBodySkeleton />
      ) : detailError ? (
        <p className="text-sm text-destructive">
          {detailQueryError instanceof Error
            ? detailQueryError.message
            : "Failed to load product"}
        </p>
      ) : !storeId ? (
        <p className="text-sm text-muted-foreground">
          Select a store using the header switcher to view inventory.
        </p>
      ) : detail ? (
        <div className="flex flex-col gap-4">
          <Card className="border border-border bg-card shadow-xs">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/15 pb-3">
              <CardTitle className="text-sm font-semibold text-foreground">Overview</CardTitle>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">On hand</span>
                <StockBadge value={detail.onHandStock} />
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <StoreInventoryStatGrid items={kpiItems} />
            </CardContent>
          </Card>

          <Card className="border border-border bg-card shadow-xs">
            <Tabs defaultValue="purchases" className="w-full gap-0">
              <CardHeader className="flex flex-col gap-3 border-b border-border bg-muted/15 pb-3">
                <div className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-sm font-semibold text-foreground">
                    Activity
                  </CardTitle>
                  <Badge variant="outline" className="font-normal text-foreground">
                    {detail.storeName || storeName}
                  </Badge>
                </div>
                <StoreInventoryActivityTabList />
              </CardHeader>
              <CardContent className="px-4 py-4 sm:px-5">
                <StoreInventoryProductActivityPanels detail={detail} />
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