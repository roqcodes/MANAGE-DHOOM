-- ERP-safe manual edit of generated (unpaid) pay slips: keeps employee ledger,
-- salary_balance, and salary accrual journals in sync inside one transaction.

BEGIN;

CREATE OR REPLACE FUNCTION public.update_erp_pay_slip(
  p_payslip_id uuid,
  p_basic_salary numeric,
  p_allowance numeric,
  p_days_count integer,
  p_from_date date,
  p_to_date date,
  p_actor uuid DEFAULT auth.uid()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tolerance constant numeric := 0.0005;
  v_slip record;
  v_balance numeric;
  v_future_accruals numeric;
  v_slip_ordinal integer;
  v_new_net numeric;
  v_delta numeric;
  v_new_balance numeric;
  v_ledger_ts timestamptz;
  v_ledger_ord uuid;
  v_journal_id uuid;
BEGIN
  IF NOT public.is_staff_user(p_actor) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF p_payslip_id IS NULL THEN
    RAISE EXCEPTION 'Pay slip is required';
  END IF;

  IF p_from_date IS NULL OR p_to_date IS NULL OR p_to_date < p_from_date THEN
    RAISE EXCEPTION 'Invalid pay period dates';
  END IF;

  IF p_days_count IS NULL OR p_days_count < 1 THEN
    RAISE EXCEPTION 'Days count must be at least 1';
  END IF;

  IF COALESCE(p_basic_salary, 0) < 0 OR COALESCE(p_allowance, 0) < 0 THEN
    RAISE EXCEPTION 'Salary amounts cannot be negative';
  END IF;

  SELECT *
  INTO v_slip
  FROM public.erp_pay_slips
  WHERE id = p_payslip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pay slip not found';
  END IF;

  PERFORM public.require_store_access(v_slip.store_id, p_actor);

  SELECT salary_balance
  INTO v_balance
  FROM public.erp_employees
  WHERE id = v_slip.employee_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found';
  END IF;

  v_slip_ordinal := v_slip.period_year * 100 + v_slip.period_month;

  SELECT COALESCE(SUM(ps.net_salary), 0)
  INTO v_future_accruals
  FROM public.erp_pay_slips ps
  WHERE ps.employee_id = v_slip.employee_id
    AND (ps.period_year * 100 + ps.period_month) > v_slip_ordinal;

  IF COALESCE(v_balance, 0) <= COALESCE(v_future_accruals, 0) + v_tolerance THEN
    RAISE EXCEPTION 'Cannot edit a pay slip that has been paid or settled';
  END IF;

  v_new_net := COALESCE(p_basic_salary, 0) + COALESCE(p_allowance, 0);
  v_delta := v_new_net - COALESCE(v_slip.net_salary, 0);
  v_new_balance := COALESCE(v_balance, 0) + v_delta;

  IF v_new_balance < -v_tolerance THEN
    RAISE EXCEPTION 'Adjustment would make employee salary balance negative';
  END IF;

  UPDATE public.erp_pay_slips
  SET
    from_date = p_from_date,
    to_date = p_to_date,
    days_count = p_days_count,
    basic_salary = COALESCE(p_basic_salary, 0),
    allowance = COALESCE(p_allowance, 0),
    net_salary = v_new_net
  WHERE id = p_payslip_id;

  IF v_slip.ledger_entry_id IS NULL THEN
    IF abs(v_delta) > v_tolerance THEN
      RAISE EXCEPTION 'Pay slip is missing salary ledger link; cannot adjust balance';
    END IF;
  ELSE
    SELECT created_at, id
    INTO v_ledger_ts, v_ledger_ord
    FROM public.erp_employee_ledger
    WHERE id = v_slip.ledger_entry_id;

    UPDATE public.erp_employee_ledger
    SET
      entry_date = p_to_date,
      salary_credit = v_new_net,
      balance_after = balance_after + v_delta
    WHERE id = v_slip.ledger_entry_id;

    UPDATE public.erp_employee_ledger el
    SET balance_after = el.balance_after + v_delta
    WHERE el.employee_id = v_slip.employee_id
      AND el.id <> v_slip.ledger_entry_id
      AND (el.created_at, el.id) > (v_ledger_ts, v_ledger_ord);

    UPDATE public.erp_employees
    SET salary_balance = v_new_balance, updated_at = now()
    WHERE id = v_slip.employee_id;
  END IF;

  IF abs(v_delta) > v_tolerance THEN
    PERFORM public.void_journals_for_entity('salary_accrual', p_payslip_id);

    IF v_new_net > v_tolerance THEN
      v_journal_id := public.post_journal_for_salary_accrual(p_payslip_id, p_actor);
      UPDATE public.erp_pay_slips
      SET journal_entry_id = v_journal_id
      WHERE id = p_payslip_id;
    ELSE
      UPDATE public.erp_pay_slips
      SET journal_entry_id = NULL
      WHERE id = p_payslip_id;
    END IF;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_erp_pay_slip(uuid, numeric, numeric, integer, date, date, uuid) TO authenticated;

COMMIT;