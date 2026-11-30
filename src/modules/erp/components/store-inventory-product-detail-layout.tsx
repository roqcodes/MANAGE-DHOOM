"use client";

import type { ReactNode } from "react";
import { Barcode, Package, Store } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  ErpPartyDetailMetricGrid,
  ErpPartySummaryMetricCard,
} from "@/modules/admin/ui";

export type StoreInventoryMetricItem = {
  label: string;
  value: string;
  tone?: "default" | "primary" | "muted";
};

export function StoreInventoryProductIdentityCard({
  productName,
  barcode,
  catalogPurchase,
  catalogSales,
  scopeLabel,
}: {
  productName: string;
  barcode: string | null;
  catalogPurchase: string;
  catalogSales: string;
  scopeLabel: string;
}) {
  return (
    <Card className="border border-border ring-0">
      <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 text-muted-foreground"
              aria-hidden
            >
              <Package className="size-5" />
            </div>
            <Badge variant="outline" className="font-normal">
              <Store className="mr-1 size-3" aria-hidden />
              {scopeLabel}
            </Badge>
            {barcode ? (
              <Badge variant="secondary" className="font-mono font-normal">
                <Barcode className="mr-1 size-3" aria-hidden />
                {barcode}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            Catalog purchase <span className="font-medium tabular-nums text-foreground">{catalogPurchase}</span>
            <span className="mx-2 text-border">·</span>
            Catalog list <span className="font-medium tabular-nums text-foreground">{catalogSales}</span>
          </p>
          <p className="sr-only">Product {productName}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export function StoreInventoryDetailMetrics({
  primary,
  secondary,
}: {
  primary: StoreInventoryMetricItem[];
  secondary?: StoreInventoryMetricItem[];
}) {
  return (
    <div className="space-y-3">
      <ErpPartyDetailMetricGrid>
        {primary.map((item) => (
          <ErpPartySummaryMetricCard
            key={item.label}
            label={item.label}
            value={item.value}
            tone={item.tone}
          />
        ))}
      </ErpPartyDetailMetricGrid>
      {secondary && secondary.length > 0 ? (
        <ErpPartyDetailMetricGrid>
          {secondary.map((item) => (
            <ErpPartySummaryMetricCard
              key={item.label}
              label={item.label}
              value={item.value}
              tone={item.tone ?? "muted"}
            />
          ))}
        </ErpPartyDetailMetricGrid>
      ) : null}
    </div>
  );
}

export function StoreInventoryDetailSection({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border pb-2">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-foreground">{title}</h2>
          {description ? (
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      <div className="rounded-lg border border-border bg-card shadow-xs">{children}</div>
    </section>
  );
}