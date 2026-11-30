import "server-only";

import { requireAdminOrManagerProfile } from "@/modules/admin/services/rbac.service";
import { createSupabaseServerClient } from "@/lib/integrations/supabase/server";
import type { StockDetailRow } from "@/common/erp/inventory-types";
import {
  catalogPricingFromProductAndVariants,
  resolveStorePurchasePrice,
  resolveStoreSalesPrice,
} from "@/modules/erp/lib/resolve-store-product-pricing";
import { resolveErpStoreId } from "@/modules/erp/services/store-context.service";

type CatalogListRow = {
  product_id: string;
  product_name: string;
  barcode: string | null;
  central_stock: number | null;
  store_stock: number;
  purchase_price: number | null;
  sales_price: number | null;
  store_count: number | null;
  stock_value: number | null;
  total_count: number;
};

/** Per-store physical stock (product-level) + online variant stock summary. */
export async function getStockDetails(input?: {
  storeId?: string;
  allStores?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}): Promise<{ data: StockDetailRow[]; total: number; scope: "store" | "all" }> {
  await requireAdminOrManagerProfile();
  const supabase = await createSupabaseServerClient();
  const page = input?.page ?? 0;
  const limit = input?.limit ?? 50;
  const from = page * limit;
  const search = input?.search?.trim() || null;

  const allStores = input?.allStores === true;
  let storeId: string | null = null;
  if (!allStores) {
    storeId = await resolveErpStoreId(input?.storeId);
    if (!storeId) {
      return { data: [], total: 0, scope: "store" };
    }
  }

  const { data: rpcRows, error: rpcError } = await (
    supabase as unknown as {
      rpc: (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message: string } | null }>;
    }
  ).rpc("erp_store_inventory_catalog_list", {
    p_store_id: storeId,
    p_search: search,
    p_limit: limit,
    p_offset: from,
  });

  if (!rpcError && rpcRows && Array.isArray(rpcRows)) {
    const rows = rpcRows as CatalogListRow[];
    const total = rows.length > 0 ? Number(rows[0]!.total_count) : 0;
    const scope = allStores ? "all" : "store";
    const data: StockDetailRow[] = rows.map((row) => ({
      product_id: row.product_id,
      variant_id: null,
      product_name: row.product_name ?? "—",
      variant_name: null,
      central_stock: Number(row.central_stock ?? 0),
      store_stock: Number(row.store_stock ?? 0),
      purchase_price: row.purchase_price != null ? Number(row.purchase_price) : null,
      sales_price: row.sales_price != null ? Number(row.sales_price) : null,
      barcode: row.barcode,
      store_count: row.store_count != null ? Number(row.store_count) : undefined,
      stock_value: row.stock_value != null ? Number(row.stock_value) : undefined,
      scope,
    }));
    return { data, total, scope };
  }

  if (rpcError) {
    console.warn(
      "erp_store_inventory_catalog_list failed, using legacy stock details:",
      rpcError.message,
    );
  }

  if (allStores) {
    return { data: [], total: 0, scope: "all" };
  }

  if (!storeId) {
    return { data: [], total: 0, scope: "store" };
  }

  const { data: spiRows, error, count } = await supabase
    .from("store_product_inventory")
    .select("product_id, stock, purchase_price, sales_price", { count: "exact" })
    .eq("store_id", storeId)
    .order("updated_at", { ascending: false })
    .range(from, from + limit - 1);

  if (error) throw new Error(error.message);

  const productIds = (spiRows ?? []).map((r) => r.product_id);
  const productMap = new Map<
    string,
    {
      name: string | null;
      barcode: string | null;
      product: { price: unknown; purchase_price: unknown };
      variants: { price: unknown; purchase_price: unknown }[];
    }
  >();
  const onlineStockMap = new Map<string, number>();

  if (productIds.length > 0) {
    const [{ data: products }, { data: variants }] = await Promise.all([
      supabase
        .from("products")
        .select("id, name, barcode, price, purchase_price")
        .in("id", productIds),
      supabase
        .from("product_variants")
        .select("id, product_id, price, purchase_price")
        .in("product_id", productIds),
    ]);

    for (const p of products ?? []) {
      productMap.set(p.id, {
        name: p.name,
        barcode: p.barcode,
        product: { price: p.price, purchase_price: p.purchase_price },
        variants: [],
      });
    }

    for (const v of variants ?? []) {
      if (!v.product_id) continue;
      const entry = productMap.get(v.product_id);
      if (!entry) continue;
      entry.variants.push({
        price: v.price,
        purchase_price: v.purchase_price,
      });
    }

    const variantIds = (variants ?? []).map((v) => v.id);
    const variantToProduct = new Map(
      (variants ?? []).map((v) => [v.id, v.product_id]),
    );

    if (variantIds.length > 0) {
      const { data: onlineRows } = await supabase
        .from("inventory")
        .select("variant_id, stock")
        .eq("store_id", storeId)
        .in("variant_id", variantIds);

      for (const row of onlineRows ?? []) {
        const productId = variantToProduct.get(row.variant_id);
        if (!productId) continue;
        onlineStockMap.set(
          productId,
          (onlineStockMap.get(productId) ?? 0) + Number(row.stock ?? 0),
        );
      }
    }
  }

  let data: StockDetailRow[] = (spiRows ?? []).map((row) => {
    const product = productMap.get(row.product_id);
    const catalog = catalogPricingFromProductAndVariants(
      product?.product,
      product?.variants ?? [],
    );
    const storePurchase =
      row.purchase_price != null ? Number(row.purchase_price) : null;
    const storeSales = row.sales_price != null ? Number(row.sales_price) : null;
    return {
      product_id: row.product_id,
      variant_id: null,
      product_name: product?.name ?? "—",
      variant_name: null,
      central_stock: onlineStockMap.get(row.product_id) ?? 0,
      store_stock: Number(row.stock ?? 0),
      purchase_price: resolveStorePurchasePrice(storePurchase, catalog),
      sales_price: resolveStoreSalesPrice(storeSales, catalog),
      barcode: product?.barcode ?? null,
      scope: "store" as const,
    };
  });

  if (search) {
    const q = search.toLowerCase();
    data = data.filter(
      (r) =>
        r.product_name.toLowerCase().includes(q) ||
        (r.barcode?.toLowerCase().includes(q) ?? false),
    );
  }

  return { data, total: count ?? 0, scope: "store" };
}

export async function getStoreStockForProduct(
  storeId: string,
  productId: string,
): Promise<number> {
  const stocks = await getStoreStockForProducts(storeId, [productId]);
  return stocks[productId] ?? 0;
}

export async function getStoreStockForProducts(
  storeId: string,
  productIds: string[],
): Promise<Record<string, number>> {
  await requireAdminOrManagerProfile();
  const uniqueIds = [...new Set(productIds.filter(Boolean))];
  const stocks: Record<string, number> = {};
  for (const id of uniqueIds) stocks[id] = 0;
  if (uniqueIds.length === 0) return stocks;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("store_product_inventory")
    .select("product_id, stock")
    .eq("store_id", storeId)
    .in("product_id", uniqueIds);

  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    stocks[row.product_id] = Math.max(0, Math.floor(Number(row.stock ?? 0)));
  }
  return stocks;
}

/** @deprecated Use getStoreStockForProduct */
export async function getStoreStockForVariant(
  storeId: string,
  variantId: string,
): Promise<number> {
  await requireAdminOrManagerProfile();
  const supabase = await createSupabaseServerClient();

  const { data: variant } = await supabase
    .from("product_variants")
    .select("product_id")
    .eq("id", variantId)
    .maybeSingle();

  if (!variant?.product_id) return 0;
  return getStoreStockForProduct(storeId, variant.product_id);
}