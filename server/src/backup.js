import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { requireAdmin } from './auth.js';
import { DATA_DIR, db } from './db.js';

/**
 * Sao lưu CSDL tự động.
 * - BACKUP_DIR: thư mục lưu bản sao (có thể là thư mục Google Drive trên máy, VD: G:\My Drive\MotoPOS-SaoLuu)
 * - BACKUP_KEEP: số bản giữ lại (mặc định 30)
 * - BACKUP_INTERVAL_HOURS: khoảng cách giữa 2 lần sao lưu tự động (mặc định 24)
 */
export const BACKUP_DIR = process.env.BACKUP_DIR || path.join(DATA_DIR, 'backups');
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP || 30));
const INTERVAL_HOURS = Math.max(1, Number(process.env.BACKUP_INTERVAL_HOURS || 24));
const PATTERN = /^motopos-\d{8}-\d{6}\.db$/;

let lastError = null;
let running = null;

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => PATTERN.test(f))
    .map((f) => {
      const st = fs.statSync(path.join(BACKUP_DIR, f));
      return { file: f, size: st.size, created_at: st.mtime.toISOString() };
    })
    .sort((a, b) => b.file.localeCompare(a.file));
}

async function doBackup() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const name = `motopos-${stamp()}.db`;
  // Sao lưu ra file tạm trên ổ máy trước, rồi mới chép sang thư mục đích.
  // Tránh việc Google Drive đồng bộ một file đang ghi dở.
  const localTmp = path.join(DATA_DIR, `.backup-${process.pid}.tmp`);
  await db.backup(localTmp);
  const targetTmp = path.join(BACKUP_DIR, `${name}.tmp`);
  fs.copyFileSync(localTmp, targetTmp);
  fs.renameSync(targetTmp, path.join(BACKUP_DIR, name));
  fs.rmSync(localTmp, { force: true });

  for (const old of listBackups().slice(KEEP)) {
    fs.rmSync(path.join(BACKUP_DIR, old.file), { force: true });
  }
  return name;
}

export async function runBackup() {
  if (running) return running;
  running = doBackup()
    .then((name) => {
      lastError = null;
      console.log(`[Sao lưu] Đã tạo ${name} tại ${BACKUP_DIR}`);
      return name;
    })
    .catch((e) => {
      lastError = `${new Date().toLocaleString('vi-VN')}: ${e.message}`;
      console.error('[Sao lưu] Lỗi:', e.message);
      throw e;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** Kiểm tra mỗi 30 phút: nếu bản mới nhất cũ hơn INTERVAL_HOURS thì sao lưu */
export function scheduleBackups() {
  const check = () => {
    const latest = listBackups()[0];
    const age = latest ? Date.now() - new Date(latest.created_at).getTime() : Infinity;
    if (age >= INTERVAL_HOURS * 3600 * 1000) runBackup().catch(() => {});
  };
  setTimeout(check, 10_000);
  setInterval(check, 30 * 60 * 1000).unref();
}

export const backupRouter = express.Router();
backupRouter.use(requireAdmin);

backupRouter.get('/', (req, res) => {
  res.json({ dir: BACKUP_DIR, keep: KEEP, intervalHours: INTERVAL_HOURS, lastError, backups: listBackups() });
});

backupRouter.post('/', async (req, res, next) => {
  try {
    res.json({ file: await runBackup() });
  } catch (e) {
    next(Object.assign(new Error(`Sao lưu thất bại: ${e.message}`), { status: 500, expose: true }));
  }
});
