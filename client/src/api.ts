export interface Branch {
  id: number;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  active: number;
}

export interface ProductUnit {
  id?: number;
  unit_name: string;
  factor: number;
  sale_price: number;
}

export interface Product {
  id: number;
  code: string;
  barcode: string | null;
  name: string;
  part_no: string | null;
  brand: string | null;
  compatible_models: string | null;
  location: string | null;
  category_id: number | null;
  category_name: string | null;
  base_unit: string;
  cost_price: number;
  sale_price: number;
  min_stock: number;
  is_service: number;
  branch_id: number;
  branch_name?: string | null;
  stock: number;
  stock_value?: number;
  units: ProductUnit[];
  batches?: Batch[];
}

export interface Batch {
  id: number;
  product_id: number;
  lot_no: string;
  expiry_date: string | null;
  quantity: number;
  cost_price: number;
  received_at: string;
}

export interface Category { id: number; name: string }

export interface Customer {
  id: number;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  total_spent: number;
  created_at: string;
}

export interface Supplier {
  id: number;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  tax_code: string | null;
  total_purchased?: number;
  debt?: number;
}

export interface InvoiceItem {
  id: number;
  product_id: number;
  product_code: string;
  product_name: string;
  unit_name: string;
  quantity: number;
  unit_price: number;
  amount: number;
  batches: { quantity: number; lot_no: string; expiry_date: string | null }[];
}

export interface Invoice {
  id: number;
  code: string;
  customer_id: number | null;
  customer_name: string | null;
  customer_phone?: string | null;
  seller_name?: string | null;
  branch_id: number;
  branch_name?: string | null;
  branch_address?: string | null;
  branch_phone?: string | null;
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  cost_total: number;
  payment_method: string;
  note: string | null;
  status: 'completed' | 'cancelled';
  created_at: string;
  items?: InvoiceItem[];
}

export interface Purchase {
  id: number;
  code: string;
  supplier_id: number | null;
  supplier_name: string | null;
  branch_id: number;
  branch_name?: string | null;
  total: number;
  paid: number;
  note: string | null;
  created_at: string;
  updated_at?: string | null;
  updated_by_name?: string | null;
  items_editable?: boolean;
  status?: 'completed' | 'cancelled';
  cancelled_at?: string | null;
  cancelled_by_name?: string | null;
  cancel_reason?: string | null;
  items?: {
    id: number;
    product_id: number;
    product_code: string;
    product_name: string;
    lot_no: string;
    expiry_date: string | null;
    unit_name: string;
    quantity: number;
    unit_cost: number;
    amount: number;
  }[];
}

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: 'admin' | 'staff';
  active?: number;
  created_at?: string;
  failed_attempts?: number;
  locked_until?: number | null;
  branch_id?: number | null;
  branch_name?: string | null;
}

/** Chi nhánh đang chọn (chủ cửa hàng): 'all' hoặc id. Gửi kèm mọi yêu cầu qua header X-Branch-Id */
let branchHeader = 'all';
export function setBranchHeader(v: string) {
  branchHeader = v;
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${url}`, {
    method,
    credentials: 'same-origin',
    headers: { 'X-Branch-Id': branchHeader, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  // Phiên đăng nhập hết hạn → báo cho App quay về màn hình đăng nhập
  if (res.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('motopos:unauthorized'));
  if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`);
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body: unknown) => request<T>('PUT', url, body),
  del: <T>(url: string) => request<T>('DELETE', url),
  /** Gửi dữ liệu nhị phân (VD: file ghi âm) */
  upload: async <T>(url: string, blob: Blob): Promise<T> => {
    const res = await fetch(`/api${url}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Branch-Id': branchHeader, 'Content-Type': blob.type || 'application/octet-stream' },
      body: blob,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) window.dispatchEvent(new Event('motopos:unauthorized'));
    if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`);
    return data as T;
  },
};

export function qs(params: Record<string, string | number | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : '';
}

const moneyFmt = new Intl.NumberFormat('vi-VN');
/** Đơn vị tiền tệ hiển thị sau mọi số tiền (đổi thành 'đ' hoặc '₫' nếu muốn ngắn gọn hơn) */
export const CURRENCY = '₫';
/** Số tiền kèm đơn vị, VD: 1.500 ₫ */
export const money = (n: number | null | undefined) => `${moneyFmt.format(Math.round(n || 0))} ${CURRENCY}`;
/** Số tiền không kèm đơn vị (dùng khi đơn vị đã ghi ở tiêu đề) */
export const amount = (n: number | null | undefined) => moneyFmt.format(Math.round(n || 0));
export const qty = (n: number | null | undefined) => moneyFmt.format(n || 0);

export function fmtDate(s: string | null | undefined) {
  if (!s) return '—';
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
export function fmtDateTime(s: string | null | undefined) {
  if (!s) return '—';
  return `${fmtDate(s)} ${s.slice(11, 16)}`;
}

export function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function daysUntil(date: string | null) {
  if (!date) return Infinity;
  const ms = new Date(date + 'T00:00:00').getTime() - new Date(todayISO() + 'T00:00:00').getTime();
  return Math.round(ms / 86400000);
}

export const PAYMENT_LABEL: Record<string, string> = {
  cash: 'Tiền mặt',
  transfer: 'Chuyển khoản',
  card: 'Thẻ',
};
