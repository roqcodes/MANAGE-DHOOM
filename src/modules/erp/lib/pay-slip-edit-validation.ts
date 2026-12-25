import { PAYMENT_BALANCE_TOLERANCE } from "@/modules/erp/lib/payment-balance-validation";

export function computePaySlipNetSalary(basicSalary: number, allowance: number): number {
  const basic = Number(basicSalary);
  const allow = Number(allowance);
  if (!Number.isFinite(basic) || !Number.isFinite(allow)) return NaN;
  return basic + allow;
}

export function paySlipDaysBetweenInclusive(fromDate: string, toDate: string): number | null {
  const from = Date.parse(fromDate);
  const to = Date.parse(toDate);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return null;
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.floor((to - from) / msPerDay) + 1;
}

export type PaySlipEditInput = {
  basicSalary: number;
  allowance: number;
  daysCount: number;
  fromDate: string;
  toDate: string;
};

export function validatePaySlipEditInput(input: PaySlipEditInput): string | null {
  if (!input.fromDate || !input.toDate) {
    return "Pay period dates are required.";
  }
  const expectedDays = paySlipDaysBetweenInclusive(input.fromDate, input.toDate);
  if (expectedDays == null) {
    return "End date must be on or after the start date.";
  }
  if (!Number.isInteger(input.daysCount) || input.daysCount < 1) {
    return "Days must be at least 1.";
  }
  if (input.daysCount !== expectedDays) {
    return `Days (${input.daysCount}) must match the period (${expectedDays} days).`;
  }
  if (!Number.isFinite(input.basicSalary) || input.basicSalary < 0) {
    return "Basic salary cannot be negative.";
  }
  if (!Number.isFinite(input.allowance) || input.allowance < 0) {
    return "Allowance cannot be negative.";
  }
  const net = computePaySlipNetSalary(input.basicSalary, input.allowance);
  if (!Number.isFinite(net) || net < -PAYMENT_BALANCE_TOLERANCE) {
    return "Net salary is invalid.";
  }
  return null;
}