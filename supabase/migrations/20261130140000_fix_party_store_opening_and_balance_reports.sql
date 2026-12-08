-- Fix store-scoped party opening when party has no invoices/payments yet (home store unset),
-- and restore opening_balance on customer/vendor balance reports (dropped in p0_store_strict).

BEGIN;

CREATE OR REPLACE FUNCTION public.erp_report_party_store_opening(
  p_kind text,
  p_party_id uuid,
  p_store_id uuid
)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_explicit numeric;
  v_company numeric := 0;
  v_home uuid;
BEGIN
  IF p_store_id IS NULL OR p_party_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT o.opening_balance
  INTO v_explicit
  FROM public.erp_party_store_openings o
  WHERE o.party_kind = p_kind
    AND o.party_id = p_party_id
    AND o.store_id = p_store_id;

  IF FOUND THEN
    RETURN COALESCE(v_explicit, 0);
  END IF;

  IF p_kind = 'customer' THEN
    SELECT COALESCE(u.opening_balance, 0) INTO v_company
    FROM public.users u
    WHERE u.id = p_party_id;

    IF COALESCE(v_company, 0) = 0 THEN
      RETURN 0;
    END IF;

    SELECT x.store_id
    INTO v_home
    FROM (
      SELECT i.store_id, MIN(COALESCE(i.issued_at, i.created_at)) AS first_at
      FROM public.invoices i
      WHERE i.user_id = p_party_id
      GROUP BY i.store_id
      UNION ALL
      SELECT p.store_id, MIN(p.created_at)
      FROM public.erp_customer_payments p
      WHERE p.user_id = p_party_id
      GROUP BY p.store_id
    ) x
    ORDER BY x.first_at NULLS LAST
    LIMIT 1;
  ELSIF p_kind = 'vendor' THEN
    SELECT COALESCE(v.opening_balance, 0) INTO v_company
    FROM public.vendors v
    WHERE v.id = p_party_id;

    IF COALESCE(v_company, 0) = 0 THEN
      RETURN 0;
    END IF;

    SELECT x.store_id
    INTO v_home
    FROM (
      SELECT b.store_id, MIN(b.created_at) AS first_at
      FROM public.erp_purchase_bills b
      WHERE b.vendor_id = p_party_id
      GROUP BY b.store_id
      UNION ALL
      SELECT p.store_id, MIN(p.created_at)
      FROM public.erp_supplier_payments p
      WHERE p.vendor_id = p_party_id
      GROUP BY p.store_id
    ) x
    ORDER BY x.first_at NULLS LAST
    LIMIT 1;
  ELSE
    RETURN 0;
  END IF;

  -- No activity yet: show company opening on any store until first txn pins home store.
  IF v_home IS NULL THEN
    RETURN v_company;
  END IF;

  IF v_home IS NOT DISTINCT FROM p_store_id THEN
    RETURN v_company;
  END IF;

  RETURN 0;
END;
$$;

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
      ROUND(COALESCE(pay.unallocated_amount, 0), 2) AS unallocated_amount,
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
        ROUND(COALESCE(pay.unallocated_amount, 0), 2) AS unallocated_amount,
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

COMMENT ON FUNCTION public.erp_report_party_store_opening(text, uuid, uuid) IS
  'Per-store party opening: explicit erp_party_store_openings row, else company opening on home store (first invoice/payment). Until any activity, company opening shows for any store.';

GRANT EXECUTE ON FUNCTION public.get_erp_customer_balance_report(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_erp_vendor_balance_report(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;