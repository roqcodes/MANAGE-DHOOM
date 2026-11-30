"use client";

import { formatCurrencyAmount } from "@/lib/format-currency";
import { Badge } from "@/components/ui/badge";

export function StockBadge({ value }: { value: number }) {
  const variant =
    value < 0 ? "destructive" : value === 0 ? "outline" : value < 10 ? "outline" : "secondary";
  return (
    <Badge variant={variant} className="tabular-nums">
      {value}
      {value < 0 ? " short" : null}
    </Badge>
  );
}

export function formatStoreInventoryMoney(n: number | null) {
  return n != null ? formatCurrencyAmount(n) : "—";
}

export function StoreInventoryMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card px-4 py-3.5 shadow-xs">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold tabular-nums tracking-tight text-foreground">
        {value}
      </p>
    </div>
  );
}

export function StoreInventoryStatGrid({
  title,
  items,
}: {
  title?: string;
  items: { label: string; value: string }[];
}) {
  return (
    <section className="space-y-2.5">
      {title ? (
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((item) => (
          <StoreInventoryMetric key={item.label} label={item.label} value={item.value} />
        ))}
      </div>
    </section>
  );
}