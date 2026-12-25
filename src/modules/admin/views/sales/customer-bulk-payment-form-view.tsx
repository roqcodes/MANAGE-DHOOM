"use client";

import { useId, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { ERP_CUSTOMER_PAYMENT_MODES, paymentModeLabel } from "@/common/erp/sales-types";
import { adminGet, adminPost } from "@/modules/admin/lib/admin-api-client";
import { usePaymentAccountOptions } from "@/modules/erp/components/use-payment-account-options";
import { formatCurrencyAmount } from "@/lib/format-currency";
import {
  AdminFormActions,
  AdminFormColumns,
  AdminFormField,
  AdminFormGrid,
  AdminFormSection,
  AdminFormShell,
  clearFormSubmitFeedback,
  CustomerSearchSelect,
  formErrorsAdapter,
  InvoiceSearchSelect,
  validateBeforeFormSave,
  type ErpFormViewBaseProps,
  useFormFieldValidation,
} from "@/modules/admin/ui";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ActiveStoreFormField,
  useActiveStoreFormField,
} from "@/modules/erp/components/use-active-store-form-field";
import { PaymentFormInlineAlert } from "@/modules/erp/components/payment-form-inline-alert";
import { useErpPaymentFormErrors } from "@/modules/erp/hooks/use-erp-payment-form-errors";
import {
  usePaymentFormAddLineBlocked,
  usePaymentFormSubmitBlocked,
} from "@/modules/erp/hooks/use-payment-form-submit-blocked";
import { parsePaymentAmount } from "@/lib/decimal-precision";
import {
  bankChargesWithinPaymentTotal,
  isUnallocatedLineId,
  resolveFifoOpeningRemainder,
  sumPaymentAmounts,
  unallocatedLineId,
  validatePaymentLinesBalance,
  validateSingleDocumentPaymentAmount,
} from "@/modules/erp/lib/payment-balance-validation";

type PendingLine = {
  invoiceId: string;
  invoiceNumber: string;
  userId: string;
  customerName: string | null;
  balanceDue: number;
  amount: number;
  receiptRef: string;
};

function mergePendingLines(prev: PendingLine[], incoming: PendingLine[]): PendingLine[] {
  const byInvoiceId = new Map<string, PendingLine>();

  for (const line of [...prev, ...incoming]) {
    const existing = byInvoiceId.get(line.invoiceId);
    if (!existing) {
      byInvoiceId.set(line.invoiceId, line);
      continue;
    }
    if (isUnallocatedLineId(line.invoiceId)) {
      const amount = existing.amount + line.amount;
      byInvoiceId.set(line.invoiceId, { ...existing, amount, balanceDue: amount });
      continue;
    }
    const amount = Math.min(existing.balanceDue, existing.amount + line.amount);
    byInvoiceId.set(line.invoiceId, { ...existing, amount });
  }

  return Array.from(byInvoiceId.values());
}

function withUnallocatedRemainder(
  fifoLines: PendingLine[],
  openingAmount: number,
  customerUserId: string,
  customerName: string | null,
  receiptRef: string,
): PendingLine[] {
  if (openingAmount <= 0) return fifoLines;
  const openingLine = {
      invoiceId: unallocatedLineId(customerUserId),
      invoiceNumber: "Opening / unallocated",
      userId: customerUserId,
      customerName,
      balanceDue: openingAmount,
      amount: openingAmount,
      receiptRef,
    };
  return [openingLine, ...fifoLines];
}

export type CustomerBulkPaymentFormViewProps = ErpFormViewBaseProps;

export function CustomerBulkPaymentFormView({
  variant = "page",
  open = true,
  onOpenChange,
  onSuccess,
}: CustomerBulkPaymentFormViewProps) {
  const router = useRouter();
  const formId = useId();
  const { stores, activeStoreId, storeId, setStoreId, effectiveStoreId, storeRequiredMessage } =
    useActiveStoreFormField({ mode: "create" });
  const [isPending, startTransition] = useTransition();
  const [isAddingLine, setIsAddingLine] = useState(false);
  const isModal = variant === "modal";
  const { inlineError, setFormError, notifyAmountIssue, clearFormError } =
    useErpPaymentFormErrors(isModal);
  const fieldValidation = useFormFieldValidation();

  const { data: accountOptions } = usePaymentAccountOptions(effectiveStoreId);
  const accounts = accountOptions?.depositAccounts ?? [];
  const expenseAccounts = accountOptions?.expenseAccounts ?? [];
  const [userId, setUserId] = useState("");
  const [customerLabel, setCustomerLabel] = useState("");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [invoiceLabel, setInvoiceLabel] = useState("");
  const [selectedInvoiceBalance, setSelectedInvoiceBalance] = useState(0);
  const [selectedInvoiceCustomer, setSelectedInvoiceCustomer] = useState<string | null>(null);
  const [lineAmount, setLineAmount] = useState("");
  const [receiptRef, setReceiptRef] = useState("");
  const [lines, setLines] = useState<PendingLine[]>([]);
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState<string>(ERP_CUSTOMER_PAYMENT_MODES[0]);
  const [accountId, setAccountId] = useState("");
  const [bankCharges, setBankCharges] = useState("");
  const [bankChargesAccountId, setBankChargesAccountId] = useState("");
  const [notes, setNotes] = useState("");

  const lineTotals = useMemo(
    () =>
      lines.reduce(
        (acc, l) => ({
          due: acc.due + l.balanceDue,
          paying: acc.paying + l.amount,
          remaining: acc.remaining + Math.max(0, l.balanceDue - l.amount),
        }),
        { due: 0, paying: 0, remaining: 0 },
      ),
    [lines],
  );
  const total = lineTotals.paying;
  const bankChargesAmount = parseFloat(bankCharges) || 0;

  const amountGuardInput = {
    inlineError,
    lineAmount,
    documentKind: "invoice" as const,
    selectedDocumentId: selectedInvoiceId,
    selectedDocumentBalance: selectedInvoiceBalance,
    selectedDocumentLabel: invoiceLabel,
    lines: lines.map((l) => ({
      amount: l.amount,
      balanceDue: l.balanceDue,
      label: l.invoiceNumber,
    })),
  };
  const submitBlocked = usePaymentFormSubmitBlocked(amountGuardInput);
  const addLineBlocked = usePaymentFormAddLineBlocked(amountGuardInput);

  function handleCancel() {
    if (isModal) {
      onOpenChange?.(false);
    } else {
      router.push("/admin/erp/customer-bulk-payments");
    }
  }

  function handleSuccessNavigate(batchId?: string) {
    clearFormSubmitFeedback({
      setFormErrors: formErrorsAdapter(setFormError),
      clearFieldValidation: fieldValidation.clearFieldValidation,
    });
    if (isModal) {
      onOpenChange?.(false);
      onSuccess?.(batchId);
      return;
    }
    router.push(
      batchId
        ? `/admin/erp/customer-bulk-payments/${encodeURIComponent(batchId)}`
        : "/admin/erp/customer-bulk-payments",
    );
  }

  async function buildFifoLines(
    amount: number,
    excludeInvoiceIds: string[],
    forUserId: string = userId,
  ): Promise<{ lines: PendingLine[]; remainingOpeningDue: number }> {
    if (!effectiveStoreId || !forUserId) return { lines: [], remainingOpeningDue: 0 };
    const exclude = excludeInvoiceIds.join(",");
    const res = await adminGet<{
      allocations: Array<{
        invoiceId?: string;
        invoice_id?: string;
        amount: number;
        invoiceNumber?: string;
        balanceDue?: number;
      }>;
      remainingOpeningDue?: number;
    }>(
      `erp/customer-bulk-payments?view=fifo&storeId=${encodeURIComponent(effectiveStoreId)}&userId=${encodeURIComponent(forUserId)}&amount=${amount}&exclude=${encodeURIComponent(exclude)}`,
    );
    const pending: PendingLine[] = [];

    for (const alloc of res.allocations) {
      const invoiceId = alloc.invoiceId ?? alloc.invoice_id;
      if (!invoiceId || excludeInvoiceIds.includes(invoiceId)) continue;
      pending.push({
        invoiceId,
        invoiceNumber: alloc.invoiceNumber ?? invoiceId,
        userId: forUserId,
        customerName: forUserId === userId ? customerLabel || null : null,
        balanceDue: Number(alloc.balanceDue ?? alloc.amount),
        amount: alloc.amount,
        receiptRef: receiptRef.trim(),
      });
    }

    return { lines: pending, remainingOpeningDue: Number(res.remainingOpeningDue ?? 0) };
  }

  async function addLine() {
    clearFormError();
    const amt = parsePaymentAmount(lineAmount);
    if (!amt || amt <= 0) return setFormError("Enter a positive amount.");
    if (!effectiveStoreId) return setFormError(storeRequiredMessage ?? "Store is required.");

    setIsAddingLine(true);
    try {
      if (!userId) {
        setFormError("Select a customer before applying FIFO or adding an invoice.");
        return;
      }

      if (!selectedInvoiceId) {
        const { lines: fifoLines, remainingOpeningDue } = await buildFifoLines(
          amt,
          lines.map((l) => l.invoiceId).filter((id) => !isUnallocatedLineId(id)),
        );
        const reservedOpening = sumPaymentAmounts(
          lines.filter((l) => isUnallocatedLineId(l.invoiceId) && l.userId === userId),
        );
        const resolved = resolveFifoOpeningRemainder(
          amt,
          fifoLines,
          remainingOpeningDue,
          reservedOpening,
          "invoice",
        );
        if (!resolved.ok) {
          notifyAmountIssue(resolved.message);
          return;
        }
        setLines((prev) =>
          mergePendingLines(
            prev,
            withUnallocatedRemainder(
              fifoLines,
              resolved.openingAmount,
              userId,
              customerLabel || null,
              receiptRef.trim(),
            ),
          ),
        );
        setLineAmount("");
        setFormError(null);
        return;
      }

      if (lines.some((l) => l.invoiceId === selectedInvoiceId)) {
        setFormError("Invoice already added.");
        return;
      }
      const exceedsMsg = validateSingleDocumentPaymentAmount(
        amt,
        selectedInvoiceBalance,
        "invoice",
        invoiceLabel,
      );
      if (exceedsMsg) {
        notifyAmountIssue(exceedsMsg);
        return;
      }
      setLines((prev) =>
        mergePendingLines(prev, [
          {
            invoiceId: selectedInvoiceId,
            invoiceNumber: invoiceLabel,
            userId,
            customerName: selectedInvoiceCustomer ?? (customerLabel || null),
            balanceDue: selectedInvoiceBalance,
            amount: amt,
            receiptRef: receiptRef.trim(),
          },
        ]),
      );
      setLineAmount("");
      setReceiptRef("");
      setSelectedInvoiceId("");
      setInvoiceLabel("");
      setSelectedInvoiceBalance(0);
      setSelectedInvoiceCustomer(null);
      setFormError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to add invoice payment.");
    } finally {
      setIsAddingLine(false);
    }
  }

  function removeLine(invoiceId: string) {
    setLines((prev) => prev.filter((l) => l.invoiceId !== invoiceId));
  }

  async function validateBulkOpeningByCustomer(
    pendingLines: PendingLine[],
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    const byUser = new Map<string, PendingLine[]>();
    for (const line of pendingLines) {
      const bucket = byUser.get(line.userId) ?? [];
      bucket.push(line);
      byUser.set(line.userId, bucket);
    }

    for (const [partyUserId, userLines] of byUser) {
      const documentLines = userLines.filter((l) => !isUnallocatedLineId(l.invoiceId));
      const paymentTotal = sumPaymentAmounts(userLines);
      const reservedOpening = sumPaymentAmounts(
        userLines.filter((l) => isUnallocatedLineId(l.invoiceId)),
      );
      if (reservedOpening <= 0) continue;

      const { remainingOpeningDue } = await buildFifoLines(
        reservedOpening,
        documentLines.map((l) => l.invoiceId),
        partyUserId,
      );
      const openingCheck = resolveFifoOpeningRemainder(
        paymentTotal,
        documentLines,
        remainingOpeningDue,
        0,
        "invoice",
      );
      if (!openingCheck.ok) {
        return openingCheck;
      }
    }

    return { ok: true };
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const fifoOnlyAmount = parsePaymentAmount(lineAmount);
    const useFifoAutoAllocate = lines.length === 0 && userId && fifoOnlyAmount > 0;
    const paymentTotal = useFifoAutoAllocate ? fifoOnlyAmount : total;

    const documentLines = lines.filter((l) => !isUnallocatedLineId(l.invoiceId));
    const linesBalanceErr = validatePaymentLinesBalance(
      documentLines.map((l) => ({
        amount: l.amount,
        balanceDue: l.balanceDue,
        label: l.invoiceNumber,
      })),
      "invoice",
    );
    if (!useFifoAutoAllocate && linesBalanceErr) {
      notifyAmountIssue(linesBalanceErr);
      return;
    }
    if (
      !validateBeforeFormSave(
        [
          {
            key: "lines",
            label: "Invoice payments",
            ok: useFifoAutoAllocate || lines.length > 0,
            message:
              "Add at least one invoice payment, or select a customer and amount to allocate FIFO.",
          },
          { key: "accountId", label: "Deposit to", ok: Boolean(accountId) },
          {
            key: "store",
            label: "Store",
            ok: Boolean(effectiveStoreId),
            message: storeRequiredMessage ?? undefined,
          },
          {
            key: "bankCharges",
            ok: bankChargesWithinPaymentTotal(bankChargesAmount, paymentTotal),
            message: "Bank charges must be less than total payment.",
          },
          {
            key: "bankChargesAccountId",
            label: "Bank charges account",
            ok: bankChargesAmount <= 0 || Boolean(bankChargesAccountId),
          },
        ],
        {
          markFieldValidationFailed: fieldValidation.markFieldValidationFailed,
          clearFieldValidation: fieldValidation.clearFieldValidation,
          setFormErrors: formErrorsAdapter(setFormError),
        },
      )
    ) {
      return;
    }

    startTransition(async () => {
      try {
        let pendingLines = lines;
        if (useFifoAutoAllocate) {
          const { lines: fifoLines, remainingOpeningDue } = await buildFifoLines(
            fifoOnlyAmount,
            [],
          );
          const resolved = resolveFifoOpeningRemainder(
            fifoOnlyAmount,
            fifoLines,
            remainingOpeningDue,
            0,
            "invoice",
          );
          if (!resolved.ok) {
            notifyAmountIssue(resolved.message);
            return;
          }
          pendingLines = withUnallocatedRemainder(
            fifoLines,
            resolved.openingAmount,
            userId,
            customerLabel || null,
            receiptRef.trim(),
          );
        } else {
          const openingCheck = await validateBulkOpeningByCustomer(pendingLines);
          if (!openingCheck.ok) {
            notifyAmountIssue(openingCheck.message);
            return;
          }
        }
        const res = await adminPost<{ batchId: string }>("erp/customer-bulk-payments", {
          storeId: effectiveStoreId,
          paymentDate,
          paymentMode,
          accountId,
          bankCharges: bankChargesAmount,
          bankChargesAccountId: bankChargesAmount > 0 ? bankChargesAccountId : undefined,
          notes: notes || undefined,
          lines: pendingLines.map((l) =>
            isUnallocatedLineId(l.invoiceId)
              ? {
                  userId: l.userId,
                  amount: l.amount,
                  receiptRef: l.receiptRef || undefined,
                }
              : {
                  invoiceId: l.invoiceId,
                  userId: l.userId,
                  amount: l.amount,
                  receiptRef: l.receiptRef || undefined,
                },
          ),
        });
        handleSuccessNavigate(res.batchId);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : "Failed to save bulk payment.");
      }
    });
  }

  if (isModal && !open) return null;

  const title = "Bulk payment";
  const footer = isModal ? (
    <AdminFormActions
      formId={formId}
      onCancel={handleCancel}
      submitLabel="Save bulk payment"
      pending={isPending}
      submitDisabled={submitBlocked}
    />
  ) : undefined;

  return (
    <AdminFormShell
      variant={variant}
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description="Apply one deposit across multiple customer invoices."
      backHref="/admin/erp/customer-bulk-payments"
      breadcrumb={[
        { label: "Payment bulk", href: "/admin/erp/customer-bulk-payments" },
        { label: "Add bulk payment" },
      ]}
      size="landscape"
      formId={formId}
      footer={footer}
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
        <AdminFormColumns cols={2} columnRatio="2:1">
          <AdminFormSection title="Payment details">
            <AdminFormGrid cols={3}>
              <AdminFormField label="Store" required>
                <ActiveStoreFormField
                  mode="create"
                  stores={stores}
                  activeStoreId={activeStoreId}
                  storeId={storeId}
                  onStoreIdChange={setStoreId}
                  label=""
                />
              </AdminFormField>
              <AdminFormField label="Payment date" required>
                <Input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </AdminFormField>
              <AdminFormField label="Payment mode">
                <select
                  className="h-9 w-full rounded-md border px-3 text-sm"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                >
                  {ERP_CUSTOMER_PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {paymentModeLabel(m)}
                    </option>
                  ))}
                </select>
              </AdminFormField>
              <AdminFormField label="Deposit to" required>
                <select
                  className="h-9 w-full rounded-md border px-3 text-sm"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  required
                >
                  <option value="">Select account</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </AdminFormField>
              <AdminFormField label="Bank charges">
                <Input
                  type="number"
                  step="0.01"
                  value={bankCharges}
                  onChange={(e) => setBankCharges(e.target.value)}
                />
              </AdminFormField>
              <AdminFormField label="Bank charges account">
                <select
                  className="h-9 w-full rounded-md border px-3 text-sm"
                  value={bankChargesAccountId}
                  onChange={(e) => setBankChargesAccountId(e.target.value)}
                >
                  <option value="">Select expense account</option>
                  {expenseAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </AdminFormField>
              <AdminFormField label="Notes" className="sm:col-span-2 lg:col-span-3">
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
              </AdminFormField>
            </AdminFormGrid>
          </AdminFormSection>

          <AdminFormSection title="Add invoice payment">
            <AdminFormGrid cols={1}>
              <AdminFormField
                label="Customer"
                required
                hint="Switch customer to add another account's invoices — added lines stay in the table below."
              >
                <CustomerSearchSelect
                  value={userId || null}
                  selectedLabel={customerLabel || undefined}
                  disabled={!effectiveStoreId}
                  onChange={(id, option) => {
                    const prevUserId = userId;
                    const nextUserId = id ?? "";
                    setUserId(nextUserId);
                    if (option?.label !== undefined) {
                      setCustomerLabel(option.label);
                    } else if (!nextUserId) {
                      setCustomerLabel("");
                    }
                    if (nextUserId !== prevUserId) {
                      setSelectedInvoiceId("");
                      setInvoiceLabel("");
                      setSelectedInvoiceBalance(0);
                      setSelectedInvoiceCustomer(null);
                      setLineAmount("");
                    }
                  }}
                />
              </AdminFormField>
              <AdminFormField
                label="Invoice"
                hint="Optional — leave empty to apply FIFO (opening first, then oldest invoice due)."
              >
                <InvoiceSearchSelect
                  key={userId || "no-customer"}
                  value={selectedInvoiceId || null}
                  selectedLabel={invoiceLabel || undefined}
                  storeId={effectiveStoreId || undefined}
                  userId={userId || undefined}
                  openOnly
                  disabled={!effectiveStoreId || !userId}
                  onChange={(id, option) => {
                    setSelectedInvoiceId(id ?? "");
                    setInvoiceLabel(option?.label ?? "");
                    setSelectedInvoiceCustomer(option?.sublabel ?? null);
                    const balance = option?.amount ?? 0;
                    setSelectedInvoiceBalance(balance);
                    if (id && balance > 0) setLineAmount(String(balance));
                    if (!id) setLineAmount("");
                  }}
                />
              </AdminFormField>
              {selectedInvoiceId ? (
                <p className="text-sm text-muted-foreground">
                  Balance due: {formatCurrencyAmount(selectedInvoiceBalance)}
                  {selectedInvoiceCustomer ? ` · ${selectedInvoiceCustomer}` : ""}
                </p>
              ) : null}
              <AdminFormField label="Receipt #">
                <Input
                  placeholder="Receipt #"
                  value={receiptRef}
                  onChange={(e) => setReceiptRef(e.target.value)}
                />
              </AdminFormField>
              <AdminFormField label="Amount">
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    placeholder="Amount"
                    value={lineAmount}
                    onChange={(e) => {
                      setLineAmount(e.target.value);
                      clearFormError();
                    }}
                    onBlur={() => {
                      if (!selectedInvoiceId) return;
                      const amt = parseFloat(lineAmount);
                      const msg = validateSingleDocumentPaymentAmount(
                        amt,
                        selectedInvoiceBalance,
                        "invoice",
                        invoiceLabel,
                      );
                      if (msg) notifyAmountIssue(msg);
                    }}
                    className="min-w-0 flex-1"
                    disabled={isAddingLine}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0 min-w-[6.5rem] justify-center"
                    disabled={
                      isAddingLine || !effectiveStoreId || addLineBlocked
                    }
                    onClick={() => void addLine()}
                  >
                    {isAddingLine ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                        <span className="sr-only">Adding…</span>
                      </>
                    ) : selectedInvoiceId ? (
                      "Add invoice"
                    ) : (
                      "Apply FIFO"
                    )}
                  </Button>
                </div>
              </AdminFormField>
            </AdminFormGrid>
          </AdminFormSection>
        </AdminFormColumns>

        {lines.length > 0 ? (
          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Receipt #</TableHead>
                    <TableHead className="text-right">Due</TableHead>
                    <TableHead className="text-right">Paying</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((l) => (
                    <TableRow key={l.invoiceId}>
                      <TableCell>{l.invoiceNumber}</TableCell>
                      <TableCell>{l.customerName ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{l.receiptRef || "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrencyAmount(l.balanceDue)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrencyAmount(l.amount)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatCurrencyAmount(Math.max(0, l.balanceDue - l.amount))}
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          className="text-xs text-rose-600"
                          onClick={() => removeLine(l.invoiceId)}
                        >
                          Remove
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={3} className="text-right text-base font-semibold">
                      Total
                    </TableCell>
                    <TableCell className="text-right text-base font-medium tabular-nums">
                      {formatCurrencyAmount(lineTotals.due)}
                    </TableCell>
                    <TableCell className="text-right text-base font-bold tabular-nums">
                      {formatCurrencyAmount(lineTotals.paying)}
                    </TableCell>
                    <TableCell className="text-right text-base font-medium tabular-nums text-muted-foreground">
                      {formatCurrencyAmount(lineTotals.remaining)}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
            </CardContent>
          </Card>
        ) : null}

        <PaymentFormInlineAlert message={inlineError} />

        {!isModal ? (
          <div className="flex gap-2">
            <Link
              href="/admin/erp/customer-bulk-payments"
              className={buttonVariants({ variant: "outline" })}
            >
              Cancel
            </Link>
            <Button type="submit" disabled={isPending || submitBlocked}>
              {isPending ? "Saving…" : "Save bulk payment"}
            </Button>
          </div>
        ) : null}
      </form>
    </AdminFormShell>
  );
}
