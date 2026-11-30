"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useErpStores } from "@/modules/erp/components/use-erp-stores";

export type StoreInventoryViewScope = "all" | string;

export function useStoreInventoryViewScope() {
  const { stores, activeStoreId, loading: erpContextLoading } = useErpStores();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const multiStore = stores.length > 1;
  const showViewStoreFilter = stores.length > 0;
  const urlView = searchParams.get("viewStore");

  const viewScope: StoreInventoryViewScope = useMemo(() => {
    if (urlView === "all") return "all";
    if (urlView && stores.some((s) => s.id === urlView)) return urlView;
    return activeStoreId || "";
  }, [urlView, stores, activeStoreId]);

  const isAllStores = viewScope === "all";

  const setViewScope = useCallback(
    (next: StoreInventoryViewScope) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "all") {
        params.set("viewStore", "all");
      } else if (next === activeStoreId) {
        params.delete("viewStore");
      } else {
        params.set("viewStore", next);
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [searchParams, router, pathname, activeStoreId],
  );

  const selectValue = useMemo(() => {
    if (isAllStores) return "all";
    const preferred =
      viewScope !== "all" && viewScope ? viewScope : activeStoreId;
    if (preferred && stores.some((s) => s.id === preferred)) return preferred;
    if (activeStoreId && stores.some((s) => s.id === activeStoreId)) {
      return activeStoreId;
    }
    return stores[0]?.id ?? "all";
  }, [isAllStores, viewScope, activeStoreId, stores]);

  const viewStoreLabel = useMemo(() => {
    if (isAllStores) return "All stores";
    const id = selectValue !== "all" ? selectValue : activeStoreId;
    return stores.find((s) => s.id === id)?.name ?? "Store";
  }, [isAllStores, selectValue, activeStoreId, stores]);

  return {
    stores,
    activeStoreId,
    multiStore,
    showViewStoreFilter,
    viewScope,
    isAllStores,
    selectValue,
    viewStoreLabel,
    setViewScope,
    erpContextLoading,
  };
}