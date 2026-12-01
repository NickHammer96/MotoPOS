import express from 'express';
import { requireAdmin } from './auth.js';
import { runBackup } from './backup.js';
import { assertBranch, branchScope, writeBranch } from './branch.js';
import { db, HttpError, nextCode, unaccent } from './db.js';
import {
  cancelInvoice, cancelPurchase, createInvoice, createPurchase, getInvoice, getPurchase, updatePurchase,
} from './services.js';

export const api = express.Router();

const today = () => db.prepare("SELECT date('now','localtime') AS d").get().d;

function like(q) {
  return `%${String(q || '').trim()}%`;
}

function required(value, label) {
  if (value == null || String(value).trim() === '') throw new HttpError(400, `Vui lòng nhập ${label}`);
  return String(value).trim();
}

// ---------- Danh mục (dùng chung) ----------
api.get('/categories', (req, res) => {
  res.json(db.prepare('SELECT * FROM categories ORDER BY name').all());
});
api.post('/categories', requireAdmin, (req, res) => {
  const name = required(req.body.name, 'tên nhóm hàng');
  const r = db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)').run(name);
  res.json(db.prepare('SELECT * FROM categories WHERE name = ?').get(name) ?? { id: r.lastInsertRowid, name });
});

// ---------- Hàng hóa (theo chi nhánh) ----------
const PRODUCT_SELECT = `
  SELECT p.*, c.name AS category_name, br.name AS branch_name,
    COALESCE(SUM(b.quantity), 0) AS stock,
    COALESCE(SUM(b.quantity * b.cost_price), 0) AS stock_value
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN branches br ON br.id = p.branch_id
  LEFT JOIN batches b ON b.product_id = p.id
`;

/** Nhân viên không được xem giá vốn */
function hideCost(req, products) {
  if (req.user?.role === 'admin') return products;
  for (const p of products) {
    delete p.cost_price;
    delete p.stock_value;
    for (const b of p.batches || []) delete b.cost_price;
  }
  return products;
}

function attachUnits(products) {
  if (products.length === 0) return products;
  const ids = products.map((p) => p.id);
  const units = db
    .prepare(`SELECT * FROM product_units WHERE product_id IN (${ids.map(() => '?').join(',')}) ORDER BY factor`)
    .all(...ids);
  const map = new Map();
  for (const u of units) {
    if (!map.has(u.product_id)) map.set(u.product_id, []);
    map.get(u.product_id).push(u);
  }
  for (const p of products) p.units = map.get(p.id) || [];
  return products;
}

function loadProduct(req, id) {
  const p = db.prepare('SELECT id, branch_id FROM products WHERE id = ?').get(id);
  if (!p) throw new HttpError(404, 'Không tìm thấy hàng hóa');
  assertBranch(req, p.branch_id, 'Không tìm thấy hàng hóa');
  return p;
}

api.get('/products', (req, res) => {
  const { q, category_id, filter, brand } = req.query;
  const where = ['p.active = 1', '(@branch IS NULL OR p.branch_id = @branch)'];
  const params = { branch: branchScope(req) };
  if (q) {
    // Tìm theo tên, mã, mã vạch, mã phụ tùng, hãng hoặc dòng xe; nhiều từ thì phải khớp tất cả (VD: "nhông wave")
    String(q).trim().split(/\s+/).slice(0, 5).forEach((word, i) => {
      where.push(
        `(unaccent(p.name) LIKE @q${i} OR unaccent(p.code) LIKE @q${i} OR p.barcode LIKE @q${i}
          OR unaccent(p.part_no) LIKE @q${i} OR unaccent(p.brand) LIKE @q${i} OR unaccent(p.compatible_models) LIKE @q${i})`
      );
      params['q' + i] = like(unaccent(word));
    });
  }
  if (brand) {
    where.push('p.brand = @brand');
    params.brand = String(brand);
  }
  if (category_id) {
    where.push('p.category_id = @category_id');
    params.category_id = Number(category_id);
  }
  let having = '';
  if (filter === 'low') having = 'HAVING p.is_service = 0 AND stock <= p.min_stock';
  if (filter === 'instock') having = 'HAVING stock > 0';
  if (filter === 'sellable') having = 'HAVING stock > 0 OR p.is_service = 1'; // màn hình bán hàng
  if (filter === 'outofstock') having = 'HAVING p.is_service = 0 AND stock = 0';
  if (filter === 'service') having = 'HAVING p.is_service = 1';

  const rows = db
    .prepare(`${PRODUCT_SELECT} WHERE ${where.join(' AND ')} GROUP BY p.id ${having} ORDER BY p.name LIMIT 500`)
    .all(params);
  res.json(hideCost(req, attachUnits(rows)));
});

api.get('/products/:id', (req, res) => {
  loadProduct(req, Number(req.params.id));
  const p = db.prepare(`${PRODUCT_SELECT} WHERE p.id = @id GROUP BY p.id`).get({ id: Number(req.params.id) });
  attachUnits([p]);
  p.batches = db
    .prepare('SELECT * FROM batches WHERE product_id = ? AND quantity > 0 ORDER BY id')
    .all(p.id);
  hideCost(req, [p]);
  res.json(p);
});

function saveUnits(productId, units) {
  if (!Array.isArray(units)) return;
  db.prepare('DELETE FROM product_units WHERE product_id = ?').run(productId);
  const ins = db.prepare('INSERT INTO product_units (product_id, unit_name, factor, sale_price) VALUES (?, ?, ?, ?)');
  const seen = new Set();
  for (const u of units) {
    const name = String(u.unit_name || '').trim();
    const factor = Math.round(Number(u.factor));
    if (!name || !(factor > 1) || seen.has(name)) continue;
    seen.add(name);
    ins.run(productId, name, factor, Number(u.sale_price) || 0);
  }
}

function productFields(b) {
  return {
    barcode: b.barcode || null,
    name: required(b.name, 'tên hàng'),
    part_no: String(b.part_no || '').trim() || null,
    brand: String(b.brand || '').trim() || null,
    compatible_models: String(b.compatible_models || '').trim() || null,
    location: String(b.location || '').trim() || null,
    category_id: b.category_id ? Number(b.category_id) : null,
    base_unit: required(b.base_unit || 'Cái', 'đơn vị cơ bản'),
    cost_price: Number(b.cost_price) || 0,
    sale_price: Number(b.sale_price) || 0,
    min_stock: Math.max(0, Math.round(Number(b.min_stock) || 0)),
    is_service: b.is_service ? 1 : 0,
  };
}

api.post('/products', requireAdmin, (req, res) => {
  const branchId = writeBranch(req, req.body.branch_id);
  const f = productFields(req.body);
  const code = String(req.body.code || '').trim() || nextCode('products', 'SP');
  if (db.prepare('SELECT 1 FROM products WHERE code = ?').get(code)) throw new HttpError(400, `Mã hàng ${code} đã tồn tại`);
  const id = db.transaction(() => {
    const r = db
      .prepare(
        `INSERT INTO products (code, barcode, name, part_no, brand, compatible_models, location, category_id,
           base_unit, cost_price, sale_price, min_stock, is_service, branch_id)
         VALUES (@code, @barcode, @name, @part_no, @brand, @compatible_models, @location, @category_id,
           @base_unit, @cost_price, @sale_price, @min_stock, @is_service, @branch_id)`
      )
      .run({ ...f, code, branch_id: branchId });
    saveUnits(r.lastInsertRowid, req.body.units);
    return r.lastInsertRowid;
  })();
  res.json({ id });
});

api.put('/products/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  loadProduct(req, id);
  const f = productFields(req.body);
  db.transaction(() => {
    db.prepare(
      `UPDATE products SET barcode=@barcode, name=@name, part_no=@part_no, brand=@brand,
         compatible_models=@compatible_models, location=@location, category_id=@category_id, base_unit=@base_unit,
         cost_price=@cost_price, sale_price=@sale_price, min_stock=@min_stock, is_service=@is_service WHERE id=@id`
    ).run({ ...f, id });
    saveUnits(id, req.body.units);
  })();
  res.json({ id });
});

// Danh sách hãng đang có (để lọc nhanh)
api.get('/brands', (req, res) => {
  res.json(
    db
      .prepare(
        `SELECT DISTINCT brand FROM products WHERE active = 1 AND brand IS NOT NULL AND brand <> ''
           AND (@branch IS NULL OR branch_id = @branch) ORDER BY brand`
      )
      .all({ branch: branchScope(req) })
      .map((r) => r.brand)
  );
});

api.delete('/products/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  loadProduct(req, id);
  db.prepare('UPDATE products SET active = 0 WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- Khách hàng (dùng chung) ----------
api.get('/customers', (req, res) => {
  const q = req.query.q;
  const rows = q
    ? db.prepare('SELECT * FROM customers WHERE unaccent(name) LIKE ? OR phone LIKE ? OR code LIKE ? OR unaccent(note) LIKE ? ORDER BY name LIMIT 200').all(like(unaccent(q)), like(q), like(q), like(unaccent(q)))
    : db.prepare('SELECT * FROM customers ORDER BY id DESC LIMIT 500').all();
  res.json(rows);
});
api.get('/customers/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(req.params.id));
  if (!c) throw new HttpError(404, 'Không tìm thấy khách hàng');
  c.invoices = db
    .prepare(
      `SELECT i.*, br.name AS branch_name FROM invoices i LEFT JOIN branches br ON br.id = i.branch_id
       WHERE i.customer_id = @id AND (@branch IS NULL OR i.branch_id = @branch) ORDER BY i.id DESC LIMIT 50`
    )
    .all({ id: c.id, branch: branchScope(req) });
  res.json(c);
});
api.post('/customers', (req, res) => {
  const b = req.body;
  const code = String(b.code || '').trim() || nextCode('customers', 'KH');
  const r = db
    .prepare('INSERT INTO customers (code, name, phone, address, note) VALUES (?, ?, ?, ?, ?)')
    .run(code, required(b.name, 'tên khách hàng'), b.phone || null, b.address || null, b.note || null);
  res.json(db.prepare('SELECT * FROM customers WHERE id = ?').get(r.lastInsertRowid));
});
api.put('/customers/:id', (req, res) => {
  const b = req.body;
  db.prepare('UPDATE customers SET name = ?, phone = ?, address = ?, note = ? WHERE id = ?')
    .run(required(b.name, 'tên khách hàng'), b.phone || null, b.address || null, b.note || null, Number(req.params.id));
  res.json(db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(req.params.id)));
});

// Xóa khách hàng: hóa đơn cũ vẫn giữ (ghi là khách lẻ)
api.delete('/customers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM customers WHERE id = ?').get(id)) throw new HttpError(404, 'Không tìm thấy khách hàng');
  db.transaction(() => {
    db.prepare('UPDATE invoices SET customer_id = NULL WHERE customer_id = ?').run(id);
    db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  })();
  res.json({ ok: true });
});

// ---------- Nhà cung cấp (dùng chung, chỉ chủ cửa hàng) ----------
api.get('/suppliers', requireAdmin, (req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*, COALESCE(SUM(p.total), 0) AS total_purchased, COALESCE(SUM(p.total - p.paid), 0) AS debt
       FROM suppliers s LEFT JOIN purchases p ON p.supplier_id = s.id AND p.status = 'completed' AND (@branch IS NULL OR p.branch_id = @branch)
       WHERE (@q IS NULL OR s.name LIKE @q OR s.phone LIKE @q OR s.code LIKE @q)
       GROUP BY s.id ORDER BY s.name`
    )
    .all({ q: req.query.q ? like(req.query.q) : null, branch: branchScope(req) });
  res.json(rows);
});
api.post('/suppliers', requireAdmin, (req, res) => {
  const b = req.body;
  const code = String(b.code || '').trim() || nextCode('suppliers', 'NCC', 4);
  const r = db
    .prepare('INSERT INTO suppliers (code, name, phone, address, tax_code) VALUES (?, ?, ?, ?, ?)')
    .run(code, required(b.name, 'tên nhà cung cấp'), b.phone || null, b.address || null, b.tax_code || null);
  res.json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(r.lastInsertRowid));
});
api.put('/suppliers/:id', requireAdmin, (req, res) => {
  const b = req.body;
  db.prepare('UPDATE suppliers SET name = ?, phone = ?, address = ?, tax_code = ? WHERE id = ?')
    .run(required(b.name, 'tên nhà cung cấp'), b.phone || null, b.address || null, b.tax_code || null, Number(req.params.id));
  res.json(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(req.params.id)));
});

// Xóa nhà cung cấp: không cho xóa khi còn nợ; phiếu nhập cũ vẫn giữ
api.delete('/suppliers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM suppliers WHERE id = ?').get(id)) throw new HttpError(404, 'Không tìm thấy nhà cung cấp');
  const debt = db.prepare("SELECT COALESCE(SUM(total - paid), 0) AS d FROM purchases WHERE supplier_id = ? AND status = 'completed'").get(id).d;
  if (debt > 0) throw new HttpError(400, 'Nhà cung cấp này còn nợ chưa trả hết nên không xóa được. Hãy trả hết nợ trước.');
  db.transaction(() => {
    db.prepare('UPDATE purchases SET supplier_id = NULL WHERE supplier_id = ?').run(id);
    db.prepare('DELETE FROM suppliers WHERE id = ?').run(id);
  })();
  res.json({ ok: true });
});

// ---------- Hóa đơn (theo chi nhánh) ----------
api.get('/invoices', (req, res) => {
  const { from, to, q, status } = req.query;
  const rows = db
    .prepare(
      `SELECT i.*, c.name AS customer_name, u.full_name AS seller_name, br.name AS branch_name FROM invoices i
       LEFT JOIN customers c ON c.id = i.customer_id LEFT JOIN users u ON u.id = i.user_id
       LEFT JOIN branches br ON br.id = i.branch_id
       WHERE (@branch IS NULL OR i.branch_id = @branch)
         AND (@from IS NULL OR date(i.created_at) >= @from)
         AND (@to IS NULL OR date(i.created_at) <= @to)
         AND (@status IS NULL OR i.status = @status)
         AND (@q IS NULL OR i.code LIKE @q OR c.name LIKE @q OR c.phone LIKE @q)
       ORDER BY i.id DESC LIMIT 500`
    )
    .all({ branch: branchScope(req), from: from || null, to: to || null, status: status || null, q: q ? like(q) : null });
  res.json(rows);
});
api.get('/invoices/:id', (req, res) => {
  const inv = getInvoice(Number(req.params.id));
  assertBranch(req, inv.branch_id, 'Không tìm thấy hóa đơn');
  res.json(inv);
});
api.post('/invoices', (req, res) => {
  const branchId = writeBranch(req, req.body.branch_id);
  res.json(createInvoice({ ...req.body, branch_id: branchId, user_id: req.user.id }));
});
api.post('/invoices/:id/cancel', requireAdmin, (req, res) => {
  const inv = getInvoice(Number(req.params.id));
  assertBranch(req, inv.branch_id, 'Không tìm thấy hóa đơn');
  res.json(cancelInvoice(inv.id));
});

// Xóa hẳn hóa đơn: chỉ hóa đơn ĐÃ HỦY (hàng đã được trả lại kho khi hủy)
api.delete('/invoices/:id', requireAdmin, (req, res) => {
  const inv = getInvoice(Number(req.params.id));
  assertBranch(req, inv.branch_id, 'Không tìm thấy hóa đơn');
  if (inv.status !== 'cancelled') throw new HttpError(400, 'Chỉ xóa được hóa đơn đã hủy. Hãy hủy hóa đơn trước (hàng sẽ được trả lại kho).');
  db.prepare('DELETE FROM invoices WHERE id = ?').run(inv.id);
  res.json({ ok: true });
});

// ---------- Nhập hàng (theo chi nhánh, chỉ chủ cửa hàng) ----------
api.get('/purchases', requireAdmin, (req, res) => {
  const { from, to, q } = req.query;
  const rows = db
    .prepare(
      `SELECT p.*, s.name AS supplier_name, br.name AS branch_name FROM purchases p
       LEFT JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN branches br ON br.id = p.branch_id
       WHERE (@branch IS NULL OR p.branch_id = @branch)
         AND (@from IS NULL OR date(p.created_at) >= @from)
         AND (@to IS NULL OR date(p.created_at) <= @to)
         AND (@q IS NULL OR p.code LIKE @q OR s.name LIKE @q)
         AND (@status IS NULL OR p.status = @status)
       ORDER BY p.id DESC LIMIT 500`
    )
    .all({ branch: branchScope(req), from: from || null, to: to || null, q: q ? like(q) : null, status: req.query.status || null });
  res.json(rows);
});
api.get('/purchases/:id', requireAdmin, (req, res) => {
  const p = getPurchase(Number(req.params.id));
  assertBranch(req, p.branch_id, 'Không tìm thấy phiếu nhập');
  res.json(p);
});
api.put('/purchases/:id', requireAdmin, (req, res) => {
  const p = getPurchase(Number(req.params.id));
  assertBranch(req, p.branch_id, 'Không tìm thấy phiếu nhập');
  res.json(updatePurchase(p.id, req.body, req.user.id));
});
api.post('/purchases/:id/cancel', requireAdmin, (req, res) => {
  const p = getPurchase(Number(req.params.id));
  assertBranch(req, p.branch_id, 'Không tìm thấy phiếu nhập');
  res.json(cancelPurchase(p.id, req.user.id, req.body.reason));
});
api.post('/purchases', requireAdmin, (req, res) => {
  const branchId = writeBranch(req, req.body.branch_id);
  res.json(createPurchase({ ...req.body, branch_id: branchId, user_id: req.user.id }));
});

// ---------- Tổng quan ----------
api.get('/dashboard', requireAdmin, (req, res) => {
  const t = today();
  const branch = branchScope(req);
  const sumDay = db.prepare(
    `SELECT COUNT(*) AS invoices, COALESCE(SUM(total), 0) AS revenue, COALESCE(SUM(total - cost_total), 0) AS profit
     FROM invoices WHERE status = 'completed' AND date(created_at) = @d AND (@branch IS NULL OR branch_id = @branch)`
  );
  const last7 = db
    .prepare(
      `WITH RECURSIVE days(d) AS (SELECT date(@t, '-6 day') UNION ALL SELECT date(d, '+1 day') FROM days WHERE d < @t)
       SELECT days.d AS date, COALESCE(SUM(i.total), 0) AS revenue, COALESCE(SUM(i.total - i.cost_total), 0) AS profit
       FROM days LEFT JOIN invoices i ON date(i.created_at) = days.d AND i.status = 'completed'
         AND (@branch IS NULL OR i.branch_id = @branch)
       GROUP BY days.d ORDER BY days.d`
    )
    .all({ t, branch });
  const topProducts = db
    .prepare(
      `SELECT p.id, p.name, SUM(ii.quantity * ii.factor) AS qty, p.base_unit, SUM(ii.amount) AS revenue, br.name AS branch_name
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id JOIN products p ON p.id = ii.product_id
       LEFT JOIN branches br ON br.id = p.branch_id
       WHERE i.status = 'completed' AND date(i.created_at) >= date(@t, '-29 day') AND (@branch IS NULL OR i.branch_id = @branch)
       GROUP BY p.id ORDER BY revenue DESC LIMIT 5`
    )
    .all({ t, branch });
  // Giá trị tồn kho (theo giá vốn từng đợt nhập)
  const stock = db
    .prepare(
      `SELECT COUNT(DISTINCT CASE WHEN b.quantity > 0 THEN p.id END) AS items,
         COALESCE(SUM(b.quantity), 0) AS quantity, COALESCE(SUM(b.quantity * b.cost_price), 0) AS value
       FROM products p LEFT JOIN batches b ON b.product_id = p.id
       WHERE p.active = 1 AND p.is_service = 0 AND (@branch IS NULL OR p.branch_id = @branch)`
    )
    .get({ branch });
  const lowStock = db
    .prepare(
      `SELECT p.id, p.name, p.part_no, p.location, p.base_unit, p.min_stock, br.name AS branch_name,
         COALESCE(SUM(b.quantity), 0) AS stock
       FROM products p LEFT JOIN batches b ON b.product_id = p.id LEFT JOIN branches br ON br.id = p.branch_id
       WHERE p.active = 1 AND p.is_service = 0 AND (@branch IS NULL OR p.branch_id = @branch)
       GROUP BY p.id HAVING stock <= p.min_stock ORDER BY stock LIMIT 20`
    )
    .all({ branch });
  const recent = db
    .prepare(
      `SELECT i.id, i.code, i.total, i.created_at, i.status, c.name AS customer_name, br.name AS branch_name
       FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id LEFT JOIN branches br ON br.id = i.branch_id
       WHERE (@branch IS NULL OR i.branch_id = @branch) ORDER BY i.id DESC LIMIT 8`
    )
    .all({ branch });
  // Khi xem tất cả: so sánh các chi nhánh (hôm nay và 30 ngày)
  const byBranch = branch
    ? []
    : db
        .prepare(
          `SELECT br.id, br.name,
             COALESCE(SUM(CASE WHEN date(i.created_at) = @t THEN i.total END), 0) AS today_revenue,
             COUNT(CASE WHEN date(i.created_at) = @t THEN 1 END) AS today_invoices,
             COALESCE(SUM(i.total), 0) AS revenue_30d,
             COALESCE(SUM(i.total - i.cost_total), 0) AS profit_30d
           FROM branches br LEFT JOIN invoices i ON i.branch_id = br.id AND i.status = 'completed'
             AND date(i.created_at) >= date(@t, '-29 day')
           WHERE br.active = 1 GROUP BY br.id ORDER BY br.id`
        )
        .all({ t });

  res.json({
    today: sumDay.get({ d: t, branch }),
    yesterday: sumDay.get({ d: db.prepare("SELECT date(?, '-1 day') AS d").get(t).d, branch }),
    last7,
    topProducts,
    stock,
    lowStock,
    recent,
    byBranch,
  });
});

// ---------- Báo cáo ----------
api.get('/reports/sales', requireAdmin, (req, res) => {
  const to = req.query.to || today();
  const from = req.query.from || db.prepare("SELECT date(?, '-29 day') AS d").get(to).d;
  const p = { from, to, branch: branchScope(req) };
  const byDay = db
    .prepare(
      `SELECT date(created_at) AS date, COUNT(*) AS invoices, SUM(subtotal) AS subtotal, SUM(discount) AS discount,
         SUM(total) AS revenue, SUM(cost_total) AS cost, SUM(total - cost_total) AS profit
       FROM invoices WHERE status = 'completed' AND date(created_at) BETWEEN @from AND @to
         AND (@branch IS NULL OR branch_id = @branch)
       GROUP BY date(created_at) ORDER BY date`
    )
    .all(p);
  const byProduct = db
    .prepare(
      `SELECT pr.id, pr.code, pr.name, pr.base_unit, br.name AS branch_name, SUM(ii.quantity * ii.factor) AS qty,
         SUM(ii.amount) AS revenue, SUM(ii.cost_amount) AS cost, SUM(ii.amount - ii.cost_amount) AS profit
       FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id JOIN products pr ON pr.id = ii.product_id
       LEFT JOIN branches br ON br.id = pr.branch_id
       WHERE i.status = 'completed' AND date(i.created_at) BETWEEN @from AND @to AND (@branch IS NULL OR i.branch_id = @branch)
       GROUP BY pr.id ORDER BY revenue DESC LIMIT 50`
    )
    .all(p);
  const byPayment = db
    .prepare(
      `SELECT payment_method, COUNT(*) AS invoices, SUM(total) AS revenue FROM invoices
       WHERE status = 'completed' AND date(created_at) BETWEEN @from AND @to AND (@branch IS NULL OR branch_id = @branch)
       GROUP BY payment_method`
    )
    .all(p);
  const byBranch = db
    .prepare(
      `SELECT br.id, br.name, COUNT(i.id) AS invoices, COALESCE(SUM(i.total), 0) AS revenue,
         COALESCE(SUM(i.cost_total), 0) AS cost, COALESCE(SUM(i.total - i.cost_total), 0) AS profit
       FROM branches br LEFT JOIN invoices i ON i.branch_id = br.id AND i.status = 'completed'
         AND date(i.created_at) BETWEEN @from AND @to
       WHERE (@branch IS NULL OR br.id = @branch) GROUP BY br.id ORDER BY br.id`
    )
    .all(p);
  res.json({ from, to, byDay, byProduct, byPayment, byBranch });
});

// Xóa hẳn phiếu nhập: chỉ phiếu ĐÃ HỦY (hàng đã được rút khỏi kho khi hủy)
api.delete('/purchases/:id', requireAdmin, (req, res) => {
  const p = getPurchase(Number(req.params.id));
  assertBranch(req, p.branch_id, 'Không tìm thấy phiếu nhập');
  if (p.status !== 'cancelled') throw new HttpError(400, 'Chỉ xóa được phiếu nhập đã hủy. Hãy hủy phiếu trước.');
  db.prepare('DELETE FROM purchases WHERE id = ?').run(p.id);
  res.json({ ok: true });
});

// ---------- Xóa toàn bộ dữ liệu kinh doanh (làm lại từ đầu) ----------
// Giữ lại: tài khoản, chi nhánh, cài đặt. Tự sao lưu trước khi xóa.
api.post('/reset-data', requireAdmin, async (req, res, next) => {
  try {
    if (String(req.body.confirm || '').trim().toUpperCase() !== 'XOA') throw new HttpError(400, 'Gõ đúng chữ XOA để xác nhận');
    const backup = await runBackup();
    db.transaction(() => {
      db.exec(`
        DELETE FROM invoice_item_batches; DELETE FROM invoice_items; DELETE FROM invoices;
        DELETE FROM purchase_items; DELETE FROM purchases; DELETE FROM batches;
        DELETE FROM product_units; DELETE FROM products; DELETE FROM categories;
        DELETE FROM customers; DELETE FROM suppliers;
      `);
    })();
    res.json({ ok: true, backup });
  } catch (e) {
    next(e);
  }
});
