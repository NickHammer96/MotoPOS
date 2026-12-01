import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const DATA_DIR = dataDir;
export const DB_FILE = path.join(dataDir, 'motopos.db');
export const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

/** Bỏ dấu tiếng Việt + chữ thường, để tìm kiếm gõ không dấu vẫn ra (VD: "cong thay" -> "Công thay nhớt") */
export function unaccent(v) {
  if (v == null) return '';
  return String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}
db.function('unaccent', { deterministic: true }, unaccent);

db.exec(`
-- Chi nhánh (mỗi cửa hàng). Hàng hóa, tồn kho, hóa đơn, phiếu nhập tách theo chi nhánh;
-- khách hàng, nhà cung cấp, nhóm hàng dùng chung.
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  barcode TEXT,
  name TEXT NOT NULL,
  part_no TEXT,                      -- mã phụ tùng của hãng / mã OEM
  brand TEXT,                        -- hãng sản xuất (Honda, Yamaha, NGK, Castrol...)
  compatible_models TEXT,            -- dòng xe lắp được (Wave Alpha, Vision, Exciter 150...)
  location TEXT,                     -- vị trí kệ trong kho
  category_id INTEGER REFERENCES categories(id),
  base_unit TEXT NOT NULL DEFAULT 'Cái',
  cost_price REAL NOT NULL DEFAULT 0,
  sale_price REAL NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 0,
  is_service INTEGER NOT NULL DEFAULT 0, -- 1 = dịch vụ/tiền công: không quản lý tồn kho
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Đơn vị quy đổi: 1 Bộ = 2 Cái, 1 Thùng = 24 Chai ... (factor tính theo đơn vị cơ bản)
CREATE TABLE IF NOT EXISTS product_units (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  unit_name TEXT NOT NULL,
  factor INTEGER NOT NULL CHECK (factor > 0),
  sale_price REAL NOT NULL DEFAULT 0,
  UNIQUE(product_id, unit_name)
);

-- Tồn kho theo từng đợt nhập (để tính giá vốn nhập trước xuất trước); số lượng tính theo đơn vị cơ bản.
-- expiry_date để trống với phụ tùng (giữ cột để dùng cho dầu nhớt có hạn nếu cần).
CREATE TABLE IF NOT EXISTS batches (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  lot_no TEXT NOT NULL,
  expiry_date TEXT,
  quantity INTEGER NOT NULL DEFAULT 0,
  cost_price REAL NOT NULL DEFAULT 0,
  purchase_id INTEGER,
  received_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_batches_product ON batches(product_id, expiry_date);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  note TEXT,
  total_spent REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  tax_code TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  customer_id INTEGER REFERENCES customers(id),
  subtotal REAL NOT NULL,
  discount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL,
  paid REAL NOT NULL DEFAULT 0,
  cost_total REAL NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  note TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_invoices_created ON invoices(created_at);

CREATE TABLE IF NOT EXISTS invoice_items (
  id INTEGER PRIMARY KEY,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  unit_name TEXT NOT NULL,
  factor INTEGER NOT NULL,
  quantity REAL NOT NULL,
  unit_price REAL NOT NULL,
  amount REAL NOT NULL,
  cost_amount REAL NOT NULL DEFAULT 0
);

-- Xuất kho theo đợt nhập cho từng dòng hóa đơn (nhập trước xuất trước)
CREATE TABLE IF NOT EXISTS invoice_item_batches (
  id INTEGER PRIMARY KEY,
  invoice_item_id INTEGER NOT NULL REFERENCES invoice_items(id) ON DELETE CASCADE,
  batch_id INTEGER NOT NULL REFERENCES batches(id),
  quantity INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  supplier_id INTEGER REFERENCES suppliers(id),
  total REAL NOT NULL DEFAULT 0,
  paid REAL NOT NULL DEFAULT 0,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id INTEGER PRIMARY KEY,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  batch_id INTEGER REFERENCES batches(id),
  lot_no TEXT NOT NULL,
  expiry_date TEXT,
  unit_name TEXT NOT NULL,
  factor INTEGER NOT NULL,
  quantity REAL NOT NULL,
  unit_cost REAL NOT NULL,
  amount REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'staff')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,               -- SHA-256 của token trong cookie
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
`);

// ---------- Nâng cấp CSDL cũ ----------
function addColumn(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumn('invoices', 'user_id', 'INTEGER');
addColumn('purchases', 'user_id', 'INTEGER');
addColumn('users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'locked_until', 'INTEGER');

addColumn('purchases', 'updated_at', 'TEXT');
addColumn('purchases', 'updated_by', 'INTEGER');
addColumn('purchases', 'status', "TEXT NOT NULL DEFAULT 'completed'");
addColumn('purchases', 'cancelled_at', 'TEXT');
addColumn('purchases', 'cancelled_by', 'INTEGER');
addColumn('purchases', 'cancel_reason', 'TEXT');

// ---------- Đa chi nhánh ----------
addColumn('products', 'branch_id', 'INTEGER REFERENCES branches(id)');
addColumn('invoices', 'branch_id', 'INTEGER REFERENCES branches(id)');
addColumn('purchases', 'branch_id', 'INTEGER REFERENCES branches(id)');
addColumn('users', 'branch_id', 'INTEGER REFERENCES branches(id)'); // NULL = chủ cửa hàng (mọi chi nhánh)
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_products_branch ON products(branch_id);
  CREATE INDEX IF NOT EXISTS idx_invoices_branch ON invoices(branch_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_purchases_branch ON purchases(branch_id);
`);
// CSDL cũ (chưa có chi nhánh): tạo "Chi nhánh 1" và gán toàn bộ dữ liệu hiện có vào đó
if (!db.prepare('SELECT 1 FROM branches').get()) {
  db.prepare("INSERT INTO branches (code, name) VALUES ('CN01', 'Chi nhánh 1')").run();
}
{
  const first = db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  for (const t of ['products', 'invoices', 'purchases']) {
    db.prepare(`UPDATE ${t} SET branch_id = ? WHERE branch_id IS NULL`).run(first);
  }
  db.prepare("UPDATE users SET branch_id = ? WHERE branch_id IS NULL AND role = 'staff'").run(first);
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Sinh mã tự tăng dạng PREFIX000001 */
export function nextCode(table, prefix, width = 6) {
  const row = db
    .prepare(
      `SELECT MAX(CAST(SUBSTR(code, ?) AS INTEGER)) AS n FROM ${table} WHERE code GLOB ?`
    )
    .get(prefix.length + 1, `${prefix}[0-9]*`);
  return prefix + String((row?.n || 0) + 1).padStart(width, '0');
}

export function nowLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
