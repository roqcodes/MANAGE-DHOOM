"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import type { StoreInventoryViewScope } from "@/modules/erp/hooks/use-store-inventory-view-scope";

export function StoreInventoryViewStoreFilter({
  stores,
  value,
  onChange,
  className,
}: {
  stores: { id: string; name: string }[];
  value: string;
  onChange: (v: StoreInventoryViewScope) => void;
  className?: string;
}) {
  const label =
    value === "all"
      ? "All stores"
      : stores.find((s) => s.id === value)?.name ?? "Store";

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        if (!v) return;
        onChange(v === "all" ? "all" : v);
      }}
    >
      <SelectTrigger
        className={className ?? "h-9 w-[min(100%,13rem)]"}
        aria-label="View store"
      >
        <SelectValue placeholder="Store">{label}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value="all">All stores</SelectItem>
        {stores.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}