"use client";

import type { StoreInventoryProductDetail } from "@/common/erp/store-inventory-types";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AdminDataTable,
  AdminTableBody,
  AdminTableCell,
  AdminTableHeader,
  AdminTableLink,
  AdminTableRow,
} from "@/modules/admin/ui";
import {
  formatStoreInventoryMoney,
  StoreInventoryStatGrid,
} from "@/modules/erp/components/store-inventory-shared";
import { cn } from "@/lib/utils";

export function StoreInventoryActivityTabList({ className }: { className?: string }) {
  return (
    <TabsList
      className={cn(
        "h-9 w-full max-w-full justify-start overflow-x-auto",
        className,
      )}
    >
      <TabsTrigger value="purchases" className="shrink-0 px-3 text-xs sm:px-4 sm:text-sm">
        Purchases
      </TabsTrigger>
      <TabsTrigger value="sales" className="shrink-0 px-3 text-xs sm:px-4 sm:text-sm">
        Sales
      </TabsTrigger>
      <TabsTrigger value="sales-returns" className="shrink-0 px-3 text-xs sm:px-4 sm:text-sm">
        Sales returns
      </TabsTrigger>
      <TabsTrigger value="vendor-returns" className="shrink-0 px-3 text-xs sm:px-4 sm:text-sm">
        Vendor returns
      </TabsTrigger>
      <TabsTrigger value="movements" className="shrink-0 px-3 text-xs sm:px-4 sm:text-sm">
        Movements
      </TabsTrigger>
    </TabsList>
  );
}

export function StoreInventoryProductActivityPanels({
  detail,
}: {
  detail: StoreInventoryProductDetail;
}) {
  const fmt = formatStoreInventoryMoney;

  return (
    <>
      <TabsContent value="purchases" className="mt-0 space-y-4">
        <StoreInventoryStatGrid
          title="Purchase summary"
          items={[
            { label: "Min (net)", value: fmt(detail.purchase.minUnitCost) },
            { label: "Max (net)", value: fmt(detail.purchase.maxUnitCost) },
            { label: "Avg (net)", value: fmt(detail.purchase.avgUnitCost) },
            { label: "Qty purchased", value: String(detail.purchase.totalQtyPurchased) },
          ]}
        />
        <AdminDataTable>
          <AdminTableHeader>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Bill
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Date
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Vendor
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Qty
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Rate
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Landed
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Net unit
            </AdminTableCell>
          </AdminTableHeader>
          <AdminTableBody>
            {detail.purchase.recent.length === 0 ? (
              <AdminTableRow>
                <AdminTableCell className="px-4 py-6 text-muted-foreground">
                  No purchase lines for this store.
                </AdminTableCell>
              </AdminTableRow>
            ) : (
              detail.purchase.recent.map((row) => (
                <AdminTableRow key={row.lineId}>
                  <AdminTableCell className="px-4 py-3">
                    <AdminTableLink href={`/admin/erp/purchase-bills/${row.billId}`}>
                      {row.billNumber}
                    </AdminTableLink>
                  </AdminTableCell>
                  <AdminTableCell className="px-4 py-3 text-muted-foreground">{row.billDate}</AdminTableCell>
                  <AdminTableCell className="px-4 py-3">{row.vendorName ?? "—"}</AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {row.quantity}
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {fmt(row.unitPrice)}
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {row.landedCostAllocated != null && row.landedCostAllocated > 0
                      ? fmt(row.landedCostAllocated)
                      : "—"}
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums font-medium">
                    {fmt(row.netUnitAcquisitionCost ?? row.loadedUnitCost ?? row.unitPrice)}
                  </AdminTableCell>
                </AdminTableRow>
              ))
            )}
          </AdminTableBody>
        </AdminDataTable>
      </TabsContent>

      <TabsContent value="sales" className="mt-0 space-y-4">
        <StoreInventoryStatGrid
          title="Sales summary"
          items={[
            { label: "Min price", value: fmt(detail.sales.minUnitPrice) },
            { label: "Max price", value: fmt(detail.sales.maxUnitPrice) },
            { label: "Avg (weighted)", value: fmt(detail.sales.avgUnitPrice) },
            { label: "Qty sold", value: String(detail.sales.totalQtySold) },
          ]}
        />
        <AdminDataTable>
          <AdminTableHeader>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Invoice
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Date
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Customer
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Qty
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Unit
            </AdminTableCell>
          </AdminTableHeader>
          <AdminTableBody>
            {detail.sales.recent.length === 0 ? (
              <AdminTableRow>
                <AdminTableCell className="px-4 py-6 text-muted-foreground">
                  No sales lines for this store.
                </AdminTableCell>
              </AdminTableRow>
            ) : (
              detail.sales.recent.map((row) => (
                <AdminTableRow key={row.lineId}>
                  <AdminTableCell className="px-4 py-3">
                    <AdminTableLink href={`/admin/erp/invoices/${row.invoiceId}`}>
                      {row.invoiceNumber}
                    </AdminTableLink>
                  </AdminTableCell>
                  <AdminTableCell className="px-4 py-3 text-muted-foreground">{row.invoiceDate}</AdminTableCell>
                  <AdminTableCell className="px-4 py-3">{row.customerName ?? "—"}</AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {row.quantity}
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {fmt(row.unitPrice)}
                  </AdminTableCell>
                </AdminTableRow>
              ))
            )}
          </AdminTableBody>
        </AdminDataTable>
      </TabsContent>

      <TabsContent value="sales-returns" className="mt-0 space-y-4">
        <StoreInventoryStatGrid
          title="Sales return summary"
          items={[
            { label: "Min price", value: fmt(detail.salesReturns.minUnitPrice) },
            { label: "Max price", value: fmt(detail.salesReturns.maxUnitPrice) },
            { label: "Avg (weighted)", value: fmt(detail.salesReturns.avgUnitPrice) },
            { label: "Qty returned", value: String(detail.salesReturns.totalQtyReturned) },
          ]}
        />
        <AdminDataTable>
          <AdminTableHeader>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Credit note
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Date
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Customer
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Qty
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Unit
            </AdminTableCell>
          </AdminTableHeader>
          <AdminTableBody>
            {detail.salesReturns.recent.length === 0 ? (
              <AdminTableRow>
                <AdminTableCell className="px-4 py-6 text-muted-foreground">
                  No sales return lines for this store.
                </AdminTableCell>
              </AdminTableRow>
            ) : (
              detail.salesReturns.recent.map((row) => (
                <AdminTableRow key={row.lineId}>
                  <AdminTableCell className="px-4 py-3">
                    <AdminTableLink href={`/admin/erp/credit-notes/${row.creditNoteId}`}>
                      {row.creditNoteNumber}
                    </AdminTableLink>
                  </AdminTableCell>
                  <AdminTableCell className="px-4 py-3 text-muted-foreground">{row.creditNoteDate}</AdminTableCell>
                  <AdminTableCell className="px-4 py-3">{row.customerName ?? "—"}</AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {row.quantity}
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {fmt(row.unitPrice)}
                  </AdminTableCell>
                </AdminTableRow>
              ))
            )}
          </AdminTableBody>
        </AdminDataTable>
      </TabsContent>

      <TabsContent value="vendor-returns" className="mt-0 space-y-4">
        <StoreInventoryStatGrid
          title="Vendor return summary"
          items={[
            { label: "Min price", value: fmt(detail.vendorReturns.minUnitPrice) },
            { label: "Max price", value: fmt(detail.vendorReturns.maxUnitPrice) },
            { label: "Avg (weighted)", value: fmt(detail.vendorReturns.avgUnitPrice) },
            { label: "Qty returned", value: String(detail.vendorReturns.totalQtyReturned) },
          ]}
        />
        <AdminDataTable>
          <AdminTableHeader>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Vendor credit
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Date
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Vendor
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Qty
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Unit
            </AdminTableCell>
          </AdminTableHeader>
          <AdminTableBody>
            {detail.vendorReturns.recent.length === 0 ? (
              <AdminTableRow>
                <AdminTableCell className="px-4 py-6 text-muted-foreground">
                  No vendor return lines for this store.
                </AdminTableCell>
              </AdminTableRow>
            ) : (
              detail.vendorReturns.recent.map((row) => (
                <AdminTableRow key={row.lineId}>
                  <AdminTableCell className="px-4 py-3">
                    <AdminTableLink href={`/admin/erp/vendor-credits/${row.vendorCreditId}`}>
                      {row.creditNumber}
                    </AdminTableLink>
                  </AdminTableCell>
                  <AdminTableCell className="px-4 py-3 text-muted-foreground">{row.creditDate}</AdminTableCell>
                  <AdminTableCell className="px-4 py-3">{row.vendorName ?? "—"}</AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {row.quantity}
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {fmt(row.unitPrice)}
                  </AdminTableCell>
                </AdminTableRow>
              ))
            )}
          </AdminTableBody>
        </AdminDataTable>
      </TabsContent>

      <TabsContent value="movements" className="mt-0">
        <AdminDataTable>
          <AdminTableHeader>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              When
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Type
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Qty
            </AdminTableCell>
            <AdminTableCell align="right" className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Price
            </AdminTableCell>
            <AdminTableCell className="px-4 py-2.5 text-xs font-medium text-muted-foreground">
              Reason
            </AdminTableCell>
          </AdminTableHeader>
          <AdminTableBody>
            {detail.movements.length === 0 ? (
              <AdminTableRow>
                <AdminTableCell className="px-4 py-6 text-muted-foreground">
                  No stock movements recorded.
                </AdminTableCell>
              </AdminTableRow>
            ) : (
              detail.movements.map((m) => (
                <AdminTableRow key={m.id}>
                  <AdminTableCell className="px-4 py-3 text-muted-foreground">
                    {m.createdAt.slice(0, 16).replace("T", " ")}
                  </AdminTableCell>
                  <AdminTableCell className="px-4 py-3">{m.type}</AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {m.quantity}
                  </AdminTableCell>
                  <AdminTableCell align="right" className="px-4 py-3 tabular-nums">
                    {fmt(m.transactionPrice)}
                  </AdminTableCell>
                  <AdminTableCell className="max-w-[14rem] truncate px-4 py-3">
                    {m.reason ?? m.referenceType ?? "—"}
                  </AdminTableCell>
                </AdminTableRow>
              ))
            )}
          </AdminTableBody>
        </AdminDataTable>
      </TabsContent>
    </>
  );
}

export function StoreInventoryProductActivity({
  detail,
}: {
  detail: StoreInventoryProductDetail;
}) {
  return (
    <Tabs defaultValue="purchases" className="w-full gap-3">
      <StoreInventoryActivityTabList />
      <StoreInventoryProductActivityPanels detail={detail} />
    </Tabs>
  );
}