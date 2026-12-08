"use client";

import type { ProductStoreWiseStockRow } from "@/modules/products/services/product-store-stock.service";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StockBadge } from "@/modules/erp/components/store-inventory-shared";

export function ProductStoreWiseStockSection({
  rows,
}: {
  rows: ProductStoreWiseStockRow[];
}) {
  const total = rows.reduce((sum, r) => sum + r.stock, 0);

  return (
    <Card className="border border-border ring-0">
      <CardHeader className="border-b border-border">
        <CardTitle>Store wise stock</CardTitle>
        <CardDescription>
          On-hand quantity per store ({total.toLocaleString("en-IN")} total across{" "}
          {rows.length} store{rows.length !== 1 ? "s" : ""}).
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-4">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No stores available.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Store</TableHead>
                <TableHead className="text-right">Available stock</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.storeId}>
                  <TableCell className="font-medium">{row.storeName}</TableCell>
                  <TableCell className="text-right">
                    <StockBadge value={row.stock} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}