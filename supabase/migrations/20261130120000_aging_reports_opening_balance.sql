-- Aging reports: include store opening balance rows and bucket amounts;
-- age opening from party opening_balance_date (fallback: profile created_at).

BEGIN;

CREATE OR REPLACE FUNCTION public.erp_report_party_opening_balance_date(
  p_kind text,
  p_party_id uuid
)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date;
BEGIN
  IF p_party_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_kind = 'customer' THEN
    SELECT COALESCE(u.opening_balance_date, u.created_at::date)
    INTO v_date
    FROM public.users u
    WHERE u.id = p_party_id;
  ELSIF p_kind = 'vendor' THEN
    SELECT COALESCE(v.opening_balance_date, v.created_at::date)
    INTO v_date
    FROM public.vendors v
    WHERE v.id = p_party_id;
  END IF;

  RETURN v_date;
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_report_customer_opening_visible_for_salesman(
  p_customer_id uuid,
  p_store_id uuid,
  p_salesman_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT
    p_salesman_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.invoices i
      WHERE i.user_id = p_customer_id
        AND i.store_id = p_store_id
        AND i.status IN ('issued', 'partial', 'paid', 'overdue')
    )
    OR EXISTS (
      SELECT 1
      FROM public.invoices i
      WHERE i.user_id = p_customer_id
        AND i.store_id = p_store_id
        AND i.status IN ('issued', 'partial', 'paid', 'overdue')
        AND public.erp_report_matches_salesman(p_salesman_id, i.sales_person_id)
    );
$$;

CREATE OR REPLACE FUNCTION public.erp_report_party_opening_days_past_due(
  p_kind text,
  p_as_of date,
  p_party_id uuid
)
RETURNS integer
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_dt date;
BEGIN
  v_dt := public.erp_report_party_opening_balance_date(p_kind, p_party_id);
  IF v_dt IS NULL THEN
    RETURN 0;
  END IF;

  IF p_kind = 'vendor' THEN
    RETURN public.erp_purchase_bill_days_past_due(
      p_as_of,
      v_dt,
      v_dt,
      v_dt::timestamptz
    );
  END IF;

  RETURN public.erp_invoice_days_past_due(p_as_of, v_dt, v_dt::timestamptz);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_customer_aging_details(
  p_as_of date DEFAULT CURRENT_DATE,
  p_store_id uuid DEFAULT NULL,
  p_date_from date DEFAULT NULL,
  p_date_to date DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_age_min integer DEFAULT NULL,
  p_age_max integer DEFAULT NULL,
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

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.invoice_date DESC, r.invoice_number), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      COALESCE(i.issued_at::date, i.created_at::date) AS invoice_date,
      i.invoice_number,
      s.name AS store_name,
      'Invoice'::text AS document_type,
      i.status,
      u.name AS customer_name,
      COALESCE(sp.name, 'Unassigned') AS salesman_name,
      public.erp_invoice_aging_days(
        p_as_of,
        COALESCE(i.issued_at::date, i.created_at::date)
      ) AS age_days,
      ROUND(i.total_amount, 2) AS amount,
      ROUND(COALESCE(i.credits_applied, 0), 2) AS applied_credit,
      ROUND(COALESCE(i.balance_due, 0), 2) AS balance_due
    FROM public.invoices i
    JOIN public.users u ON u.id = i.user_id
    LEFT JOIN public.stores s ON s.id = i.store_id
    LEFT JOIN public.erp_salesmen sp ON sp.id = i.sales_person_id
    WHERE public.erp_report_is_customer_role(u.role)
      AND i.status IN ('issued', 'partial', 'paid', 'overdue')
      AND ABS(COALESCE(i.balance_due, 0)) > 0.001
      AND i.store_id = p_store_id
      AND public.erp_report_matches_salesman(p_salesman_id, i.sales_person_id)
      AND (
        p_date_from IS NULL
        OR COALESCE(i.issued_at::date, i.created_at::date) >= p_date_from
      )
      AND (
        p_date_to IS NULL
        OR COALESCE(i.issued_at::date, i.created_at::date) <= p_date_to
      )
      AND (
        v_search IS NULL
        OR u.name ILIKE '%' || v_search || '%'
        OR i.invoice_number ILIKE '%' || v_search || '%'
      )
      AND public.erp_report_age_in_range(
        public.erp_invoice_aging_days(
          p_as_of,
          COALESCE(i.issued_at::date, i.created_at::date)
        ),
        p_age_min,
        p_age_max
      )

    UNION ALL

    SELECT
      public.erp_report_party_opening_balance_date('customer', u.id) AS invoice_date,
      'Opening balance'::text AS invoice_number,
      st.name AS store_name,
      'Opening balance'::text AS document_type,
      'open'::text AS status,
      u.name AS customer_name,
      '—'::text AS salesman_name,
      public.erp_invoice_aging_days(
        p_as_of,
        public.erp_report_party_opening_balance_date('customer', u.id)
      ) AS age_days,
      ROUND(open_amt.amt, 2) AS amount,
      0::numeric AS applied_credit,
      ROUND(open_amt.amt, 2) AS balance_due
    FROM public.users u
    JOIN public.stores st ON st.id = p_store_id
    CROSS JOIN LATERAL (
      SELECT public.erp_report_party_store_opening('customer', u.id, p_store_id) AS amt
    ) open_amt
    WHERE public.erp_report_is_customer_role(u.role)
      AND ABS(open_amt.amt) > 0.001
      AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
      AND (
        p_date_from IS NULL
        OR public.erp_report_party_opening_balance_date('customer', u.id) >= p_date_from
      )
      AND (
        p_date_to IS NULL
        OR public.erp_report_party_opening_balance_date('customer', u.id) <= p_date_to
      )
      AND (
        v_search IS NULL
        OR u.name ILIKE '%' || v_search || '%'
      )
      AND public.erp_report_age_in_range(
        public.erp_invoice_aging_days(
          p_as_of,
          public.erp_report_party_opening_balance_date('customer', u.id)
        ),
        p_age_min,
        p_age_max
      )
  ) r;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_customer_aging_summary_customer_details(
  p_customer_id uuid,
  p_as_of date DEFAULT CURRENT_DATE,
  p_store_id uuid DEFAULT NULL,
  p_salesman_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_name text;
  v_rows jsonb;
  v_open_amt numeric;
  v_open_dt date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff_user() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF p_store_id IS NULL THEN
    RAISE EXCEPTION 'Store is required';
  END IF;
  PERFORM public.require_store_access(p_store_id);

  SELECT u.name
  INTO v_customer_name
  FROM public.users u
  WHERE u.id = p_customer_id
    AND public.erp_report_is_customer_role(u.role);

  IF v_customer_name IS NULL THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;

  v_open_amt := public.erp_report_party_store_opening('customer', p_customer_id, p_store_id);
  v_open_dt := public.erp_report_party_opening_balance_date('customer', p_customer_id);

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.due_date, r.invoice_number), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      i.invoice_number,
      COALESCE(i.issued_at::date, i.created_at::date) AS invoice_date,
      COALESCE(i.due_date::date, i.created_at::date) AS due_date,
      public.erp_invoice_aging_days(
        p_as_of,
        COALESCE(i.issued_at::date, i.created_at::date)
      ) AS age_days,
      ROUND(i.total_amount, 2) AS invoice_amount,
      ROUND(COALESCE(i.credits_applied, 0), 2) AS credit,
      ROUND(COALESCE(i.balance_due, 0), 2) AS payment_balance
    FROM public.invoices i
    WHERE i.user_id = p_customer_id
      AND i.status IN ('issued', 'partial', 'paid', 'overdue')
      AND ABS(COALESCE(i.balance_due, 0)) > 0.001
      AND i.store_id = p_store_id
      AND public.erp_report_matches_salesman(p_salesman_id, i.sales_person_id)

    UNION ALL

  SELECT
      'Opening balance'::text,
      v_open_dt,
      v_open_dt,
      public.erp_invoice_aging_days(p_as_of, v_open_dt),
      ROUND(v_open_amt, 2),
      0::numeric,
      ROUND(v_open_amt, 2)
    WHERE ABS(v_open_amt) > 0.001
      AND public.erp_report_customer_opening_visible_for_salesman(
        p_customer_id,
        p_store_id,
        p_salesman_id
      )
  ) r;

  RETURN jsonb_build_object(
    'customer_id', p_customer_id,
    'customer_name', v_customer_name,
    'as_of', p_as_of,
    'rows', COALESCE(v_rows, '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_vendor_aging_details(
  p_as_of date DEFAULT CURRENT_DATE,
  p_store_id uuid DEFAULT NULL,
  p_date_from date DEFAULT NULL,
  p_date_to date DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_age_min integer DEFAULT NULL,
  p_age_max integer DEFAULT NULL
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

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.bill_date DESC, r.purchase_bill_number), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      b.purchase_date::date AS bill_date,
      b.purchase_bill_number,
      s.name AS store_name,
      b.status,
      v.name AS vendor_name,
      public.erp_purchase_bill_aging_days(p_as_of, b.purchase_date::date) AS age_days,
      ROUND(b.total_amount, 2) AS amount,
      ROUND(COALESCE(b.credits_applied, 0), 2) AS applied_credit,
      ROUND(COALESCE(b.balance_due, 0), 2) AS balance_due
    FROM public.erp_purchase_bills b
    JOIN public.vendors v ON v.id = b.vendor_id
    LEFT JOIN public.stores s ON s.id = b.store_id
    WHERE v.is_active IS DISTINCT FROM false
      AND b.status IN ('finalized', 'partial', 'paid')
      AND ABS(COALESCE(b.balance_due, 0)) > 0.001
      AND b.store_id = p_store_id
      AND (
        p_date_from IS NULL OR b.purchase_date::date >= p_date_from
      )
      AND (
        p_date_to IS NULL OR b.purchase_date::date <= p_date_to
      )
      AND (
        v_search IS NULL
        OR v.name ILIKE '%' || v_search || '%'
        OR b.purchase_bill_number ILIKE '%' || v_search || '%'
      )
      AND public.erp_report_age_in_range(
        public.erp_purchase_bill_aging_days(p_as_of, b.purchase_date::date),
        p_age_min,
        p_age_max
      )

    UNION ALL

    SELECT
      public.erp_report_party_opening_balance_date('vendor', v.id) AS bill_date,
      'Opening balance'::text AS purchase_bill_number,
      st.name AS store_name,
      'open'::text AS status,
      v.name AS vendor_name,
      public.erp_purchase_bill_aging_days(
        p_as_of,
        public.erp_report_party_opening_balance_date('vendor', v.id)
      ) AS age_days,
      ROUND(open_amt.amt, 2) AS amount,
      0::numeric AS applied_credit,
      ROUND(open_amt.amt, 2) AS balance_due
    FROM public.vendors v
    JOIN public.stores st ON st.id = p_store_id
    CROSS JOIN LATERAL (
      SELECT public.erp_report_party_store_opening('vendor', v.id, p_store_id) AS amt
    ) open_amt
    WHERE v.is_active IS DISTINCT FROM false
      AND ABS(open_amt.amt) > 0.001
      AND (
        p_date_from IS NULL
        OR public.erp_report_party_opening_balance_date('vendor', v.id) >= p_date_from
      )
      AND (
        p_date_to IS NULL
        OR public.erp_report_party_opening_balance_date('vendor', v.id) <= p_date_to
      )
      AND (
        v_search IS NULL
        OR v.name ILIKE '%' || v_search || '%'
      )
      AND public.erp_report_age_in_range(
        public.erp_purchase_bill_aging_days(
          p_as_of,
          public.erp_report_party_opening_balance_date('vendor', v.id)
        ),
        p_age_min,
        p_age_max
      )
  ) r;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_vendor_aging_summary_vendor_details(
  p_vendor_id uuid,
  p_as_of date DEFAULT CURRENT_DATE,
  p_store_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vendor_name text;
  v_rows jsonb;
  v_open_amt numeric;
  v_open_dt date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff_user() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF p_store_id IS NULL THEN
    RAISE EXCEPTION 'Store is required';
  END IF;
  PERFORM public.require_store_access(p_store_id);

  SELECT v.name
  INTO v_vendor_name
  FROM public.vendors v
  WHERE v.id = p_vendor_id
    AND v.is_active IS DISTINCT FROM false;

  IF v_vendor_name IS NULL THEN
    RAISE EXCEPTION 'Vendor not found';
  END IF;

  v_open_amt := public.erp_report_party_store_opening('vendor', p_vendor_id, p_store_id);
  v_open_dt := public.erp_report_party_opening_balance_date('vendor', p_vendor_id);

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.due_date, r.purchase_bill_number), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      b.purchase_bill_number,
      b.purchase_date::date AS bill_date,
      COALESCE(b.due_date::date, b.purchase_date::date) AS due_date,
      public.erp_purchase_bill_aging_days(p_as_of, b.purchase_date::date) AS age_days,
      ROUND(b.total_amount, 2) AS bill_amount,
      ROUND(COALESCE(b.credits_applied, 0), 2) AS credit,
      ROUND(COALESCE(b.balance_due, 0), 2) AS payment_balance
    FROM public.erp_purchase_bills b
    WHERE b.vendor_id = p_vendor_id
      AND b.status IN ('finalized', 'partial', 'paid')
      AND ABS(COALESCE(b.balance_due, 0)) > 0.001
      AND b.store_id = p_store_id

    UNION ALL

    SELECT
      'Opening balance'::text,
      v_open_dt,
      v_open_dt,
      public.erp_purchase_bill_aging_days(p_as_of, v_open_dt),
      ROUND(v_open_amt, 2),
      0::numeric,
      ROUND(v_open_amt, 2)
    WHERE ABS(v_open_amt) > 0.001
  ) r;

  RETURN jsonb_build_object(
    'vendor_id', p_vendor_id,
    'vendor_name', v_vendor_name,
    'as_of', p_as_of,
    'rows', COALESCE(v_rows, '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_customer_aging_summary_counts(
  p_as_of date DEFAULT CURRENT_DATE,
  p_store_id uuid DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_age_min integer DEFAULT NULL,
  p_age_max integer DEFAULT NULL,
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
      COUNT(i.id) FILTER (
        WHERE i.id IS NOT NULL
          AND ABS(COALESCE(i.balance_due, 0)) > 0.001
          AND public.erp_report_age_in_range(
            public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
            p_age_min,
            p_age_max
          )
          AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) = 0
      )
      + CASE
          WHEN ABS(open_amt.amt) > 0.001
            AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
            AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
            AND open_age.days = 0
          THEN 1
          ELSE 0
        END AS bucket_current,
      COUNT(i.id) FILTER (
        WHERE i.id IS NOT NULL
          AND ABS(COALESCE(i.balance_due, 0)) > 0.001
          AND public.erp_report_age_in_range(
            public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
            p_age_min,
            p_age_max
          )
          AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) BETWEEN 1 AND 15
      )
      + CASE
          WHEN ABS(open_amt.amt) > 0.001
            AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
            AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
            AND open_age.days BETWEEN 1 AND 15
          THEN 1
          ELSE 0
        END AS bucket_1_15,
      COUNT(i.id) FILTER (
        WHERE i.id IS NOT NULL
          AND ABS(COALESCE(i.balance_due, 0)) > 0.001
          AND public.erp_report_age_in_range(
            public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
            p_age_min,
            p_age_max
          )
          AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) BETWEEN 16 AND 30
      )
      + CASE
          WHEN ABS(open_amt.amt) > 0.001
            AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
            AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
            AND open_age.days BETWEEN 16 AND 30
          THEN 1
          ELSE 0
        END AS bucket_16_30,
      COUNT(i.id) FILTER (
        WHERE i.id IS NOT NULL
          AND ABS(COALESCE(i.balance_due, 0)) > 0.001
          AND public.erp_report_age_in_range(
            public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
            p_age_min,
            p_age_max
          )
          AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) BETWEEN 31 AND 45
      )
      + CASE
          WHEN ABS(open_amt.amt) > 0.001
            AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
            AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
            AND open_age.days BETWEEN 31 AND 45
          THEN 1
          ELSE 0
        END AS bucket_31_45,
      COUNT(i.id) FILTER (
        WHERE i.id IS NOT NULL
          AND ABS(COALESCE(i.balance_due, 0)) > 0.001
          AND public.erp_report_age_in_range(
            public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
            p_age_min,
            p_age_max
          )
          AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) > 45
      )
      + CASE
          WHEN ABS(open_amt.amt) > 0.001
            AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
            AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
            AND open_age.days > 45
          THEN 1
          ELSE 0
        END AS bucket_over_45,
      COUNT(i.id) FILTER (
        WHERE i.id IS NOT NULL
          AND ABS(COALESCE(i.balance_due, 0)) > 0.001
          AND public.erp_report_age_in_range(
            public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
            p_age_min,
            p_age_max
          )
      )
      + CASE
          WHEN ABS(open_amt.amt) > 0.001
            AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
            AND (
              p_age_min IS NULL AND p_age_max IS NULL
              OR public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
            )
          THEN 1
          ELSE 0
        END AS total_invoices
    FROM public.users u
    LEFT JOIN public.invoices i ON i.user_id = u.id
      AND i.status IN ('issued', 'partial', 'paid', 'overdue')
      AND i.store_id = p_store_id
      AND public.erp_report_matches_salesman(p_salesman_id, i.sales_person_id)
    CROSS JOIN LATERAL (
      SELECT public.erp_report_party_store_opening('customer', u.id, p_store_id) AS amt
    ) open_amt
    CROSS JOIN LATERAL (
      SELECT public.erp_report_party_opening_days_past_due('customer', p_as_of, u.id) AS days
    ) open_age
    WHERE public.erp_report_is_customer_role(u.role)
      AND (
        v_search IS NULL
        OR u.name ILIKE '%' || v_search || '%'
        OR u.phone ILIKE '%' || v_search || '%'
      )
    GROUP BY u.id, u.name, open_amt.amt, open_age.days
    HAVING (
      p_age_min IS NULL AND p_age_max IS NULL
      OR COUNT(i.id) FILTER (
        WHERE i.id IS NOT NULL
          AND ABS(COALESCE(i.balance_due, 0)) > 0.001
          AND public.erp_report_age_in_range(
            public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
            p_age_min,
            p_age_max
          )
      ) > 0
      OR (
        ABS(open_amt.amt) > 0.001
        AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
        AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
      )
    )
  ) r;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_vendor_aging_summary_counts(
  p_as_of date DEFAULT CURRENT_DATE,
  p_store_id uuid DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_age_min integer DEFAULT NULL,
  p_age_max integer DEFAULT NULL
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
        COUNT(b.id) FILTER (
          WHERE b.id IS NOT NULL
            AND ABS(COALESCE(b.balance_due, 0)) > 0.001
            AND public.erp_report_age_in_range(
              public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ),
              p_age_min,
              p_age_max
            )
            AND public.erp_purchase_bill_days_past_due(
              p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
            ) = 0
        )
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days = 0
            THEN 1
            ELSE 0
          END AS bucket_current,
        COUNT(b.id) FILTER (
          WHERE b.id IS NOT NULL
            AND ABS(COALESCE(b.balance_due, 0)) > 0.001
            AND public.erp_report_age_in_range(
              public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ),
              p_age_min,
              p_age_max
            )
            AND public.erp_purchase_bill_days_past_due(
              p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
            ) BETWEEN 1 AND 15
        )
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days BETWEEN 1 AND 15
            THEN 1
            ELSE 0
          END AS bucket_1_15,
        COUNT(b.id) FILTER (
          WHERE b.id IS NOT NULL
            AND ABS(COALESCE(b.balance_due, 0)) > 0.001
            AND public.erp_report_age_in_range(
              public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ),
              p_age_min,
              p_age_max
            )
            AND public.erp_purchase_bill_days_past_due(
              p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
            ) BETWEEN 16 AND 30
        )
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days BETWEEN 16 AND 30
            THEN 1
            ELSE 0
          END AS bucket_16_30,
        COUNT(b.id) FILTER (
          WHERE b.id IS NOT NULL
            AND ABS(COALESCE(b.balance_due, 0)) > 0.001
            AND public.erp_report_age_in_range(
              public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ),
              p_age_min,
              p_age_max
            )
            AND public.erp_purchase_bill_days_past_due(
              p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
            ) BETWEEN 31 AND 45
        )
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days BETWEEN 31 AND 45
            THEN 1
            ELSE 0
          END AS bucket_31_45,
        COUNT(b.id) FILTER (
          WHERE b.id IS NOT NULL
            AND ABS(COALESCE(b.balance_due, 0)) > 0.001
            AND public.erp_report_age_in_range(
              public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ),
              p_age_min,
              p_age_max
            )
            AND public.erp_purchase_bill_days_past_due(
              p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
            ) > 45
        )
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days > 45
            THEN 1
            ELSE 0
          END AS bucket_over_45,
        COUNT(b.id) FILTER (
          WHERE b.id IS NOT NULL
            AND ABS(COALESCE(b.balance_due, 0)) > 0.001
            AND public.erp_report_age_in_range(
              public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ),
              p_age_min,
              p_age_max
            )
        )
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND (
                p_age_min IS NULL AND p_age_max IS NULL
                OR public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              )
            THEN 1
            ELSE 0
          END AS total_bills
      FROM public.vendors v
      LEFT JOIN public.erp_purchase_bills b ON b.vendor_id = v.id
        AND b.status IN ('finalized', 'partial', 'paid')
        AND b.store_id = p_store_id
      CROSS JOIN LATERAL (
        SELECT public.erp_report_party_store_opening('vendor', v.id, p_store_id) AS amt
      ) open_amt
      CROSS JOIN LATERAL (
        SELECT public.erp_report_party_opening_days_past_due('vendor', p_as_of, v.id) AS days
      ) open_age
      WHERE v.is_active IS DISTINCT FROM false
        AND (
          v_search IS NULL
          OR v.name ILIKE '%' || v_search || '%'
          OR v.phone ILIKE '%' || v_search || '%'
        )
      GROUP BY v.id, v.name, open_amt.amt, open_age.days
      HAVING (
        p_age_min IS NULL AND p_age_max IS NULL
        OR COUNT(b.id) FILTER (
          WHERE b.id IS NOT NULL
            AND ABS(COALESCE(b.balance_due, 0)) > 0.001
            AND public.erp_report_age_in_range(
              public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ),
              p_age_min,
              p_age_max
            )
        ) > 0
        OR (
          ABS(open_amt.amt) > 0.001
          AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
        )
      )
    ) r
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_customer_aging(
  p_as_of date DEFAULT CURRENT_DATE,
  p_store_id uuid DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_age_min integer DEFAULT NULL,
  p_age_max integer DEFAULT NULL,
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
  v_age_filter boolean := p_age_min IS NOT NULL OR p_age_max IS NOT NULL;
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
      ROUND(open_amt.amt, 2) AS opening_balance_due,
      ROUND(
        COALESCE(SUM(i.balance_due) FILTER (
          WHERE i.id IS NOT NULL
            AND public.erp_report_age_in_range(
              public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
              p_age_min,
              p_age_max
            )
            AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) = 0
        ), 0)
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days = 0
            THEN open_amt.amt
            ELSE 0
          END,
        2
      ) AS bucket_current,
      ROUND(
        COALESCE(SUM(i.balance_due) FILTER (
          WHERE i.id IS NOT NULL
            AND public.erp_report_age_in_range(
              public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
              p_age_min,
              p_age_max
            )
            AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) BETWEEN 1 AND 15
        ), 0)
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days BETWEEN 1 AND 15
            THEN open_amt.amt
            ELSE 0
          END,
        2
      ) AS bucket_1_15,
      ROUND(
        COALESCE(SUM(i.balance_due) FILTER (
          WHERE i.id IS NOT NULL
            AND public.erp_report_age_in_range(
              public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
              p_age_min,
              p_age_max
            )
            AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) BETWEEN 16 AND 30
        ), 0)
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days BETWEEN 16 AND 30
            THEN open_amt.amt
            ELSE 0
          END,
        2
      ) AS bucket_16_30,
      ROUND(
        COALESCE(SUM(i.balance_due) FILTER (
          WHERE i.id IS NOT NULL
            AND public.erp_report_age_in_range(
              public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
              p_age_min,
              p_age_max
            )
            AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) BETWEEN 31 AND 45
        ), 0)
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days BETWEEN 31 AND 45
            THEN open_amt.amt
            ELSE 0
          END,
        2
      ) AS bucket_31_45,
      ROUND(
        COALESCE(SUM(i.balance_due) FILTER (
          WHERE i.id IS NOT NULL
            AND public.erp_report_age_in_range(
              public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
              p_age_min,
              p_age_max
            )
            AND public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at) > 45
        ), 0)
        + CASE
            WHEN ABS(open_amt.amt) > 0.001
              AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
              AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              AND open_age.days > 45
            THEN open_amt.amt
            ELSE 0
          END,
        2
      ) AS bucket_over_45,
      ROUND(COALESCE(pay.unallocated, 0), 2) AS available_credit,
      ROUND(COALESCE(SUM(GREATEST(0, i.amount_paid + i.credits_applied - i.total_amount)) FILTER (
        WHERE i.id IS NOT NULL
          AND (
            NOT v_age_filter
            OR public.erp_report_age_in_range(
              public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
              p_age_min,
              p_age_max
            )
          )
      ), 0), 2) AS invoice_over_paid,
      ROUND(
        CASE
          WHEN NOT v_age_filter THEN
            open_amt.amt
            + COALESCE(SUM(i.balance_due), 0)
            - COALESCE(pay.unallocated, 0)
          ELSE COALESCE(SUM(i.balance_due) FILTER (
            WHERE i.id IS NOT NULL
              AND ABS(COALESCE(i.balance_due, 0)) > 0.001
              AND public.erp_report_age_in_range(
                public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
                p_age_min,
                p_age_max
              )
          ), 0)
          + CASE
              WHEN ABS(open_amt.amt) > 0.001
                AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
                AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
              THEN open_amt.amt
              ELSE 0
            END
        END,
        2
      ) AS total_due
    FROM public.users u
    LEFT JOIN public.invoices i ON i.user_id = u.id
      AND i.status IN ('issued', 'partial', 'paid', 'overdue')
      AND i.store_id = p_store_id
      AND public.erp_report_matches_salesman(p_salesman_id, i.sales_person_id)
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(p.unallocated_amount), 0) AS unallocated
      FROM public.erp_customer_payments p
      WHERE p.user_id = u.id
        AND p.store_id = p_store_id
    ) pay ON true
    CROSS JOIN LATERAL (
      SELECT public.erp_report_party_store_opening('customer', u.id, p_store_id) AS amt
    ) open_amt
    CROSS JOIN LATERAL (
      SELECT public.erp_report_party_opening_days_past_due('customer', p_as_of, u.id) AS days
    ) open_age
    WHERE public.erp_report_is_customer_role(u.role)
      AND (
        v_search IS NULL
        OR u.name ILIKE '%' || v_search || '%'
        OR u.phone ILIKE '%' || v_search || '%'
      )
    GROUP BY u.id, u.name, pay.unallocated, open_amt.amt, open_age.days
    HAVING (
      NOT v_age_filter
      OR COALESCE(SUM(i.balance_due) FILTER (
        WHERE i.id IS NOT NULL
          AND ABS(COALESCE(i.balance_due, 0)) > 0.001
          AND public.erp_report_age_in_range(
            public.erp_invoice_days_past_due(p_as_of, i.due_date::date, i.created_at),
            p_age_min,
            p_age_max
          )
      ), 0) <> 0
      OR (
        ABS(open_amt.amt) > 0.001
        AND public.erp_report_customer_opening_visible_for_salesman(u.id, p_store_id, p_salesman_id)
        AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
      )
    )
  ) r;

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_erp_vendor_aging(
  p_as_of date DEFAULT CURRENT_DATE,
  p_store_id uuid DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_age_min integer DEFAULT NULL,
  p_age_max integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_search text := NULLIF(BTRIM(p_search), '');
  v_age_filter boolean := p_age_min IS NOT NULL OR p_age_max IS NOT NULL;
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
        ROUND(open_amt.amt, 2) AS opening_balance_due,
        ROUND(
          COALESCE(SUM(b.balance_due) FILTER (
            WHERE b.id IS NOT NULL
              AND public.erp_report_age_in_range(
                public.erp_purchase_bill_days_past_due(
                  p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
                ),
                p_age_min,
                p_age_max
              )
              AND public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ) = 0
          ), 0)
          + CASE
              WHEN ABS(open_amt.amt) > 0.001
                AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
                AND open_age.days = 0
              THEN open_amt.amt
              ELSE 0
            END,
          2
        ) AS bucket_current,
        ROUND(
          COALESCE(SUM(b.balance_due) FILTER (
            WHERE b.id IS NOT NULL
              AND public.erp_report_age_in_range(
                public.erp_purchase_bill_days_past_due(
                  p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
                ),
                p_age_min,
                p_age_max
              )
              AND public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ) BETWEEN 1 AND 15
          ), 0)
          + CASE
              WHEN ABS(open_amt.amt) > 0.001
                AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
                AND open_age.days BETWEEN 1 AND 15
              THEN open_amt.amt
              ELSE 0
            END,
          2
        ) AS bucket_1_15,
        ROUND(
          COALESCE(SUM(b.balance_due) FILTER (
            WHERE b.id IS NOT NULL
              AND public.erp_report_age_in_range(
                public.erp_purchase_bill_days_past_due(
                  p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
                ),
                p_age_min,
                p_age_max
              )
              AND public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ) BETWEEN 16 AND 30
          ), 0)
          + CASE
              WHEN ABS(open_amt.amt) > 0.001
                AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
                AND open_age.days BETWEEN 16 AND 30
              THEN open_amt.amt
              ELSE 0
            END,
          2
        ) AS bucket_16_30,
        ROUND(
          COALESCE(SUM(b.balance_due) FILTER (
            WHERE b.id IS NOT NULL
              AND public.erp_report_age_in_range(
                public.erp_purchase_bill_days_past_due(
                  p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
                ),
                p_age_min,
                p_age_max
              )
              AND public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ) BETWEEN 31 AND 45
          ), 0)
          + CASE
              WHEN ABS(open_amt.amt) > 0.001
                AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
                AND open_age.days BETWEEN 31 AND 45
              THEN open_amt.amt
              ELSE 0
            END,
          2
        ) AS bucket_31_45,
        ROUND(
          COALESCE(SUM(b.balance_due) FILTER (
            WHERE b.id IS NOT NULL
              AND public.erp_report_age_in_range(
                public.erp_purchase_bill_days_past_due(
                  p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
                ),
                p_age_min,
                p_age_max
              )
              AND public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ) > 45
          ), 0)
          + CASE
              WHEN ABS(open_amt.amt) > 0.001
                AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
                AND open_age.days > 45
              THEN open_amt.amt
              ELSE 0
            END,
          2
        ) AS bucket_over_45,
        ROUND(COALESCE(pay.unallocated, 0), 2) AS available_credit,
        ROUND(COALESCE(SUM(GREATEST(0, b.amount_paid + b.credits_applied - b.total_amount)) FILTER (
          WHERE b.id IS NOT NULL
            AND (
              NOT v_age_filter
              OR public.erp_report_age_in_range(
                public.erp_purchase_bill_days_past_due(
                  p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
                ),
                p_age_min,
                p_age_max
              )
            )
        ), 0), 2) AS bill_over_paid,
        ROUND(
          CASE
            WHEN NOT v_age_filter THEN
              open_amt.amt
              + COALESCE(SUM(b.balance_due), 0)
              - COALESCE(pay.unallocated, 0)
            ELSE COALESCE(SUM(b.balance_due) FILTER (
              WHERE b.id IS NOT NULL
                AND ABS(COALESCE(b.balance_due, 0)) > 0.001
                AND public.erp_report_age_in_range(
                  public.erp_purchase_bill_days_past_due(
                    p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
                  ),
                  p_age_min,
                  p_age_max
                )
            ), 0)
            + CASE
                WHEN ABS(open_amt.amt) > 0.001
                  AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
                THEN open_amt.amt
                ELSE 0
              END
          END,
          2
        ) AS total_due
      FROM public.vendors v
      LEFT JOIN public.erp_purchase_bills b ON b.vendor_id = v.id
        AND b.status IN ('finalized', 'partial', 'paid')
        AND b.store_id = p_store_id
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(p.unallocated_amount), 0) AS unallocated
        FROM public.erp_supplier_payments p
        WHERE p.vendor_id = v.id
          AND p.store_id = p_store_id
      ) pay ON true
      CROSS JOIN LATERAL (
        SELECT public.erp_report_party_store_opening('vendor', v.id, p_store_id) AS amt
      ) open_amt
      CROSS JOIN LATERAL (
        SELECT public.erp_report_party_opening_days_past_due('vendor', p_as_of, v.id) AS days
      ) open_age
      WHERE v.is_active IS DISTINCT FROM false
        AND (
          v_search IS NULL
          OR v.name ILIKE '%' || v_search || '%'
          OR v.phone ILIKE '%' || v_search || '%'
        )
      GROUP BY v.id, v.name, pay.unallocated, open_amt.amt, open_age.days
      HAVING (
        NOT v_age_filter
        OR COALESCE(SUM(b.balance_due) FILTER (
          WHERE b.id IS NOT NULL
            AND ABS(COALESCE(b.balance_due, 0)) > 0.001
            AND public.erp_report_age_in_range(
              public.erp_purchase_bill_days_past_due(
                p_as_of, b.due_date::date, b.purchase_date::date, b.created_at
              ),
              p_age_min,
              p_age_max
            )
        ), 0) <> 0
        OR (
          ABS(open_amt.amt) > 0.001
          AND public.erp_report_age_in_range(open_age.days, p_age_min, p_age_max)
        )
      )
    ) r
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.erp_report_party_opening_balance_date(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_report_customer_opening_visible_for_salesman(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.erp_report_party_opening_days_past_due(text, date, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;