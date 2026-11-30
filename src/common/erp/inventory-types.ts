/** Phase 4 inventory + transfer types. */

export interface ErpStoreListRow {
  id: string;
  company_id: string;
  name: string;
  code: string | null;
  phone: string | null;
  is_active: boolean;
  store_type: string | null;
  country: string | null;
  currency: string | null;
  markup_percent: number;
}

export interface StockAdjustmentLineInput {
  productId: string;
  direction: "add" | "remove";
  quantity: number;
  purchaseCost: number;
}

export interface OpeningStockLineInput {
  productId: string;
  quantity: number;
  unitCost: number;
}

export interface ErpOpeningStockListRow {
  id: string;
  opening_number: string;
  store_id: string;
  opening_date: string;
  status: string;
  total_value: number;
  store_name: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface OpeningStockWorksheetPendingRow {
  product_id: string;
  product_name: string;
  barcode: string | null;
  default_unit_cost: number;
}

export interface OpeningStockWorksheetRecordedRow {
  opening_id: string;
  line_id: string;
  product_id: string;
  product_name: string;
  barcode: string | null;
  quantity: number;
  unit_cost: number;
  line_total: number;
  opening_number: string;
  opening_date: string;
  locked: boolean;
}

export interface OpeningStockWorksheetPayload {
  pending: OpeningStockWorksheetPendingRow[];
  recorded: OpeningStockWorksheetRecordedRow[];
}

export interface TransferRequestLineInput {
  productId: string;
  quantity: number;
  sourceAvailable?: number;
  transferPrice?: number;
  salesPrice?: number;
  averagePurchaseCost?: number;
  note?: string | null;
}

export interface StoreTransferLineInput {
  productId: string;
  quantity: number;
  purchasePrice?: number;
  salesPrice?: number;
  markupPercent?: number;
  markupType?: string | null;
  markupAmount?: number;
  transferPrice: number;
}

export interface ErpStockAdjustmentListRow {
  id: string;
  adjustment_number: string;
  store_id: string;
  adjustment_date: string;
  status: string;
  total_add_cost: number;
  total_remove_cost: number;
  store_name: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ErpTransferRequestListRow {
  id: string;
  request_number: string;
  from_store_id: string;
  to_store_id: string;
  request_date: string;
  status: string;
  from_store_name: string | null;
  to_store_name: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ErpStoreTransferListRow {
  id: string;
  transfer_number: string;
  from_store_id: string;
  to_store_id: string;
  transfer_date: string;
  status: string;
  from_store_name: string | null;
  to_store_name: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface StockDetailRow {
  product_id: string;
  variant_id: string | null;
  product_name: string;
  variant_name: string | null;
  central_stock: number;
  store_stock: number | null;
  purchase_price: number | null;
  sales_price: number | null;
  barcode: string | null;
  /** Set when list scope is all stores. */
  store_count?: number;
  stock_value?: number;
  scope?: "store" | "all";
}

export interface TransferStatementLine {
  date: string;
  type: string;
  reference: string;
  stock_out: number;
  stock_in: number;
  amount: number;
  payments: number;
}

export interface TransferStatementSummary {
  openingBalance: number;
  totalStockOut: number;
  totalStockIn: number;
  totalAmount: number;
  totalPayments: number;
  paymentBalance: number;
  lines: TransferStatementLine[];
}

export interface ItemTransactionRow {
  id: string;
  created_at: string;
  store_id: string | null;
  store_name: string | null;
  transfer_store_id: string | null;
  transfer_store_name: string | null;
  type: string;
  variant_id: string | null;
  product_name: string;
  variant_name: string | null;
  barcode: string | null;
  quantity: number;
  transaction_price: number | null;
  balance_after: number | null;
  reference_id: string | null;
  reference_type: string | null;
  reason: string | null;
  invoice_number: string | null;
}

export type MinusStockDetailInvoiceRow = {
  invoice_id: string;
  invoice_number: string;
  invoice_status: string;
  salesman_name: string;
  issued_at: string | null;
  movement_at: string;
  quantity: number;
  unit_price: number;
  line_amount: number;
  balance_after: number;
};

export type MinusStockDetailPayload = {
  product_id: string;
  store_id: string;
  product_code: string;
  product_barcode: string | null;
  product_name: string;
  category_name: string | null;
  brand_name: string | null;
  store_name: string;
  current_stock: number;
  opening_stock_before_negative: number;
  first_negative_at: string | null;
  latest_invoice_id: string | null;
  invoices: MinusStockDetailInvoiceRow[];
};

export interface ErpTransferPaymentListRow {
  id: string;
  payment_number: string;
  transfer_id: string;
  transfer_number: string | null;
  from_store_id: string;
  to_store_id: string;
  from_store_name: string | null;
  to_store_name: string | null;
  payment_date: string;
  payment_mode: string;
  amount: number;
  reference: string | null;
  notes: string | null;
}

export interface PendingTransferPaymentRow {
  transfer_id: string;
  transfer_number: string;
  transfer_date: string;
  from_store_id: string;
  to_store_id: string;
  from_store_name: string | null;
  to_store_name: string | null;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  status: string;
}

export interface StoreCreateInput {
  name: string;
  code?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  phone?: string | null;
  description?: string | null;
  storeType?: string | null;
  markupPercent?: number;
  country?: string | null;
  currency?: string | null;
  trn?: string | null;
  taxTemplate?: string | null;
  isActive?: boolean;
  logoUrl?: string | null;
}

export const STORE_TYPES = ["Warehouse", "Retail", "Wholesale", "Van Sale"] as const;
