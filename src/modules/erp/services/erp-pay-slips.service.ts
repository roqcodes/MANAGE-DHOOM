import "server-only";

import { requireAdminOrManagerProfile } from "@/modules/admin/services/rbac.service";
import { createSupabaseServerClient } from "@/lib/integrations/supabase/server";
import type { ErpPaySlipListRow } from "@/common/erp/hr-types";
import { logAuditEvent } from "@/modules/erp/services/audit-log.service";
import {
  requireErpStoreId,
  resolveErpStoreId,
} from "@/modules/erp/services/store-context.service";
import { nullIfEmptyDate } from "@/lib/format-date";
import { validatePaySlipEditInput } from "@/modules/erp/lib/pay-slip-edit-validation";
import { isPaySlipPaidByBalance } from "@/modules/erp/lib/pay-slip-paid-status";

function paySlipPeriodOrdinal(year: number, month: number): number {
  return year * 100 + month;
}

type PaySlipListFilters = {
  page?: number;
  limit?: number;
  storeId?: string;
  employeeId?: string;
  period?: string;
  periodMonth?: number;
  periodYear?: number;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
};

function periodToMonthYear(period?: string): { month?: number; year?: number } {
  if (!period || period === "all") return {};
  const now = new Date();
  if (period === "this_month") {
    return { month: now.getMonth() + 1, year: now.getFullYear() };
  }
  if (period === "previous_month") {
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { month: d.getMonth() + 1, year: d.getFullYear() };
  }
  if (period === "this_quarter") {
    return { year: now.getFullYear() };
  }
  return {};
}

export async function listPaySlips(
  filters: PaySlipListFilters = {},
): Promise<{ data: ErpPaySlipListRow[]; total: number }> {
  await requireAdminOrManagerProfile();
  const supabase = await createSupabaseServerClient();
  const page = filters.page ?? 0;
  const limit = filters.limit ?? 20;
  const from = page * limit;
  const storeId = await resolveErpStoreId(filters.storeId);
  const useDateRange = Boolean(filters.dateFrom || filters.dateTo);
  const hasExplicitPeriod =
    filters.periodMonth != null &&
    filters.periodYear != null &&
    !Number.isNaN(filters.periodMonth) &&
    !Number.isNaN(filters.periodYear);
  const { month, year } = hasExplicitPeriod
    ? { month: filters.periodMonth, year: filters.periodYear }
    : useDateRange
      ? {}
      : periodToMonthYear(filters.period);

  let query = supabase
    .from("erp_pay_slips")
    .select(
      "id, payslip_number, employee_id, store_id, period_month, period_year, period_label, from_date, to_date, days_count, basic_salary, allowance, net_salary, erp_employees(full_name), stores(name)",
      { count: "exact" },
    )
    .order("period_year", { ascending: false })
    .order("period_month", { ascending: false })
    .range(from, from + limit - 1);

  if (storeId) query = query.eq("store_id", storeId);
  if (filters.employeeId) query = query.eq("employee_id", filters.employeeId);
  if (month) query = query.eq("period_month", month);
  if (year) query = query.eq("period_year", year);
  if (filters.dateFrom) query = query.gte("from_date", filters.dateFrom);
  if (filters.dateTo) query = query.lte("to_date", filters.dateTo);

  if (filters.search?.trim()) {
    const s = filters.search.trim();
    const { data: empMatches } = await supabase
      .from("erp_employees")
      .select("id")
      .ilike("full_name", `%${s}%`)
      .limit(50);
    const empIds = (empMatches ?? []).map((e) => e.id);
    if (empIds.length > 0) {
      query = query.in("employee_id", empIds);
    } else {
      query = query.ilike("payslip_number", `%${s}%`);
    }
  }

  const { data, error, count } = await query;
  if (error) throw new Error(error.message);

  const rows = data ?? [];
  const employeeIds = [...new Set(rows.map((row) => row.employee_id as string))];

  const salaryBalanceByEmployee = new Map<string, number>();
  if (employeeIds.length > 0) {
    const { data: employees, error: empError } = await supabase
      .from("erp_employees")
      .select("id, salary_balance")
      .in("id", employeeIds);
    if (empError) throw new Error(empError.message);
    for (const emp of employees ?? []) {
      salaryBalanceByEmployee.set(emp.id, Number(emp.salary_balance ?? 0));
    }
  }

  const futureAccrualBySlipId = new Map<string, number>();
  if (employeeIds.length > 0) {
    const { data: allSlips, error: slipError } = await supabase
      .from("erp_pay_slips")
      .select("employee_id, period_year, period_month, net_salary")
      .in("employee_id", employeeIds);
    if (slipError) throw new Error(slipError.message);

    for (const row of rows) {
      const ordinal = paySlipPeriodOrdinal(row.period_year, row.period_month);
      let future = 0;
      for (const slip of allSlips ?? []) {
        if (slip.employee_id !== row.employee_id) continue;
        if (paySlipPeriodOrdinal(slip.period_year, slip.period_month) <= ordinal) continue;
        future += Number(slip.net_salary ?? 0);
      }
      futureAccrualBySlipId.set(row.id, future);
    }
  }

  return {
    data: rows.map((row) => {
      const employee = row.erp_employees as { full_name: string } | null;
      const store = row.stores as { name: string } | null;
      const salaryBalance = salaryBalanceByEmployee.get(row.employee_id) ?? 0;
      const futureAccruals = futureAccrualBySlipId.get(row.id) ?? 0;
      return {
        id: row.id,
        payslip_number: row.payslip_number,
        employee_id: row.employee_id,
        employee_name: employee?.full_name ?? null,
        store_id: row.store_id,
        store_name: store?.name ?? null,
        period_month: row.period_month,
        period_year: row.period_year,
        period_label: row.period_label,
        from_date: row.from_date,
        to_date: row.to_date,
        days_count: row.days_count,
        basic_salary: Number(row.basic_salary ?? 0),
        allowance: Number(row.allowance ?? 0),
        net_salary: Number(row.net_salary ?? 0),
        is_paid: isPaySlipPaidByBalance(salaryBalance, futureAccruals),
      };
    }),
    total: count ?? 0,
  };
}

export async function generatePaySlips(input: {
  storeId: string;
  periodMonth: number;
  periodYear: number;
  fromDate?: string;
  toDate?: string;
  employeeId?: string;
}): Promise<{ createdCount: number }> {
  const profile = await requireAdminOrManagerProfile();
  const supabase = await createSupabaseServerClient();
  const storeId = await requireErpStoreId(input.storeId);

  const { data, error } = await supabase.rpc("generate_erp_pay_slips", {
    p_store_id: storeId,
    p_period_month: input.periodMonth,
    p_period_year: input.periodYear,
    p_from_date: nullIfEmptyDate(input.fromDate),
    p_to_date: nullIfEmptyDate(input.toDate),
    p_employee_id: input.employeeId ?? null,
    p_created_by: profile.id,
  });

  if (error) throw new Error(error.message);

  const result = data as { created_count: number };
  await logAuditEvent({
    action: "create",
    entityType: "pay_slip",
    entityId: storeId,
    description: `Generated ${result.created_count} pay slips`,
  });

  return { createdCount: result.created_count ?? 0 };
}

export async function updatePaySlip(
  paySlipId: string,
  input: {
    basicSalary: number;
    allowance: number;
    daysCount: number;
    fromDate: string;
    toDate: string;
  },
): Promise<void> {
  const profile = await requireAdminOrManagerProfile();
  const validationError = validatePaySlipEditInput({
    basicSalary: input.basicSalary,
    allowance: input.allowance,
    daysCount: input.daysCount,
    fromDate: input.fromDate,
    toDate: input.toDate,
  });
  if (validationError) {
    throw new Error(validationError);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_erp_pay_slip", {
    p_payslip_id: paySlipId,
    p_basic_salary: input.basicSalary,
    p_allowance: input.allowance,
    p_days_count: input.daysCount,
    p_from_date: input.fromDate,
    p_to_date: input.toDate,
    p_actor: profile.id,
  });

  if (error) throw new Error(error.message);

  await logAuditEvent({
    action: "update",
    entityType: "pay_slip",
    entityId: paySlipId,
    description: "Updated pay slip amounts and period",
  });
}
