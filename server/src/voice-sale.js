// Bán hàng bằng giọng nói (dành cho nhân viên thu ngân):
//   Nhân viên nói "2 hộp Paracetamol, 1 chai siro ho" → phần mềm tìm đúng hàng còn tồn kho và thêm vào giỏ.
//   CHỈ ĐỌC: không tạo hóa đơn, không đổi tồn kho – nhân viên vẫn kiểm tra giỏ hàng rồi bấm Thanh toán như thường.
//
// Cách phân tích (ưu tiên nhanh):
//   1. Phân tích nhanh ngay trên máy chủ (không gọi AI, ~vài ms): tách số lượng + đơn vị + tên hàng.
//      Nếu mọi mặt hàng đều khớp rõ ràng → trả kết quả luôn.
//   2. Nếu có mặt hàng chưa chắc chắn và đã cấu hình AI → nhờ AI tách lại (~1 giây).
//   3. AI lỗi / chưa cấu hình → dùng kết quả phân tích nhanh, mặt hàng chưa chắc sẽ hiện gợi ý cho nhân viên chọn.
import express from 'express';
import { AIError, aiPublicInfo, chatJson, transcribe } from './ai/index.js';
import { writeBranch } from './branch.js';
import { db, HttpError } from './db.js';
import { fold, loadCatalog, matchProduct, normalizeAiResult, resolveUnit } from './voice-intake.js';

// ---------- Phần riêng của MotoPOS ----------
const SALE_PROFILE = {
  business: 'cửa hàng phụ tùng xe máy',
  example: 'Cho 2 cái bugi NGK, 1 bộ má phanh trước Vision với công thay nhớt',
  phonetic: 'Tên/mã nước ngoài có thể bị phiên âm (VD "en gờ ca" = NGK, "vi sần" = Vision, "ét" = S). Phụ tùng thường kèm dòng xe (Vision, Wave Alpha...): giữ dòng xe trong tên.',
  /** Hàng bán được: còn tồn kho, hoặc là dịch vụ / tiền công (không cần tồn kho) */
  sellableIds(branchId) {
    return new Set(
      db
        .prepare(
          `SELECT p.id FROM products p JOIN batches b ON b.product_id = p.id
           WHERE p.branch_id = ? AND p.active = 1 GROUP BY p.id HAVING SUM(b.quantity) > 0
           UNION SELECT id FROM products WHERE branch_id = ? AND active = 1 AND is_service = 1`
        )
        .all(branchId, branchId)
        .map((r) => r.id)
    );
  },
};

export function loadSaleCatalog(branchId) {
  const ids = SALE_PROFILE.sellableIds(branchId);
  return loadCatalog(branchId, { withServices: true }).filter((p) => ids.has(p.id));
}

// ---------- Phân tích nhanh (không dùng AI) ----------
const COMMON_UNITS = ['hop', 'vi', 'vien', 'chai', 'lo', 'tuyp', 'goi', 'cai', 'chiec', 'bo', 'cap', 'doi', 'can', 'lit', 'hu', 'ong', 'tui', 'thung', 'cuon', 'mieng', 'soi', 'cay', 'binh', 'lan'];
// Từ đệm khi nói, coi như dấu ngắt giữa các mặt hàng
const FILLERS = new Set(['cho', 'toi', 'em', 'minh', 'lay', 'ban', 'mua', 'them', 'voi', 'va', 'roi', 'nua', 'nhe', 'oi', 'khach', 'muon', 'gom', 'anh']);
const DIGIT = { mot: 1, mots: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, lam: 5, sau: 6, bay: 7, tam: 8, chin: 9 };

/** Đọc số ở vị trí i (chữ số hoặc chữ: "hai", "mười hai", "hai mươi lăm") → { value, len } */
function readNumber(toks, i) {
  const t = toks[i]?.f;
  if (!t) return null;
  if (/^\d+([.,]\d+)?$/.test(t)) return { value: Number(t.replace(',', '.')), len: 1, digits: true };
  // Chữ: [x] mươi/mười [y] | x
  let j = i;
  let tens = 0;
  let unit = 0;
  if (DIGIT[toks[j]?.f] && toks[j + 1]?.f === 'muoi') {
    tens = DIGIT[toks[j].f];
    j += 2;
  } else if (toks[j]?.f === 'muoi') {
    tens = 1;
    j += 1;
  }
  if (tens) {
    if (DIGIT[toks[j]?.f]) unit = DIGIT[toks[j++].f];
    return { value: tens * 10 + unit, len: j - i };
  }
  if (DIGIT[t] && t !== 'mots') return { value: DIGIT[t], len: 1 };
  return null;
}

function tokenize(text) {
  const raw = String(text).replace(/[,;.!?\n]+/g, ' | ').split(/\s+/).filter(Boolean);
  const toks = [];
  for (const r of raw) {
    if (r === '|') toks.push({ brk: true });
    else {
      const f = fold(r);
      if (!f) continue;
      if (FILLERS.has(f)) toks.push({ brk: true });
      else toks.push({ r, f });
    }
  }
  return toks;
}

/** Tách "2 hộp Paracetamol 1 chai siro" → [{name, quantity, unit}] không cần AI */
export function quickParse(text, unitWords) {
  const units = new Set([...COMMON_UNITS, ...unitWords]);
  const toks = tokenize(text);
  // Chia đoạn theo dấu ngắt
  const segments = [[]];
  for (const t of toks) {
    if (t.brk) segments.push([]);
    else segments[segments.length - 1].push(t);
  }
  const items = [];
  for (const seg of segments) {
    if (!seg.length) continue;
    // Tìm các cụm "số lượng [đơn vị]"
    const marks = [];
    for (let i = 0; i < seg.length; ) {
      const n = readNumber(seg, i);
      if (n) {
        const next = seg[i + n.len];
        const two = next && seg[i + n.len + 1] ? `${next.f} ${seg[i + n.len + 1].f}` : null;
        const unitLen = two && units.has(two) ? 2 : next && units.has(next.f) ? 1 : 0;
        // Số chỉ là số lượng khi: có đơn vị theo sau, hoặc đứng đầu đoạn (VD "2 Panadol").
        // "Paracetamol 500" → 500 là một phần tên hàng.
        if (unitLen || (i === 0 && next && !readNumber(seg, i + n.len))) {
          marks.push({ at: i, end: i + n.len + unitLen, qty: n.value, unit: unitLen ? seg.slice(i + n.len, i + n.len + unitLen).map((t) => t.r).join(' ') : null });
          i += n.len + unitLen;
          continue;
        }
      }
      i++;
    }
    const words = (a, b) => seg.slice(a, b).map((t) => t.r).join(' ').trim();
    if (!marks.length) {
      items.push({ name: words(0, seg.length), quantity: null, unit: null });
      continue;
    }
    if (marks[0].at === 0) {
      // Số lượng đứng trước tên: "2 hộp Paracetamol 3 vỉ Berberin"
      marks.forEach((m, k) => items.push({ name: words(m.end, marks[k + 1]?.at ?? seg.length), quantity: m.qty, unit: m.unit }));
    } else {
      // Tên đứng trước số lượng: "Paracetamol 2 hộp Berberin 3 vỉ"
      let from = 0;
      for (const m of marks) {
        items.push({ name: words(from, m.at), quantity: m.qty, unit: m.unit });
        from = m.end;
      }
      if (from < seg.length) items.push({ name: words(from, seg.length), quantity: null, unit: null });
    }
  }
  return items.filter((it) => it.name);
}

// ---------- AI ----------
function buildSalePrompt(catalog) {
  const names = catalog.slice(0, 300).map((p) => p.name).join('; ');
  const units = [...new Set(catalog.flatMap((p) => p.units.map((u) => u.unit_name)))].slice(0, 40).join(', ');
  return `Bạn là trợ lý thu ngân ${SALE_PROFILE.business} tại Việt Nam.
Nhân viên đọc các mặt hàng khách mua (văn bản do máy nhận diện giọng nói, có thể sai chính tả, thường không có dấu câu).
Tách TẤT CẢ mặt hàng và trả về DUY NHẤT JSON:
{"items":[{"name": string – tên hàng; nếu rõ ràng là hàng trong DANH MỤC thì ghi ĐÚNG tên trong danh mục, không thì ghi như nghe được,
"sku": string|null – mã hàng/mã vạch nếu được đọc, "quantity": number – số lượng (không nói thì 1), "unit": string|null – đơn vị tính}]}
Quy tắc:
- TUYỆT ĐỐI không bịa tên hàng khác với điều nhân viên nói. ${SALE_PROFILE.phonetic} Không chắc thì giữ nguyên chữ nghe được.
- Bỏ qua lời nói không phải tên hàng ("cho em", "lấy thêm", "tính tiền"...). Giữ đúng thứ tự.
- Chỉ trả JSON.
Ví dụ: "${SALE_PROFILE.example}"
ĐƠN VỊ: ${units || '(chưa có)'}
DANH MỤC hàng đang còn bán: ${names || '(trống)'}`;
}

// ---------- Ghép kết quả ----------
/** Mọi từ nói ra đều có trong tên (hoặc hãng / dòng xe) của hàng: "bugi" ⊂ "Bugi CPR8EA-9" */
function coversAll(spoken, p) {
  const words = fold(spoken).split(' ').filter(Boolean);
  const toks = fold([p.name, p.brand, p.compatible_models].filter(Boolean).join(' ')).split(' ');
  const flat = toks.join('');
  return words.length > 0 && words.every((w) => toks.some((t) => t.startsWith(w))) || (words.length > 1 && flat.includes(words.join('')));
}

function toLines(items, catalog) {
  return items.slice(0, 30).map((it, i) => {
    const m = matchProduct({ name: it.name, sku: it.sku ?? it.name }, catalog);
    // Bán hàng hay nói tên ngắn: chỉ đúng MỘT hàng đang bán chứa đủ các từ đã nói → coi là khớp
    if (m.status !== 'matched') {
      const cover = catalog.filter((p) => coversAll(it.name, p));
      if (cover.length === 1 && fold(it.name).replace(/ /g, '').length >= 3) {
        m.status = 'matched';
        m.product = cover[0];
      }
    }
    const product = m.product;
    const unit = resolveUnit(it.unit, product);
    const warnings = [];
    if (product && it.unit && !unit) warnings.push(`Không có đơn vị "${it.unit}", đã dùng ${product.base_unit}`);
    return {
      key: `s${Date.now().toString(36)}${i}`,
      spoken: { name: it.name, quantity: it.quantity ?? null, unit: it.unit ?? null },
      status: m.status, // matched | suggest | new
      product_id: product?.id ?? null,
      unit_name: unit || product?.base_unit || null,
      quantity: it.quantity && it.quantity > 0 ? it.quantity : 1,
      suggestions: m.suggestions.map((s) => {
        const p = catalog.find((x) => x.id === s.id);
        return { id: p.id, code: p.code, name: p.name, base_unit: p.base_unit, score: s.score };
      }),
      warnings,
    };
  });
}

const sure = (lines) => lines.length > 0 && lines.every((l) => l.status === 'matched' && !l.warnings.length);

/** Văn bản → các dòng hàng để thêm vào giỏ (không ghi gì vào CSDL) */
export async function analyzeSale(text, branchId, { extract = chatJson, aiEnabled = aiPublicInfo().enabled, beforeAi } = {}) {
  const catalog = loadSaleCatalog(branchId);
  const unitWords = catalog.flatMap((p) => p.units.map((u) => fold(u.unit_name)));
  const quick = toLines(quickParse(text, unitWords), catalog);
  if (sure(quick) || !aiEnabled) return { transcript: text, source: 'quick', lines: quick };
  try {
    beforeAi?.();
    const json = await extract(buildSalePrompt(catalog), `Nhân viên nói:\n"""${text}"""`);
    const lines = toLines(normalizeAiResult(json).items, catalog);
    // AI không tách được gì thì giữ kết quả nhanh
    return lines.length ? { transcript: text, source: 'ai', lines } : { transcript: text, source: 'quick', lines: quick };
  } catch (e) {
    // Hết lượt / AI lỗi: vẫn bán được bằng kết quả phân tích nhanh
    return { transcript: text, source: 'quick', lines: quick, notice: `AI chưa dùng được (${e.message}) – đã dùng phân tích nhanh.` };
  }
}

// ---------- API (mọi nhân viên đã đăng nhập) ----------
export const voiceSaleRouter = express.Router();

const hits = new Map();
const LIMIT_PER_MIN = Number(process.env.AI_SALE_MAX_PER_MINUTE || 30);
function takeQuota(userId) {
  const now = Date.now();
  const list = (hits.get(userId) || []).filter((t) => now - t < 60000);
  if (list.length >= LIMIT_PER_MIN) throw new AIError(429, 'Bạn thao tác quá nhanh, vui lòng chờ một phút rồi thử lại');
  list.push(now);
  hits.set(userId, list);
}

voiceSaleRouter.get('/status', (req, res) => res.json({ ai: aiPublicInfo().enabled, example: SALE_PROFILE.example }));

voiceSaleRouter.post('/parse', async (req, res, next) => {
  try {
    const text = String(req.body.text || '').trim();
    if (!text) throw new HttpError(400, 'Chưa nghe được nội dung');
    if (text.length > 1500) throw new HttpError(400, 'Nội dung quá dài');
    const branchId = writeBranch(req, req.body.branch_id);
    res.json(await analyzeSale(text, branchId, { beforeAi: () => takeQuota(req.user.id) }));
  } catch (e) {
    next(e);
  }
});

// Trình duyệt không có nhận dạng giọng nói (VD Firefox) → ghi âm và nhờ AI nghe
voiceSaleRouter.post(
  '/transcribe',
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '5mb' }),
  async (req, res, next) => {
    try {
      if (!aiPublicInfo().enabled) throw new HttpError(400, 'Chưa cấu hình AI nhận dạng giọng nói');
      if (!Buffer.isBuffer(req.body) || req.body.length < 1000) throw new HttpError(400, 'Không nhận được dữ liệu ghi âm');
      const branchId = writeBranch(req, req.query.branch_id);
      takeQuota(req.user.id);
      const hint = loadSaleCatalog(branchId).slice(0, 60).map((p) => p.name).join(', ');
      res.json({ text: await transcribe(req.body, req.headers['content-type'], { language: 'vi', prompt: hint }) });
    } catch (e) {
      next(e);
    }
  }
);
