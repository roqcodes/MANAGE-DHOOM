import "server-only";

import { requireAdminOrManagerProfile } from "@/modules/admin/services/rbac.service";
import { createSupabaseServerClient } from "@/lib/integrations/supabase/server";
import type { StoreInventoryProductSnapshot } from "@/common/erp/store-inventory-types";
import { catalogPricingFromProductAndVariants } from "@/modules/erp/lib/resolve-store-product-pricing";

type RatesRow = {
  store_id: string;
  store_name: string;
  on_hand: number;
  central_stock: number;
  wac: number | null;
  sales_price: number | null;
  avg_purchase_rate: number | null;
  avg_sale_rate: number | null;
  stock_value: number;
};

export async function getStoreInventoryProductSnapshot(
  productId: string,
): Promise<StoreInventoryProductSnapshot> {
  await requireAdminOrManagerProfile();
  const supabase = await createSupabaseServerClient();

  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };

  const [{ data: product, error: productError }, { data: variants }, { data: rates, error: ratesError }] =
    await Promise.all([
      supabase
        .from("products")
        .select("id, name, barcode, price, purchase_price")
        .eq("id", productId)
        .single(),
      supabase
        .from("product_variants")
        .select("price, purchase_price")
        .eq("product_id", productId),
      rpcClient.rpc("erp_store_inventory_product_store_rates", {
        p_product_id: productId,
      }),
    ]);

  if (productError || !product) {
    throw new Error(productError?.message ?? "Product not found");
  }
  if (ratesError) {
    throw new Error(ratesError.message);
  }

  const catalog = catalogPricingFromProductAndVariants(product, variants ?? []);
  const rateRows = (Array.isArray(rates) ? rates : []) as RatesRow[];
  const stores = rateRows.map((row) => ({
    storeId: row.store_id,
    storeName: row.store_name,
    onHandStock: Number(row.on_hand ?? 0),
    centralStock: Number(row.central_stock ?? 0),
    storeWac: row.wac != null ? Number(row.wac) : null,
    storeSalesPrice: row.sales_price != null ? Number(row.sales_price) : null,
    avgPurchaseRate:
      row.avg_purchase_rate != null ? Number(row.avg_purchase_rate) : null,
    avgSaleRate: row.avg_sale_rate != null ? Number(row.avg_sale_rate) : null,
    stockValue: Number(row.stock_value ?? 0),
  }));

  const onHandTotal = stores.reduce((s, r) => s + r.onHandStock, 0);
  const stockValueTotal = stores.reduce((s, r) => s + r.stockValue, 0);
  const weightStock = stores.filter((r) => r.onHandStock > 0);
  const qtyWeightedCost =
    weightStock.length > 0
      ? weightStock.reduce((s, r) => {
          const unit =
            r.storeWac != null && r.storeWac > 0
              ? r.storeWac
              : catalog.purchasePrice ?? 0;
          return s + r.onHandStock * unit;
        }, 0) / weightStock.reduce((s, r) => s + r.onHandStock, 0)
      : null;
  const qtyWeightedList =
    weightStock.length > 0
      ? weightStock.reduce((s, r) => {
          const unit =
            r.storeSalesPrice != null && r.storeSalesPrice > 0
              ? r.storeSalesPrice
              : catalog.salesPrice ?? 0;
          return s + r.onHandStock * unit;
        }, 0) / weightStock.reduce((s, r) => s + r.onHandStock, 0)
      : null;

  return {
    productId: product.id,
    productName: product.name ?? "Product",
    barcode: product.barcode,
    catalogPurchasePrice: catalog.purchasePrice,
    catalogSalesPrice: catalog.salesPrice,
    stores,
    totals: {
      onHandTotal,
      stockValueTotal,
      qtyWeightedAvgCost: qtyWeightedCost,
      qtyWeightedAvgList: qtyWeightedList,
      storeCount: stores.length,
      storesWithStock: stores.filter((r) => r.onHandStock !== 0).length,
    },
  };
}