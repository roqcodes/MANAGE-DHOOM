"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import type { ErpPaySlipListRow } from "@/common/erp/hr-types";
import { adminPatch } from "@/modules/admin/lib/admin-api-client";
import { actionErrorMessage } from "@/modules/admin/lib/form-submit-errors";
import {
  Modal,
  PrimaryBtn,
  SecondaryBtn,
} from "@/modules/admin/components/modal";
import {
  validateBeforeFormSave,
  formErrorsAdapter,
  FormValidationScope,
  useFormFieldValidation,
} from "@/modules/admin/ui";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorsFeedbackBridge } from "@/modules/feedback/components/errors-feedback-bridge";
import { formatCurrencyAmount } from "@/lib/format-currency";
import {
  computePaySlipNetSalary,
  paySlipDaysBetweenInclusive,
  validatePaySlipEditInput,
} from "@/modules/erp/lib/pay-slip-edit-validation";

export function PaySlipEditModal({
  row,
  onClose,
  onSaved,
}: {
  row: ErpPaySlipListRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal
      title="Edit pay slip"
      subtitle={`${row.employee_name ?? "Employee"} · ${row.payslip_number}`}
      onClose={onClose}
      size="md"
    >
      <FormValidationScope>
        <PaySlipEditModalForm row={row} onClose={onClose} onSaved={onSaved} />
      </FormValidationScope>
    </Modal>
  );
}

function PaySlipEditModalForm({
  row,
  onClose,
  onSaved,
}: {
  row: ErpPaySlipListRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const fieldValidation = useFormFieldValidation();
  const [basicSalary, setBasicSalary] = useState(String(row.basic_salary));
  const [allowance, setAllowance] = useState(String(row.allowance));
  const [fromDate, setFromDate] = useState(row.from_date);
  const [toDate, setToDate] = useState(row.to_date);
  const [daysCount, setDaysCount] = useState(String(row.days_count));
  const [error, setError] = useState<string | string[] | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const days = paySlipDaysBetweenInclusive(fromDate, toDate);
    if (days != null) {
      setDaysCount(String(days));
    }
  }, [fromDate, toDate]);

  const netPreview = useMemo(() => {
    const basic = Number(basicSalary);
    const allow = Number(allowance);
    return computePaySlipNetSalary(basic, allow);
  }, [basicSalary, allowance]);

  function handleSave() {
    setError(null);
    fieldValidation.clearFieldValidation();
    const basic = Number(basicSalary);
    const allow = Number(allowance);
    const days = parseInt(daysCount, 10);
    const validationMessage = validatePaySlipEditInput({
      basicSalary: basic,
      allowance: allow,
      daysCount: days,
      fromDate,
      toDate,
    });

    if (
      !validateBeforeFormSave(
        [
          {
            key: "basicSalary",
            ok: Number.isFinite(basic) && basic >= 0,
            message: "Enter a valid basic salary.",
          },
          {
            key: "allowance",
            ok: Number.isFinite(allow) && allow >= 0,
            message: "Enter a valid allowance.",
          },
          {
            key: "period",
            ok: validationMessage == null,
            message: validationMessage ?? "Invalid pay period.",
          },
        ],
        {
          markFieldValidationFailed: fieldValidation.markFieldValidationFailed,
          clearFieldValidation: fieldValidation.clearFieldValidation,
          setFormErrors: formErrorsAdapter(setError),
        },
      )
    ) {
      return;
    }

    startTransition(async () => {
      try {
        await adminPatch(`erp/pay-slips/${row.id}`, {
          basicSalary: basic,
          allowance: allow,
          daysCount: days,
          fromDate,
          toDate,
        });
        onSaved();
        onClose();
      } catch (err) {
        setError(actionErrorMessage(err, "Failed to save pay slip"));
      }
    });
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        handleSave();
      }}
    >
      <ErrorsFeedbackBridge errors={error} />
      <p className="text-sm text-muted-foreground">
        Adjust amounts for this payroll period. Paid slips cannot be edited; changes update salary
        balance and accrual journals together.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="pay-slip-basic">Basic salary</Label>
          <Input
            id="pay-slip-basic"
            type="number"
            min={0}
            step="0.001"
            value={basicSalary}
            onChange={(e) => setBasicSalary(e.target.value)}
            disabled={isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pay-slip-allowance">Allowance</Label>
          <Input
            id="pay-slip-allowance"
            type="number"
            min={0}
            step="0.001"
            value={allowance}
            onChange={(e) => setAllowance(e.target.value)}
            disabled={isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pay-slip-from">From</Label>
          <Input
            id="pay-slip-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            disabled={isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pay-slip-to">To</Label>
          <Input
            id="pay-slip-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            disabled={isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pay-slip-days">Days</Label>
          <Input
            id="pay-slip-days"
            type="number"
            min={1}
            value={daysCount}
            readOnly
            className="bg-muted"
          />
        </div>
        <div className="space-y-2">
          <Label>Net salary</Label>
          <div className="flex h-9 items-center rounded-md border border-input bg-muted/50 px-3 text-sm font-semibold tabular-nums">
            {Number.isFinite(netPreview) ? formatCurrencyAmount(netPreview) : "—"}
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <SecondaryBtn onClick={onClose} disabled={isPending}>
          Cancel
        </SecondaryBtn>
        <PrimaryBtn disabled={isPending} onClick={handleSave}>
          {isPending ? "Saving…" : "Save changes"}
        </PrimaryBtn>
      </div>
    </form>
  );
}