-- Customer/vendor balance reports: expose invoice/bill due (unallocated stays in balance only).

BEGIN;

CREATE OR REPLACE FUNCTION public.get_erp_customer_balance_report(
  p_store_id uuid DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_salesman_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_search text := NULLIF(BTRIM(p_search), '');
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff_user() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF p_store_id IS NULL THEN
    RAISE EXCEPTION 'Store is required';
  END IF;
  PERFORM public.require_store_access(p_store_id);

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.customer_name), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      u.id AS customer_id,
      u.name AS customer_name,
      u.phone,
      u.email,
      ROUND(public.erp_report_party_store_opening('customer', u.id, p_store_id), 2) AS opening_balance,
      ROUND(COALESCE(inv.balance_due, 0), 2) AS invoice_due,
      ROUND(
        public.erp_report_party_store_opening('customer', u.id, p_store_id)
        + COALESCE(inv.balance_due, 0)
        - COALESCE(pay.unallocated_amount, 0),
        2
      ) AS total_receivable,
      COALESCE(inv.open_invoices, 0) AS open_invoices
    FROM public.users u
    LEFT JOIN LATERAL (
      SELECT
        SUM(i.balance_due) AS balance_due,
        COUNT(i.id) FILTER (WHERE ABS(COALESCE(i.balance_due, 0)) > 0.001) AS open_invoices
      FROM public.invoices i
      WHERE i.user_id = u.id
        AND i.status IN ('issued', 'partial', 'paid', 'overdue')
        AND i.store_id = p_store_id
        AND public.erp_report_matches_salesman(p_salesman_id, i.sales_person_id)
    ) inv ON true
    LEFT JOIN LATERAL (
      SELECT SUM(p.unallocated_amount) AS unallocated_amount
      FROM public.erp_customer_payments p
      WHERE p.user_id = u.id
        AND p.store_id = p_store_id
    ) pay ON true
    WHERE public.erp_report_is_customer_role(u.role)
      AND (
        v_search IS NULL
        OR u.name ILIKE '%' || v_search || '%'
        OR u.phone ILIKE '%' || v_search || '%'
        OR u.email ILIKE '%' || v_search || '%'
      )
  ) r;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_vendor_balance_report(
  p_store_id uuid DEFAULT NULL,
  p_search text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_search text := NULLIF(BTRIM(p_search), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff_user() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF p_store_id IS NULL THEN
    RAISE EXCEPTION 'Store is required';
  END IF;
  PERFORM public.require_store_access(p_store_id);

  RETURN (
    SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.vendor_name), '[]'::jsonb)
    FROM (
      SELECT
        v.id AS vendor_id,
        v.name AS vendor_name,
        v.phone,
        ROUND(public.erp_report_party_store_opening('vendor', v.id, p_store_id), 2) AS opening_balance,
        ROUND(COALESCE(bill.balance_due, 0), 2) AS bill_due,
        ROUND(
          public.erp_report_party_store_opening('vendor', v.id, p_store_id)
          + COALESCE(bill.balance_due, 0)
          - COALESCE(pay.unallocated_amount, 0),
          2
        ) AS balance_due,
        COALESCE(bill.open_bills, 0) AS open_bills
      FROM public.vendors v
      LEFT JOIN LATERAL (
        SELECT
          SUM(pb.balance_due) AS balance_due,
          COUNT(pb.id) FILTER (WHERE ABS(COALESCE(pb.balance_due, 0)) > 0.001) AS open_bills
        FROM public.erp_purchase_bills pb
        WHERE pb.vendor_id = v.id
          AND pb.status IN ('finalized', 'partial', 'paid')
          AND pb.store_id = p_store_id
      ) bill ON true
      LEFT JOIN LATERAL (
        SELECT SUM(sp.unallocated_amount) AS unallocated_amount
        FROM public.erp_supplier_payments sp
        WHERE sp.vendor_id = v.id
          AND sp.store_id = p_store_id
      ) pay ON true
      WHERE v.is_active IS DISTINCT FROM false
        AND (
          v_search IS NULL
          OR v.name ILIKE '%' || v_search || '%'
          OR v.phone ILIKE '%' || v_search || '%'
          OR v.email ILIKE '%' || v_search || '%'
        )
    ) r
  );
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;