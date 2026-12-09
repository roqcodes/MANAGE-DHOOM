"use client";

import type { ReportColumn } from "@/common/erp/report-types";
import { TableCell } from "@/components/ui/table";
import { AdminTableCell, AdminTableRow } from "@/modules/admin/ui";
import { cn } from "@/lib/utils";
import {
  columnAggregateMode,
  computeColumnAggregates,
  formatAggregateCell,
  hasAggregatableColumns,
} from "./report-summaries";

export function ReportTableTotalsRow({
  columns,
  rows,
  label = "Total",
  labelColumnKey,
  sumColumnKeys,
  leadingSpacerCells = 0,
}: {
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  label?: string;
  /** When set, the label is shown in this column instead of the first column. */
  labelColumnKey?: string;
  /** When set, only these columns show summed values; other columns are blank. */
  sumColumnKeys?: string[];
  /** Extra empty cells before data columns (e.g. expand toggle column). */
  leadingSpacerCells?: number;
}) {
  const summableKeys = sumColumnKeys?.length ? sumColumnKeys : null;
  const hasFooter =
    rows.length > 0 &&
    (summableKeys
      ? summableKeys.some((key) => columns.some((c) => c.key === key))
      : hasAggregatableColumns(columns));
  if (!hasFooter) return null;

  const aggregates = computeColumnAggregates(columns, rows);

  return (
    <AdminTableRow className="bg-muted/50 font-semibold hover:bg-muted/50">
      {leadingSpacerCells > 0 ? (
        <TableCell colSpan={leadingSpacerCells} className="w-8 p-2 align-middle" />
      ) : null}
      {columns.map((col, idx) => {
        const showLabel = labelColumnKey ? col.key === labelColumnKey : idx === 0;
        const shouldSum = summableKeys
          ? summableKeys.includes(col.key)
          : columnAggregateMode(col) !== "none";
        const emptyCell = summableKeys ? "" : "—";

        return (
          <AdminTableCell
            key={col.key}
            className={cn(col.align === "right" ? "text-right tabular-nums" : undefined)}
          >
            {showLabel
              ? label
              : shouldSum && aggregates[col.key]
                ? formatAggregateCell(col, aggregates[col.key])
                : emptyCell}
          </AdminTableCell>
        );
      })}
    </AdminTableRow>
  );
}
