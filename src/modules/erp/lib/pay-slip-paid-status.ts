import { PAYMENT_BALANCE_TOLERANCE } from "@/modules/erp/lib/payment-balance-validation";

/** Payslip is settled when remaining salary balance does not exceed later-period accruals. */
export function isPaySlipPaidByBalance(
  salaryBalance: number,
  futureAccrualsAfterPeriod: number,
): boolean {
  return salaryBalance <= futureAccrualsAfterPeriod + PAYMENT_BALANCE_TOLERANCE;
}