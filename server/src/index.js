import './config.js'; // phải đứng đầu: nạp config.env trước khi các module khác đọc biến môi trường
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { api } from './api.js';
import { authRouter, loadUser, requireAuth, usersRouter } from './auth.js';
import { backupRouter, BACKUP_DIR, scheduleBackups } from './backup.js';
import { branchesRouter } from './branch.js';
import { ROOT_DIR } from './config.js';
import { db, DB_FILE } from './db.js';
import { seedDemoData } from './seed.js';
import { voiceRouter } from './voice-intake.js';
import { voiceSaleRouter } from './voice-sale.js';

const PORT = Number(process.env.PORT || 4001);
const HOST = process.env.HOST || '';

// Dữ liệu mẫu: chỉ tạo khi SEED_DEMO=1 và CSDL đang trống
if (process.env.SEED_DEMO === '1' && db.prepare('SELECT COUNT(*) AS n FROM products').get().n === 0) {
  seedDemoData();
  console.log('Đã tạo dữ liệu mẫu.');
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(loadUser);

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/backups', backupRouter);
app.use('/api/branches', requireAuth, branchesRouter);
app.use('/api/voice-intake', requireAuth, voiceRouter); // nhập kho bằng giọng nói (AI)
app.use('/api/voice-sale', requireAuth, voiceSaleRouter); // bán hàng bằng giọng nói (mọi nhân viên)
app.use('/api', requireAuth, api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Không tìm thấy API' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.code?.startsWith?.('SQLITE_CONSTRAINT') ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 && !err.expose ? 'Lỗi máy chủ' : err.message });
});

// Bản build của giao diện (npm run build) được phục vụ cùng cổng
const clientDist = path.join(ROOT_DIR, 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// Mặc định chỉ nghe trên địa chỉ nội bộ của máy (cả IPv4 và IPv6, vì "localhost" có thể là ::1)
const hosts = HOST ? [HOST] : ['127.0.0.1', '::1'];
let listening = 0;
for (const host of hosts) {
  const server = http.createServer(app);
  server.on('error', (err) => {
    if (host === '::1' && hosts.length > 1 && err.code !== 'EADDRINUSE') return; // máy tắt IPv6
    console.error(`Không thể chạy ở ${host}:${PORT} – ${err.message}`);
    process.exit(1);
  });
  server.listen(PORT, host, () => {
    if (listening++ === 0) {
      console.log(`MotoPOS chạy tại http://localhost:${PORT}`);
      console.log(`Dữ liệu: ${DB_FILE}`);
      console.log(`Sao lưu: ${BACKUP_DIR}`);
    }
  });
}
scheduleBackups();
