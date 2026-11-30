"use client";

import { useQuery } from "@tanstack/react-query";

import type { StoreInventoryProductDetail } from "@/common/erp/store-inventory-types";
import { AdminPanelSkeleton } from "@/modules/admin/components/admin-page-skeleton";
import { adminGet } from "@/modules/admin/lib/admin-api-client";
import { adminListPath } from "@/modules/admin/lib/use-admin-get-query";
import { adminQueryKeys } from "@/modules/admin/lib/admin-query-keys";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StoreInventoryProductActivity } from "@/modules/erp/components/store-inventory-product-activity";
import {
  formatStoreInventoryMoney,
  StockBadge,
  StoreInventoryStatGrid,
} from "@/modules/erp/components/store-inventory-shared";

export function StoreInventoryProductDetailDialog({
  productId,
  storeId,
  open,
  onOpenChange,
}: {
  productId: string | null;
  storeId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const detailPath =
    productId && storeId
      ? adminListPath(`erp/store-inventory/${productId}`, { storeId })
      : "";

  const {
    data: detail,
    isPending: loading,
    isError,
    error: queryError,
  } = useQuery({
    queryKey: adminQueryKeys.erpGet(detailPath),
    queryFn: async () => {
      const res = await adminGet<{ data: StoreInventoryProductDetail }>(detailPath);
      return res.data;
    },
    enabled: open && Boolean(productId && storeId),
    staleTime: 2 * 60 * 1000,
  });

  const error = isError
    ? queryError instanceof Error
      ? queryError.message
      : "Failed to load product detail"
    : null;

  const fmt = formatStoreInventoryMoney;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(92vh,52rem)] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="border-b border-border/60 px-6 py-5 pr-12">
          <DialogTitle className="text-left text-lg font-semibold tracking-tight">
            {detail?.productName ?? "Store inventory"}
          </DialogTitle>
          {detail ? (
            <p className="text-left text-sm text-muted-foreground">
              {detail.storeName}
              {detail.barcode ? ` · ${detail.barcode}` : ""}
            </p>
          ) : null}
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {loading && !detail ? (
            <AdminPanelSkeleton rows={8} />
          ) : error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : detail ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-lg border border-border/50 bg-muted/15 px-4 py-3.5 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-medium text-muted-foreground">On hand</span>
                  <StockBadge value={detail.onHandStock} />
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-medium text-muted-foreground">
                    Central (variants)
                  </span>
                  <StockBadge value={detail.centralStock} />
                </div>
              </div>

              <StoreInventoryStatGrid
                title="Pricing overview"
                items={[
                  { label: "Store WAC", value: fmt(detail.storeWac) },
                  { label: "Store sales", value: fmt(detail.storeSalesPrice) },
                  { label: "Catalog purchase", value: fmt(detail.catalogPurchasePrice) },
                  { label: "Catalog sales", value: fmt(detail.catalogSalesPrice) },
                ]}
              />

              <StoreInventoryProductActivity detail={detail} />
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}