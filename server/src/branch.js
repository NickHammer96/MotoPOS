import express from 'express';
import { requireAdmin } from './auth.js';
import { db, HttpError, nextCode } from './db.js';

/**
 * Phạm vi chi nhánh của một yêu cầu:
 * - Nhân viên: luôn là chi nhánh được gán (không đổi được).
 * - Chủ cửa hàng: chi nhánh đang chọn trên giao diện (header X-Branch-Id), hoặc null = tất cả chi nhánh.
 */
export function branchScope(req) {
  const u = req.user;
  if (!u) throw new HttpError(401, 'Vui lòng đăng nhập');
  if (u.role !== 'admin') {
    if (!u.branch_id) throw new HttpError(403, 'Tài khoản chưa được gán chi nhánh. Liên hệ chủ cửa hàng.');
    return u.branch_id;
  }
  const h = req.headers['x-branch-id'];
  if (!h || h === 'all') return null;
  const id = Number(h);
  return Number.isInteger(id) && db.prepare('SELECT 1 FROM branches WHERE id = ?').get(id) ? id : null;
}

/** Chi nhánh để ghi dữ liệu mới (bán hàng, nhập hàng, thêm hàng hóa) – bắt buộc phải là một chi nhánh cụ thể */
export function writeBranch(req, requested) {
  const scope = branchScope(req);
  if (scope) {
    if (requested && Number(requested) !== scope) throw new HttpError(403, 'Bạn không có quyền với chi nhánh này');
    return scope;
  }
  const id = Number(requested);
  if (id && db.prepare('SELECT 1 FROM branches WHERE id = ? AND active = 1').get(id)) return id;
  throw new HttpError(400, 'Vui lòng chọn một chi nhánh cụ thể (ô chọn chi nhánh trên thanh menu) trước khi thực hiện.');
}

/** Bảo đảm bản ghi thuộc phạm vi chi nhánh của người dùng (không thì coi như không tồn tại) */
export function assertBranch(req, branchId, notFound = 'Không tìm thấy dữ liệu') {
  const scope = branchScope(req);
  if (scope && scope !== branchId) throw new HttpError(404, notFound);
}

// ---------- /api/branches ----------
export const branchesRouter = express.Router();

branchesRouter.get('/', (req, res) => {
  if (req.user.role === 'admin') {
    return res.json(db.prepare('SELECT * FROM branches ORDER BY active DESC, id').all());
  }
  res.json(db.prepare('SELECT * FROM branches WHERE id = ?').all(req.user.branch_id));
});

function branchFields(b) {
  const name = String(b.name || '').trim();
  if (!name) throw new HttpError(400, 'Vui lòng nhập tên chi nhánh');
  return { name, address: b.address || null, phone: b.phone || null };
}

branchesRouter.post('/', requireAdmin, (req, res) => {
  const f = branchFields(req.body);
  const code = String(req.body.code || '').trim() || nextCode('branches', 'CN', 2);
  if (db.prepare('SELECT 1 FROM branches WHERE code = ?').get(code)) throw new HttpError(400, `Mã chi nhánh ${code} đã tồn tại`);
  const r = db.prepare('INSERT INTO branches (code, name, address, phone) VALUES (?, ?, ?, ?)').run(code, f.name, f.address, f.phone);
  res.json(db.prepare('SELECT * FROM branches WHERE id = ?').get(r.lastInsertRowid));
});

branchesRouter.put('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM branches WHERE id = ?').get(id)) throw new HttpError(404, 'Không tìm thấy chi nhánh');
  const f = branchFields(req.body);
  const active = req.body.active === undefined ? 1 : req.body.active ? 1 : 0;
  if (!active && db.prepare('SELECT COUNT(*) AS n FROM branches WHERE active = 1 AND id != ?').get(id).n === 0) {
    throw new HttpError(400, 'Phải còn ít nhất một chi nhánh đang hoạt động');
  }
  db.prepare('UPDATE branches SET name = ?, address = ?, phone = ?, active = ? WHERE id = ?').run(f.name, f.address, f.phone, active, id);
  res.json(db.prepare('SELECT * FROM branches WHERE id = ?').get(id));
});
