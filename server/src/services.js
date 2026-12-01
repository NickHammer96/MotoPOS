import { db, HttpError, nextCode, nowLocal } from './db.js';

function getUnitFactor(product, unitName) {
  if (!unitName || unitName === product.base_unit) return 1;
  const u = db
    .prepare('SELECT factor FROM product_units WHERE product_id = ? AND unit_name = ?')
    .get(product.id, unitName);
  if (!u) throw new HttpError(400, `Đơn vị "${unitName}" không hợp lệ cho ${product.name}`);
  return u.factor;
}

function num(v, field) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new HttpError(400, `Giá trị không hợp lệ: ${field}`);
  return n;
}

/**
 * Tạo hóa đơn bán hàng. Phụ tùng xuất kho nhập trước xuất trước (theo từng đợt nhập);
 * dịch vụ (tiền công) không trừ kho.
 */
export const createInvoice = db.transaction((input) => {
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length === 0) throw new HttpError(400, 'Hóa đơn chưa có hàng hóa');

  const branchId = Number(input.branch_id);
  if (!branchId) throw new HttpError(400, 'Chưa chọn chi nhánh bán hàng');
  const createdAt = input.created_at || nowLocal();
  const saleDate = createdAt.slice(0, 10);
  const code = nextCode('invoices', 'HD');

  const customerId = input.customer_id || null;
  if (customerId && !db.prepare('SELECT 1 FROM customers WHERE id = ?').get(customerId)) {
    throw new HttpError(400, 'Khách hàng không tồn tại');
  }

  const inv = db
    .prepare(
      `INSERT INTO invoices (code, customer_id, subtotal, discount, total, paid, payment_method, note, created_at, user_id, branch_id)
       VALUES (?, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?)`
    )
    .run(code, customerId, input.payment_method || 'cash', input.note || null, createdAt, input.user_id || null, branchId);
  const invoiceId = inv.lastInsertRowid;

  const insItem = db.prepare(
    `INSERT INTO invoice_items (invoice_id, product_id, unit_name, factor, quantity, unit_price, amount, cost_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insAlloc = db.prepare(
    'INSERT INTO invoice_item_batches (invoice_item_id, batch_id, quantity) VALUES (?, ?, ?)'
  );
  const decBatch = db.prepare('UPDATE batches SET quantity = quantity - ? WHERE id = ?');
  const findBatches = db.prepare(
    `SELECT * FROM batches
     WHERE product_id = ? AND quantity > 0 AND (expiry_date IS NULL OR expiry_date >= ?)
     ORDER BY id`
  );

  let subtotal = 0;
  let costTotal = 0;

  for (const it of items) {
    const product = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1 AND branch_id = ?').get(it.product_id, branchId);
    if (!product) throw new HttpError(400, 'Hàng hóa không tồn tại ở chi nhánh này');
    const quantity = num(it.quantity, 'số lượng');
    if (quantity <= 0) throw new HttpError(400, `Số lượng của ${product.name} phải lớn hơn 0`);
    const factor = getUnitFactor(product, it.unit_name);
    const need = Math.round(quantity * factor);
    const unitPrice = num(it.unit_price, 'đơn giá');
    const amount = Math.round(unitPrice * quantity);

    let remaining = need;
    let cost = 0;
    const allocations = [];
    if (product.is_service) {
      // Dịch vụ: không trừ kho, giá vốn = giá vốn khai báo (VD: chi phí thợ)
      cost = product.cost_price * need;
      remaining = 0;
    }
    for (const b of product.is_service ? [] : findBatches.all(product.id, saleDate)) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, b.quantity);
      allocations.push({ batch_id: b.id, quantity: take });
      cost += take * b.cost_price;
      remaining -= take;
    }
    if (remaining > 0) {
      throw new HttpError(400, `Không đủ tồn kho cho "${product.name}"`);
    }

    const item = insItem.run(
      invoiceId, product.id, it.unit_name || product.base_unit, factor,
      quantity, unitPrice, amount, Math.round(cost)
    );
    for (const a of allocations) {
      insAlloc.run(item.lastInsertRowid, a.batch_id, a.quantity);
      decBatch.run(a.quantity, a.batch_id);
    }
    subtotal += amount;
    costTotal += cost;
  }

  const discount = Math.min(num(input.discount || 0, 'giảm giá'), subtotal);
  const total = subtotal - discount;
  const paid = input.paid == null ? total : num(input.paid, 'khách trả');

  db.prepare(
    'UPDATE invoices SET subtotal = ?, discount = ?, total = ?, paid = ?, cost_total = ? WHERE id = ?'
  ).run(subtotal, discount, total, paid, Math.round(costTotal), invoiceId);

  if (customerId) {
    db.prepare('UPDATE customers SET total_spent = total_spent + ? WHERE id = ?').run(total, customerId);
  }
  return getInvoice(invoiceId);
});

export const cancelInvoice = db.transaction((id) => {
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw new HttpError(404, 'Không tìm thấy hóa đơn');
  if (inv.status === 'cancelled') throw new HttpError(400, 'Hóa đơn đã bị hủy');

  const allocs = db
    .prepare(
      `SELECT a.batch_id, a.quantity FROM invoice_item_batches a
       JOIN invoice_items i ON i.id = a.invoice_item_id WHERE i.invoice_id = ?`
    )
    .all(id);
  const incBatch = db.prepare('UPDATE batches SET quantity = quantity + ? WHERE id = ?');
  for (const a of allocs) incBatch.run(a.quantity, a.batch_id);

  db.prepare("UPDATE invoices SET status = 'cancelled' WHERE id = ?").run(id);
  if (inv.customer_id) {
    db.prepare('UPDATE customers SET total_spent = total_spent - ? WHERE id = ?').run(inv.total, inv.customer_id);
  }
  return getInvoice(id);
});

export function getInvoice(id) {
  const inv = db
    .prepare(
      `SELECT i.*, c.name AS customer_name, c.phone AS customer_phone, u.full_name AS seller_name,
         br.name AS branch_name, br.address AS branch_address, br.phone AS branch_phone
       FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
       LEFT JOIN users u ON u.id = i.user_id LEFT JOIN branches br ON br.id = i.branch_id WHERE i.id = ?`
    )
    .get(id);
  if (!inv) throw new HttpError(404, 'Không tìm thấy hóa đơn');
  inv.items = db
    .prepare(
      `SELECT ii.*, p.code AS product_code, p.name AS product_name
       FROM invoice_items ii JOIN products p ON p.id = ii.product_id WHERE ii.invoice_id = ?`
    )
    .all(id);
  const allocStmt = db.prepare(
    `SELECT a.quantity, b.lot_no, b.expiry_date FROM invoice_item_batches a
     JOIN batches b ON b.id = a.batch_id WHERE a.invoice_item_id = ?`
  );
  for (const it of inv.items) it.batches = allocStmt.all(it.id);
  return inv;
}

/** Ghi các dòng hàng của phiếu nhập: mỗi dòng sinh một đợt tồn kho mới. Trả về tổng tiền. */
function addPurchaseItems(purchaseId, branchId, items, receivedAt) {
  const purchaseCode = db.prepare('SELECT code FROM purchases WHERE id = ?').get(purchaseId).code;
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Phiếu nhập chưa có hàng hóa');
  const insBatch = db.prepare(
    `INSERT INTO batches (product_id, lot_no, expiry_date, quantity, cost_price, purchase_id, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const insItem = db.prepare(
    `INSERT INTO purchase_items (purchase_id, product_id, batch_id, lot_no, expiry_date, unit_name, factor, quantity, unit_cost, amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  let total = 0;
  for (const it of items) {
    const product = db.prepare('SELECT * FROM products WHERE id = ? AND branch_id = ?').get(it.product_id, branchId);
    if (!product) throw new HttpError(400, 'Hàng hóa không tồn tại ở chi nhánh này');
    if (product.is_service) throw new HttpError(400, `"${product.name}" là dịch vụ, không cần nhập kho`);
    // Phụ tùng không có số lô: dùng mã phiếu nhập để biết hàng thuộc đợt nhập nào
    const lot = String(it.lot_no || '').trim() || purchaseCode;
    const quantity = num(it.quantity, 'số lượng');
    if (quantity <= 0) throw new HttpError(400, `Số lượng của ${product.name} phải lớn hơn 0`);
    const factor = getUnitFactor(product, it.unit_name);
    const unitCost = num(it.unit_cost, 'giá nhập');
    const amount = Math.round(unitCost * quantity);
    const baseQty = Math.round(quantity * factor);
    const baseCost = unitCost / factor;

    const b = insBatch.run(product.id, lot, it.expiry_date || null, baseQty, baseCost, purchaseId, receivedAt);
    insItem.run(purchaseId, product.id, b.lastInsertRowid, lot, it.expiry_date || null,
      it.unit_name || product.base_unit, factor, quantity, unitCost, amount);
    db.prepare('UPDATE products SET cost_price = ? WHERE id = ?').run(baseCost, product.id);
    total += amount;
  }
  return total;
}

/** Tạo phiếu nhập hàng */
export const createPurchase = db.transaction((input) => {
  const branchId = Number(input.branch_id);
  if (!branchId) throw new HttpError(400, 'Chưa chọn chi nhánh nhập hàng');
  const createdAt = input.created_at || nowLocal();
  const code = nextCode('purchases', 'PN');
  const res = db
    .prepare('INSERT INTO purchases (code, supplier_id, note, created_at, user_id, branch_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(code, input.supplier_id || null, input.note || null, createdAt, input.user_id || null, branchId);
  const purchaseId = res.lastInsertRowid;

  const total = addPurchaseItems(purchaseId, branchId, input.items, createdAt);
  const paid = input.paid == null ? total : num(input.paid, 'đã trả');
  db.prepare('UPDATE purchases SET total = ?, paid = ? WHERE id = ?').run(total, paid, purchaseId);
  return getPurchase(purchaseId);
});

/**
 * Danh sách hàng của phiếu nhập chỉ sửa được khi hàng của phiếu CHƯA từng được bán
 * (lô chưa bị xuất kho cho hóa đơn nào, kể cả hóa đơn đã hủy) – để không làm sai tồn kho và giá vốn.
 */
function purchaseItemsEditable(purchaseId) {
  const row = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM invoice_item_batches a JOIN purchase_items pi ON pi.batch_id = a.batch_id
            WHERE pi.purchase_id = @id) AS used,
         (SELECT COUNT(*) FROM purchase_items pi JOIN batches b ON b.id = pi.batch_id
            WHERE pi.purchase_id = @id AND b.quantity <> CAST(ROUND(pi.quantity * pi.factor) AS INTEGER)) AS changed`
    )
    .get({ id: purchaseId });
  return row.used === 0 && row.changed === 0;
}

/**
 * Sửa phiếu nhập: nhà cung cấp, số tiền đã trả, ghi chú luôn sửa được;
 * danh sách hàng (số lượng, giá nhập...) sửa được khi hàng của phiếu chưa bán.
 */
export const updatePurchase = db.transaction((id, input, userId) => {
  const p = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
  if (!p) throw new HttpError(404, 'Không tìm thấy phiếu nhập');
  if (p.status === 'cancelled') throw new HttpError(400, 'Phiếu nhập đã bị hủy, không sửa được');

  const supplierId = input.supplier_id ? Number(input.supplier_id) : null;
  if (supplierId && !db.prepare('SELECT 1 FROM suppliers WHERE id = ?').get(supplierId)) {
    throw new HttpError(400, 'Nhà cung cấp không tồn tại');
  }

  let total = p.total;
  if (Array.isArray(input.items)) {
    if (!purchaseItemsEditable(id)) {
      throw new HttpError(
        400,
        'Hàng của phiếu nhập này đã được bán nên không sửa được danh sách hàng. Bạn vẫn sửa được nhà cung cấp, số tiền đã trả và ghi chú.'
      );
    }
    const batchIds = db.prepare('SELECT batch_id FROM purchase_items WHERE purchase_id = ?').all(id).map((r) => r.batch_id);
    db.prepare('DELETE FROM purchase_items WHERE purchase_id = ?').run(id);
    const delBatch = db.prepare('DELETE FROM batches WHERE id = ?');
    for (const b of batchIds) if (b) delBatch.run(b);
    total = addPurchaseItems(id, p.branch_id, input.items, p.created_at);
  }

  const paid = input.paid == null || input.paid === '' ? Math.min(p.paid, total) : num(input.paid, 'đã trả');
  db.prepare(
    `UPDATE purchases SET supplier_id = ?, note = ?, paid = ?, total = ?,
       updated_at = datetime('now','localtime'), updated_by = ? WHERE id = ?`
  ).run(supplierId, input.note || null, paid, total, userId || null, id);
  return getPurchase(id);
});

export function getPurchase(id) {
  const p = db
    .prepare(
      `SELECT p.*, s.name AS supplier_name, u.full_name AS user_name, br.name AS branch_name,
         uu.full_name AS updated_by_name, cu.full_name AS cancelled_by_name
       FROM purchases p
       LEFT JOIN users cu ON cu.id = p.cancelled_by
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN users u ON u.id = p.user_id LEFT JOIN users uu ON uu.id = p.updated_by
       LEFT JOIN branches br ON br.id = p.branch_id WHERE p.id = ?`
    )
    .get(id);
  if (!p) throw new HttpError(404, 'Không tìm thấy phiếu nhập');
  p.items = db
    .prepare(
      `SELECT pi.*, pr.code AS product_code, pr.name AS product_name
       FROM purchase_items pi JOIN products pr ON pr.id = pi.product_id WHERE pi.purchase_id = ?`
    )
    .all(id);
  p.items_editable = p.status !== 'cancelled' && purchaseItemsEditable(id);
  return p;
}

/**
 * Hủy phiếu nhập: rút toàn bộ hàng của phiếu khỏi kho (xóa các đợt tồn kho của phiếu) và giữ lại phiếu với trạng thái "Đã hủy".
 * Chỉ hủy được khi hàng của phiếu chưa bán – nếu đã bán, hủy sẽ làm sai tồn kho và giá vốn của hóa đơn.
 */
export const cancelPurchase = db.transaction((id, userId, reason) => {
  const p = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
  if (!p) throw new HttpError(404, 'Không tìm thấy phiếu nhập');
  if (p.status === 'cancelled') throw new HttpError(400, 'Phiếu nhập đã được hủy trước đó');
  if (!purchaseItemsEditable(id)) {
    throw new HttpError(400, 'Hàng của phiếu nhập này đã được bán nên không hủy được (để giữ đúng tồn kho và giá vốn).');
  }
  const batchIds = db.prepare('SELECT batch_id FROM purchase_items WHERE purchase_id = ?').all(id).map((r) => r.batch_id);
  db.prepare('UPDATE purchase_items SET batch_id = NULL WHERE purchase_id = ?').run(id);
  const delBatch = db.prepare('DELETE FROM batches WHERE id = ?');
  for (const b of batchIds) if (b) delBatch.run(b);
  db.prepare(
    `UPDATE purchases SET status = 'cancelled', cancelled_at = datetime('now','localtime'), cancelled_by = ?, cancel_reason = ?
     WHERE id = ?`
  ).run(userId || null, String(reason || '').trim() || null, id);
  return getPurchase(id);
});
