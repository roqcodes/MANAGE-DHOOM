import "server-only";

import { requireAdminOrManagerProfile } from "@/modules/admin/services/rbac.service";
import { createSupabaseServerClient } from "@/lib/integrations/supabase/server";
import { listActiveStores } from "@/modules/erp/services/store-context.service";

export type ProductStoreWiseStockRow = {
  storeId: string;
  storeName: string;
  stock: number;
};

type RatesRow = {
  store_id: string;
  store_name: string;
  on_hand: number;
};

/** Physical stock per accessible store (`store_product_inventory`). */
export async function listProductStoreWiseStock(
  productId: string,
): Promise<ProductStoreWiseStockRow[]> {
  await requireAdminOrManagerProfile();
  const supabase = await createSupabaseServerClient();

  const rpcClient = supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  };

  const { data: rates, error: ratesError } = await rpcClient.rpc(
    "erp_store_inventory_product_store_rates",
    { p_product_id: productId },
  );

  if (!ratesError && Array.isArray(rates)) {
    return (rates as RatesRow[])
      .map((row) => ({
        storeId: row.store_id,
        storeName: row.store_name,
        stock: Number(row.on_hand ?? 0),
      }))
      .sort((a, b) => a.storeName.localeCompare(b.storeName));
  }

  const stores = await listActiveStores();
  if (stores.length === 0) return [];

  const { data: spiRows, error: spiError } = await supabase
    .from("store_product_inventory")
    .select("store_id, stock")
    .eq("product_id", productId)
    .in(
      "store_id",
      stores.map((s) => s.id),
    );

  if (spiError) throw new Error(spiError.message);

  const stockByStore = new Map<string, number>();
  for (const row of spiRows ?? []) {
    stockByStore.set(row.store_id, Number(row.stock ?? 0));
  }

  return stores
    .map((store) => ({
      storeId: store.id,
      storeName: store.name,
      stock: stockByStore.get(store.id) ?? 0,
    }))
    .sort((a, b) => a.storeName.localeCompare(b.storeName));
}