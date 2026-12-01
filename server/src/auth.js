import crypto from 'node:crypto';
import express from 'express';
import { db, HttpError } from './db.js';
import { passwordProblems } from './password-policy.js';

const COOKIE = 'motopos_sid';
const SESSION_DAYS = 30;

// ---------- Mật khẩu ----------
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [algo, saltHex, hashHex] = String(stored).split('$');
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

/** Kiểm tra mật khẩu mạnh; báo lỗi liệt kê các điều kiện chưa đạt */
export function checkPassword(password, username) {
  if (typeof password !== 'string') throw new HttpError(400, 'Vui lòng nhập mật khẩu');
  if (password.length > 128) throw new HttpError(400, 'Mật khẩu tối đa 128 ký tự');
  const problems = passwordProblems(password, username);
  if (problems.length) throw new HttpError(400, `Mật khẩu chưa đủ mạnh. Mật khẩu cần: ${problems.join('; ')}.`);
  return password;
}

// ---------- Phiên đăng nhập ----------
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isHttps(req) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setSessionCookie(req, res, token, maxAgeSec) {
  const parts = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (isHttps(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function startSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = Date.now() + SESSION_DAYS * 86400000;
  db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), userId, expires);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  setSessionCookie(req, res, token, SESSION_DAYS * 86400);
}

const publicUser = (u) =>
  u && {
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    role: u.role,
    branch_id: u.role === 'admin' ? null : u.branch_id,
    branch_name: u.role === 'admin' || !u.branch_id ? null : db.prepare('SELECT name FROM branches WHERE id = ?').get(u.branch_id)?.name ?? null,
  };

/** Gắn req.user nếu cookie phiên hợp lệ */
export function loadUser(req, res, next) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) {
    const u = db
      .prepare(
        `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.id = ? AND s.expires_at > ? AND u.active = 1`
      )
      .get(sha256(token), Date.now());
    if (u) req.user = u;
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Vui lòng đăng nhập' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Vui lòng đăng nhập' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Bạn không có quyền thực hiện thao tác này' });
  next();
}

/**
 * Yêu cầu đến trực tiếp từ chính máy chủ (không qua Cloudflare Tunnel hay proxy).
 * cloudflared luôn gắn header cf-connecting-ip, nên truy cập từ Internet không lọt qua được.
 */
function isLocalRequest(req) {
  const ip = req.socket.remoteAddress || '';
  const loopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
  return loopback && !req.headers['cf-connecting-ip'] && !req.headers['x-forwarded-for'];
}

function clientIp(req) {
  return req.headers['cf-connecting-ip'] || req.socket.remoteAddress || 'unknown';
}

// Chống dò mật khẩu: tối đa 10 lần sai / 15 phút cho mỗi IP
const failures = new Map();
const WINDOW_MS = 15 * 60 * 1000;
function tooManyFailures(ip) {
  const f = failures.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW_MS) {
    failures.delete(ip);
    return false;
  }
  return f.count >= 10;
}
function recordFailure(ip) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.first > WINDOW_MS) failures.set(ip, { count: 1, first: Date.now() });
  else f.count++;
}

const countUsers = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

// ---------- /api/auth ----------
export const authRouter = express.Router();

authRouter.get('/status', (req, res) => {
  const needsSetup = countUsers() === 0;
  res.json({ needsSetup, setupAllowed: needsSetup && isLocalRequest(req), user: publicUser(req.user) });
});

// Tạo tài khoản chủ cửa hàng lần đầu – chỉ cho phép trên chính máy chủ
authRouter.post('/setup', (req, res) => {
  if (countUsers() > 0) throw new HttpError(400, 'Hệ thống đã được thiết lập');
  if (!isLocalRequest(req)) {
    throw new HttpError(403, 'Chỉ có thể tạo tài khoản đầu tiên trên chính máy chạy MotoPOS (http://localhost)');
  }
  const { username, full_name, password } = req.body;
  const user = createUser({ username, full_name, password, role: 'admin' });
  startSession(req, res, user.id);
  res.json({ user: publicUser(user) });
});

// Khóa tạm từng tài khoản: sai LOGIN_MAX_FAILS lần liên tiếp → khóa LOGIN_LOCK_MINUTES phút.
// Chặn dò mật khẩu từ nhiều IP khác nhau (giới hạn theo IP ở trên không chặn được trường hợp này).
// Đăng nhập trên chính máy quầy (localhost) không bị khóa, để kẻ xấu không thể khóa chủ cửa hàng ra ngoài.
const MAX_FAILS = Math.max(3, Number(process.env.LOGIN_MAX_FAILS || 5));
const LOCK_MINUTES = Math.max(1, Number(process.env.LOGIN_LOCK_MINUTES || 15));

function lockMessage(lockedUntil) {
  const t = new Date(lockedUntil);
  const hhmm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  return `Tài khoản đang tạm khóa do nhập sai mật khẩu ${MAX_FAILS} lần. Vui lòng thử lại sau ${hhmm}, hoặc nhờ chủ cửa hàng mở khóa.`;
}

authRouter.post('/login', (req, res) => {
  const ip = clientIp(req);
  const local = isLocalRequest(req);
  if (!local && tooManyFailures(ip)) {
    throw new HttpError(429, 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');
  }
  const { username, password } = req.body;
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username || '').trim());

  if (u && !local && u.locked_until && u.locked_until > Date.now()) {
    recordFailure(ip);
    throw new HttpError(423, lockMessage(u.locked_until));
  }

  if (!u || !u.active || !verifyPassword(String(password || ''), u.password_hash)) {
    if (!local) recordFailure(ip);
    if (u && u.active && !local) {
      const fails = (u.locked_until && u.locked_until <= Date.now() ? 0 : u.failed_attempts) + 1;
      if (fails >= MAX_FAILS) {
        const until = Date.now() + LOCK_MINUTES * 60 * 1000;
        db.prepare('UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ?').run(until, u.id);
        console.warn(`[Bảo mật] Tạm khóa tài khoản "${u.username}" ${LOCK_MINUTES} phút (IP gần nhất: ${ip})`);
        throw new HttpError(423, lockMessage(until));
      }
      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = NULL WHERE id = ?').run(fails, u.id);
    }
    // Cùng một thông báo cho mọi trường hợp, để không lộ tên đăng nhập nào có thật
    throw new HttpError(401, `Sai tên đăng nhập hoặc mật khẩu. Lưu ý: nhập sai ${MAX_FAILS} lần liên tiếp, tài khoản sẽ bị tạm khóa ${LOCK_MINUTES} phút.`);
  }
  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(u.id);
  failures.delete(ip);
  startSession(req, res, u.id);
  res.json({ user: publicUser(u) });
});

authRouter.post('/logout', (req, res) => {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE id = ?').run(sha256(token));
  setSessionCookie(req, res, '', 0);
  res.json({ ok: true });
});

authRouter.post('/change-password', requireAuth, (req, res) => {
  const { current_password, new_password } = req.body;
  if (!verifyPassword(String(current_password || ''), req.user.password_hash)) {
    throw new HttpError(400, 'Mật khẩu hiện tại không đúng');
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(checkPassword(new_password, req.user.username)), req.user.id);
  // Đăng xuất mọi thiết bị khác
  const token = parseCookies(req.headers.cookie)[COOKIE];
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(req.user.id, sha256(token || ''));
  res.json({ ok: true });
});

// ---------- /api/users (chỉ chủ cửa hàng) ----------
/** Nhân viên bắt buộc gắn với 1 chi nhánh đang hoạt động; chủ cửa hàng không gắn (xem được mọi chi nhánh) */
function resolveUserBranch(role, branchId) {
  if (role === 'admin') return null;
  const id = Number(branchId);
  if (!id || !db.prepare('SELECT 1 FROM branches WHERE id = ? AND active = 1').get(id)) {
    throw new HttpError(400, 'Vui lòng chọn chi nhánh làm việc cho nhân viên');
  }
  return id;
}

function createUser({ username, full_name, password, role, branch_id }) {
  const name = String(username || '').trim();
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(name)) {
    throw new HttpError(400, 'Tên đăng nhập gồm 3–32 ký tự: chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang');
  }
  if (!String(full_name || '').trim()) throw new HttpError(400, 'Vui lòng nhập họ tên');
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(name)) throw new HttpError(400, 'Tên đăng nhập đã tồn tại');
  const r2 = role === 'admin' ? 'admin' : 'staff';
  const branchId = resolveUserBranch(r2, branch_id);
  const r = db
    .prepare('INSERT INTO users (username, full_name, password_hash, role, branch_id) VALUES (?, ?, ?, ?, ?)')
    .run(name, String(full_name).trim(), hashPassword(checkPassword(password, name)), r2, branchId);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
}

const activeAdmins = (exceptId) =>
  db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id != ?").get(exceptId).n;

export const usersRouter = express.Router();
usersRouter.use(requireAdmin);

usersRouter.get('/', (req, res) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.username, u.full_name, u.role, u.active, u.created_at, u.failed_attempts, u.locked_until,
         u.branch_id, b.name AS branch_name
       FROM users u LEFT JOIN branches b ON b.id = u.branch_id ORDER BY u.id`
    )
    .all();
  const now = Date.now();
  for (const r of rows) if (r.locked_until && r.locked_until <= now) r.locked_until = null;
  res.json(rows);
});

usersRouter.post('/', (req, res) => res.json(publicUser(createUser(req.body))));

// Mở khóa tài khoản bị tạm khóa do nhập sai mật khẩu
usersRouter.post('/:id/unlock', (req, res) => {
  const r = db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(Number(req.params.id));
  if (!r.changes) throw new HttpError(404, 'Không tìm thấy tài khoản');
  res.json({ ok: true });
});

usersRouter.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) throw new HttpError(404, 'Không tìm thấy tài khoản');
  const role = req.body.role === 'admin' ? 'admin' : 'staff';
  const active = req.body.active ? 1 : 0;
  const fullName = String(req.body.full_name || u.full_name).trim();
  if ((role !== 'admin' || !active) && u.role === 'admin' && activeAdmins(id) === 0) {
    throw new HttpError(400, 'Phải còn ít nhất một tài khoản chủ cửa hàng đang hoạt động');
  }
  const branchId = resolveUserBranch(role, req.body.branch_id);
  db.prepare('UPDATE users SET full_name = ?, role = ?, active = ?, branch_id = ? WHERE id = ?').run(fullName, role, active, branchId, id);
  // Đổi chi nhánh hoặc vai trò → đăng xuất để áp dụng quyền mới
  if (u.branch_id !== branchId || u.role !== role) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  if (req.body.password) {
    db.prepare('UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?')
      .run(hashPassword(checkPassword(req.body.password, u.username)), id);
  }
  if (!active || req.body.password) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  res.json({ ok: true });
});

// Xóa tài khoản: chỉ khi chưa từng bán / nhập hàng (để hóa đơn cũ vẫn biết ai bán). Đã có thì cho "Ngừng hoạt động".
usersRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) throw new HttpError(404, 'Không tìm thấy tài khoản');
  if (id === req.user.id) throw new HttpError(400, 'Không thể tự xóa tài khoản đang đăng nhập');
  if (u.role === 'admin' && db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id != ?").get(id).n === 0) {
    throw new HttpError(400, 'Phải còn ít nhất một tài khoản chủ cửa hàng đang hoạt động');
  }
  const used = db.prepare('SELECT (SELECT COUNT(*) FROM invoices WHERE user_id = ?) + (SELECT COUNT(*) FROM purchases WHERE user_id = ?) AS n').get(id, id).n;
  if (used > 0) throw new HttpError(400, 'Tài khoản này đã có hóa đơn / phiếu nhập nên không xóa được. Hãy bấm Sửa → bỏ chọn "Cho phép đăng nhập" để khóa tài khoản.');
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});
