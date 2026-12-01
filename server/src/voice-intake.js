// Nhập kho bằng giọng nói:
//   1. /transcribe : ghi âm → văn bản (AI Speech-to-Text)
//   2. /parse      : văn bản → danh sách hàng (AI → JSON) + đối chiếu với hàng hóa trong CSDL.
//                    CHỈ ĐỌC, không thay đổi dữ liệu.
//   3. /commit     : người dùng đã kiểm tra, sửa và bấm xác nhận → tạo hàng mới (nếu có) + phiếu nhập.
//                    Đây là bước DUY NHẤT làm thay đổi tồn kho.
import express from 'express';
import { AIError, aiPublicInfo, chatJson, transcribe } from './ai/index.js';
import { requireAdmin } from './auth.js';
import { writeBranch } from './branch.js';
import { db, HttpError, nextCode } from './db.js';
import { createPurchase } from './services.js';

// ---------- Phần riêng của MotoPOS (phụ tùng xe máy) ----------
const PROFILE = {
  business: 'cửa hàng phụ tùng xe máy (phụ tùng, dầu nhớt, lốp, ắc quy, phụ kiện)',
  defaultUnit: 'Cái',
  // Phụ tùng không có số lô / hạn dùng
  extraFields: {},
  exampleSpeech:
    'Nhập 10 bộ má phanh trước Vision giá 62 nghìn, 2 thùng nhớt Honda 0.8 lít giá 1 triệu 7 một thùng, mã 06455-KVB-951 thêm 5 bộ',
  // Các cột so khớp mã (SKU): mã hàng, mã vạch, mã phụ tùng / OEM
  skuColumns: ['code', 'barcode', 'part_no'],
};

// ---------- Tiện ích chuỗi / số ----------
export function fold(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
const compact = (s) => fold(s).replace(/ /g, '');

/** "50 nghìn", "50k", "1tr2", "1,5 triệu", "90.000đ" → số */
export function parseMoney(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const s = fold(v).replace(/\s+/g, ' ');
  let m = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|m)\s*(\d{1,3})?$/);
  if (m) {
    const base = Number(m[1].replace(',', '.')) * 1e6;
    const tail = m[2] ? Number(m[2]) * 10 ** (6 - m[2].length) : 0; // "1tr2" = 1.200.000
    return Math.round(base + tail);
  }
  m = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:k|nghin|ngan|ng)\s*(\d{1,3})?$/);
  if (m) return Math.round(Number(m[1].replace(',', '.')) * 1000 + (m[2] ? Number(m[2]) * 10 ** (3 - m[2].length) : 0));
  const digits = String(v).replace(/[^\d.,]/g, '');
  if (!digits) return null;
  // "90.000" / "90,000" là phân cách hàng nghìn; "12.5" là số thập phân
  const n = /^\d{1,3}([.,]\d{3})+$/.test(digits) ? Number(digits.replace(/[.,]/g, '')) : Number(digits.replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function parseQty(v) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** YYYY-MM-DD | YYYY-MM | DD/MM/YYYY | MM/YYYY → YYYY-MM-DD */
export function parseDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const fmt = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  let m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
  if (m) {
    const y = +m[1], mo = +m[2];
    if (mo < 1 || mo > 12) return null;
    return fmt(y, mo, m[3] ? Math.min(+m[3], lastDay(y, mo)) : lastDay(y, mo));
  }
  m = s.match(/^(?:(\d{1,2})[/.-])?(\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3], mo = +m[2];
    if (mo < 1 || mo > 12) return null;
    return fmt(y, mo, m[1] ? Math.min(+m[1], lastDay(y, mo)) : lastDay(y, mo));
  }
  return null;
}

// ---------- Đối chiếu sản phẩm ----------
function bigrams(s) {
  const t = compact(s);
  const out = new Map();
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    out.set(g, (out.get(g) || 0) + 1);
  }
  return out;
}
function dice(a, b) {
  const A = bigrams(a), B = bigrams(b);
  let inter = 0, total = 0;
  for (const n of A.values()) total += n;
  for (const n of B.values()) total += n;
  for (const [g, n] of A) inter += Math.min(n, B.get(g) || 0);
  return total ? (2 * inter) / total : 0;
}

/** Điểm giống nhau 0..1 giữa tên nói ra và tên hàng trong CSDL */
export function nameScore(spoken, productName) {
  const q = fold(spoken), p = fold(productName);
  if (!q || !p) return 0;
  if (q === p) return 1;
  const qt = q.split(' '), pt = new Set(p.split(' '));
  // Từ khớp, cho phép khớp tiền tố: "para" ~ "paracetamol", "500" ~ "500mg"
  const prefix = (a, b) => {
    const [s, l] = a.length <= b.length ? [a, b] : [b, a];
    return l.startsWith(s) && (s.length >= 4 || (/^\d+$/.test(s) && /^\d+[a-z]+$/.test(l) && l.slice(0, s.length + 1).replace(/\d/g, '') !== ''));
  };
  const tokenHit = (w) => pt.has(w) || [...pt].some((x) => prefix(w, x));
  // Giọng nói hay tách một từ thành hai ("bu gi" ~ "bugi", "cu roa" ~ "curoa") → thử ghép 2 từ liền nhau
  const hits = qt.map(tokenHit);
  for (let i = 0; i < qt.length - 1; i++) {
    if ((!hits[i] || !hits[i + 1]) && tokenHit(qt[i] + qt[i + 1])) hits[i] = hits[i + 1] = true;
  }
  const hit = hits.filter(Boolean).length;
  const recall = hit / qt.length;
  let score = 0.55 * dice(q, p) + 0.45 * recall;
  // Hàm lượng / kích cỡ khác nhau (500 vs 250) → khác sản phẩm
  const qNums = qt.filter((w) => /\d/.test(w)), pNums = [...pt].filter((w) => /\d/.test(w));
  if (qNums.length && pNums.length && !qNums.some((n) => pNums.some((x) => x.includes(n) || n.includes(x)))) score *= 0.6;
  return Math.min(1, score);
}

/** withServices: bán hàng thì gồm cả dịch vụ / tiền công; nhập kho thì không */
export function loadCatalog(branchId, { withServices = false } = {}) {
  const products = db
    .prepare(
      `SELECT id, code, barcode, part_no, brand, compatible_models, name, base_unit, cost_price, sale_price FROM products
       WHERE active = 1 AND (is_service = 0 OR ?) AND branch_id = ? ORDER BY name`
    )
    .all(withServices ? 1 : 0, branchId);
  const units = db
    .prepare(`SELECT u.product_id, u.unit_name, u.factor FROM product_units u JOIN products p ON p.id = u.product_id WHERE p.branch_id = ?`)
    .all(branchId);
  const byProduct = new Map();
  for (const u of units) {
    if (!byProduct.has(u.product_id)) byProduct.set(u.product_id, []);
    byProduct.get(u.product_id).push({ unit_name: u.unit_name, factor: u.factor });
  }
  for (const p of products) p.units = [{ unit_name: p.base_unit, factor: 1 }, ...(byProduct.get(p.id) || [])];
  return products;
}

export const MATCH_OK = 0.8; // từ điểm này trở lên coi là khớp
export const MATCH_SUGGEST = 0.35; // từ điểm này trở lên thì đưa vào danh sách gợi ý

/**
 * Điểm cho phụ tùng: người bán hay nói kèm dòng xe / hãng ("má phanh trước Vision").
 * Từ nào khớp dòng xe hoặc hãng của sản phẩm thì tách ra, phần còn lại so với tên hàng.
 */
export function partScore(spoken, p) {
  const plain = nameScore(spoken, p.name);
  const extra = new Set(fold([p.brand, p.compatible_models].filter(Boolean).join(' ')).split(' ').filter(Boolean));
  const nameTokens = new Set(fold(p.name).split(' '));
  const words = fold(spoken).split(' ').filter(Boolean);
  const rest = words.filter((w) => nameTokens.has(w) || !extra.has(w));
  if (rest.length === words.length || rest.length === 0) return plain;
  return Math.max(plain, Math.min(1, nameScore(rest.join(' '), p.name) + 0.03));
}

export function matchProduct(item, catalog) {
  // 1. Khớp chính xác theo mã (SKU / mã vạch)
  if (item.sku) {
    const sku = compact(item.sku);
    const exact = catalog.find((p) => PROFILE.skuColumns.some((c) => p[c] && compact(p[c]) === sku));
    if (exact) return { status: 'matched', by: 'sku', product: exact, score: 1, suggestions: [] };
  }
  // 2. So tên
  const ranked = catalog
    .map((p) => ({ p, score: partScore(item.name, p) }))
    .filter((r) => r.score >= MATCH_SUGGEST)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  const best = ranked[0];
  const second = ranked[1];
  const clear = best && best.score >= MATCH_OK && (!second || best.score - second.score >= 0.08 || best.score === 1);
  return {
    status: clear ? 'matched' : ranked.length ? 'suggest' : 'new',
    by: clear ? 'name' : null,
    product: clear ? best.p : null,
    score: best ? Math.round(best.score * 100) / 100 : 0,
    suggestions: ranked.map((r) => ({ id: r.p.id, score: Math.round(r.score * 100) / 100 })),
  };
}

/** Tìm đơn vị khớp với đơn vị nói ra ("hộp" ~ "Hộp") */
export function resolveUnit(spoken, product) {
  if (!product) return null;
  if (!spoken) return product.base_unit;
  const f = fold(spoken);
  const u = product.units.find((x) => fold(x.unit_name) === f);
  return u ? u.unit_name : null;
}

// ---------- AI: văn bản → JSON ----------
function buildPrompt(catalog) {
  const fields = Object.entries(PROFILE.extraFields).map(([k, v]) => `      "${k}": ${v}`).join(',\n');
  const names = catalog.slice(0, 250).map((p) => (p.compatible_models ? `${p.name} [${p.compatible_models}]` : p.name)).join('; ');
  const units = [...new Set(catalog.flatMap((p) => p.units.map((u) => u.unit_name)))].slice(0, 40).join(', ');
  return `Bạn là trợ lý nhập kho cho ${PROFILE.business} tại Việt Nam.
Người dùng đọc nội dung phiếu nhập hàng bằng tiếng Việt (văn bản do máy nhận diện giọng nói, có thể sai chính tả).
Nhiệm vụ: tách TẤT CẢ các mặt hàng được nhắc tới và trả về DUY NHẤT một object JSON theo đúng mẫu:
{
  "items": [
    {
      "name": string – tên hàng (kèm dòng xe nếu người dùng nói). Nếu tên nói ra rõ ràng là một hàng trong DANH MỤC thì ghi ĐÚNG tên trong danh mục (không ghi phần [dòng xe]); nếu không thì ghi tên như người dùng nói (sửa lỗi chính tả hiển nhiên),
      "sku": string|null – mã phụ tùng / mã OEM / mã hàng nếu người dùng đọc mã (VD: "06455-KVB-951"), không thì null,
      "quantity": number – số lượng (chuyển chữ thành số: "hai mươi" → 20),
      "unit": string|null – đơn vị tính của số lượng (VD: Hộp, Vỉ, Viên, Chai),
      "unit_price": number|null – giá nhập của MỘT đơn vị đó, tính bằng đồng (VD: "90 nghìn" → 90000, "1 triệu 2" → 1200000). Nếu người dùng nói tổng tiền của dòng thì chia cho số lượng. Không nói giá thì null,
${fields}
    }
  ],
  "supplier": string|null – tên nhà cung cấp nếu được nhắc tới,
  "notes": string|null – ghi chú khác nếu có
}
Quy tắc:
- TUYỆT ĐỐI không bịa: không đổi sang một tên hàng khác mà người dùng không nói. Tên nước ngoài có thể bị nhận diện thành phiên âm tiếng Việt (VD: "pa ra xê ta mon" = Paracetamol, "sờ mét ta" = Smecta); chỉ ghi tên trong DANH MỤC khi cách đọc gần giống tên đó. Không chắc chắn thì GIỮ NGUYÊN chữ nghe được – người dùng sẽ tự chọn lại.
- Không gộp các mặt hàng khác nhau; giữ đúng thứ tự người dùng nói.
- Chỉ trả JSON, không giải thích.
Ví dụ câu nói: "${PROFILE.exampleSpeech}"
ĐƠN VỊ thường dùng: ${units || '(chưa có)'}
DANH MỤC hàng hiện có: ${names || '(chưa có hàng nào)'}`;
}

/** Chuẩn hóa kết quả AI: chỉ giữ các trường cho phép, ép kiểu, bỏ dòng rỗng */
export function normalizeAiResult(json) {
  const rawItems = Array.isArray(json?.items) ? json.items : Array.isArray(json) ? json : [];
  const items = [];
  for (const r of rawItems.slice(0, 50)) {
    if (!r || typeof r !== 'object') continue;
    const name = String(r.name ?? r.product ?? r.ten ?? '').trim().slice(0, 200);
    const sku = r.sku != null && String(r.sku).trim() ? String(r.sku).trim().slice(0, 60) : null;
    if (!name && !sku) continue;
    const item = {
      name,
      sku,
      quantity: parseQty(r.quantity ?? r.qty),
      unit: r.unit ? String(r.unit).trim().slice(0, 30) : null,
      unit_price: parseMoney(r.unit_price ?? r.price),
    };
    for (const k of Object.keys(PROFILE.extraFields)) {
      item[k] = k === 'expiry_date' ? parseDate(r[k]) : r[k] != null && String(r[k]).trim() ? String(r[k]).trim().slice(0, 60) : null;
    }
    items.push(item);
  }
  return {
    items,
    supplier: json?.supplier ? String(json.supplier).trim().slice(0, 200) : null,
    notes: json?.notes ? String(json.notes).trim().slice(0, 500) : null,
  };
}

function matchSupplier(name) {
  if (!name) return null;
  const all = db.prepare('SELECT id, name FROM suppliers').all();
  const ranked = all.map((s) => ({ s, score: nameScore(name, s.name) })).sort((a, b) => b.score - a.score);
  return ranked[0] && ranked[0].score >= 0.6 ? ranked[0].s : null;
}

/** Phân tích văn bản → dữ liệu xem trước (không ghi gì vào CSDL) */
export async function analyzeText(text, branchId, extract = chatJson) {
  const catalog = loadCatalog(branchId);
  const json = await extract(buildPrompt(catalog), `Nội dung người dùng nói:\n"""${text}"""`);
  const parsed = normalizeAiResult(json);
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const lines = parsed.items.map((it, i) => {
    const m = matchProduct(it, catalog);
    const product = m.product;
    const unit = resolveUnit(it.unit, product);
    const warnings = [];
    if (!it.quantity) warnings.push('Chưa nghe rõ số lượng');
    if (it.unit_price == null) warnings.push('Chưa có giá nhập');
    if (product && it.unit && !unit) warnings.push(`Hàng này không có đơn vị "${it.unit}"`);
    if ('lot_no' in it && !it.lot_no) warnings.push('Chưa có số lô');
    return {
      key: `v${i + 1}`,
      spoken: it,
      status: m.status,
      matched_by: m.by,
      score: m.score,
      product_id: product?.id ?? null,
      suggestions: m.suggestions.map((s) => {
        const p = byId.get(s.id);
        return { id: p.id, code: p.part_no || p.code, name: p.name, base_unit: p.base_unit, units: p.units, cost_price: p.cost_price, sale_price: p.sale_price, score: s.score };
      }),
      unit_name: unit || product?.base_unit || it.unit || PROFILE.defaultUnit,
      warnings,
    };
  });
  // Gửi kèm thông tin hàng đã khớp để giao diện hiển thị
  const used = new Set(lines.map((l) => l.product_id).filter(Boolean));
  return {
    transcript: text,
    lines,
    products: catalog.filter((p) => used.has(p.id)).map((p) => ({ id: p.id, code: p.part_no || p.code, name: p.name, base_unit: p.base_unit, units: p.units, cost_price: p.cost_price, sale_price: p.sale_price })),
    supplier: parsed.supplier,
    supplier_match: matchSupplier(parsed.supplier),
    notes: parsed.notes,
  };
}

// ---------- Xác nhận: tạo hàng mới + phiếu nhập trong MỘT giao dịch ----------
function createNewProduct(np, branchId, catalog) {
  const name = String(np?.name || '').trim();
  if (!name) throw new HttpError(400, 'Hàng mới chưa có tên');
  const dup = catalog.find((p) => fold(p.name) === fold(name));
  if (dup) throw new HttpError(400, `"${name}" đã có trong danh mục (mã ${dup.code}). Hãy chọn hàng có sẵn thay vì tạo mới.`);
  const baseUnit = String(np.base_unit || '').trim() || PROFILE.defaultUnit;
  const sale = Number(np.sale_price);
  if (!(sale > 0)) throw new HttpError(400, `Hàng mới "${name}" chưa có giá bán`);
  let code = String(np.code || '').trim();
  if (code && db.prepare('SELECT 1 FROM products WHERE code = ?').get(code)) throw new HttpError(400, `Mã hàng ${code} đã tồn tại`);
  if (!code) code = nextCode('products', 'SP');
  const r = db
    .prepare(
      `INSERT INTO products (code, barcode, name, part_no, brand, compatible_models, category_id, base_unit, cost_price, sale_price, min_stock, branch_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(code, np.barcode || null, name, String(np.part_no || '').trim() || null, String(np.brand || '').trim() || null,
      String(np.compatible_models || '').trim() || null, np.category_id ? Number(np.category_id) : null, baseUnit,
      Number(np.cost_price) || 0, sale, Math.max(0, Math.round(Number(np.min_stock) || 0)), branchId);
  const created = { id: Number(r.lastInsertRowid), code, name, base_unit: baseUnit, units: [{ unit_name: baseUnit, factor: 1 }] };
  catalog.push(created);
  return created;
}

export const commitVoiceIntake = db.transaction((input, branchId, userId) => {
  const lines = Array.isArray(input.items) ? input.items : [];
  if (lines.length === 0) throw new HttpError(400, 'Chưa có hàng hóa để nhập');
  if (lines.length > 50) throw new HttpError(400, 'Tối đa 50 dòng mỗi lần nhập');
  const catalog = loadCatalog(branchId);
  const items = lines.map((l) => {
    let productId = l.product_id ? Number(l.product_id) : null;
    let unitName = l.unit_name;
    if (!productId) {
      const p = createNewProduct(l.new_product, branchId, catalog);
      productId = p.id;
      unitName = p.base_unit; // hàng mới chỉ có đơn vị cơ bản
    }
    return { ...l, product_id: productId, unit_name: unitName, new_product: undefined };
  });
  const supplierId = input.supplier_id ? Number(input.supplier_id) : null;
  if (supplierId && !db.prepare('SELECT 1 FROM suppliers WHERE id = ?').get(supplierId)) throw new HttpError(400, 'Nhà cung cấp không tồn tại');
  const note = [String(input.note || '').trim(), '(Nhập bằng giọng nói)'].filter(Boolean).join(' ');
  return createPurchase({ branch_id: branchId, supplier_id: supplierId, paid: input.paid, note, items, user_id: userId });
});

// ---------- API ----------
export const voiceRouter = express.Router();
voiceRouter.use(requireAdmin);

// Giới hạn số lần gọi AI để không vượt hạn mức miễn phí (mỗi tài khoản)
const hits = new Map();
const LIMIT_PER_MIN = Number(process.env.AI_MAX_PER_MINUTE || 10);
function rateLimit(req, res, next) {
  const now = Date.now();
  const list = (hits.get(req.user.id) || []).filter((t) => now - t < 60000);
  if (list.length >= LIMIT_PER_MIN) return next(new AIError(429, 'Bạn thao tác quá nhanh, vui lòng chờ một phút rồi thử lại'));
  list.push(now);
  hits.set(req.user.id, list);
  next();
}

voiceRouter.get('/status', (req, res) => res.json({ ...aiPublicInfo(), maxSeconds: 120, example: PROFILE.exampleSpeech }));

voiceRouter.post(
  '/transcribe',
  rateLimit,
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '15mb' }),
  async (req, res, next) => {
    try {
      if (!Buffer.isBuffer(req.body) || req.body.length < 1000) throw new HttpError(400, 'Không nhận được dữ liệu ghi âm');
      const branchId = writeBranch(req, req.query.branch_id);
      // Gợi ý từ vựng: tên hàng hiện có giúp nhận diện đúng tên thuốc/phụ tùng
      const hint = loadCatalog(branchId).slice(0, 60).map((p) => p.name).join(', ');
      const text = await transcribe(req.body, req.headers['content-type'], { language: 'vi', prompt: hint });
      res.json({ text });
    } catch (e) {
      next(e);
    }
  }
);

voiceRouter.post('/parse', rateLimit, async (req, res, next) => {
  try {
    const text = String(req.body.text || '').trim();
    if (!text) throw new HttpError(400, 'Chưa có nội dung để phân tích');
    if (text.length > 4000) throw new HttpError(400, 'Nội dung quá dài (tối đa 4000 ký tự)');
    const branchId = writeBranch(req, req.body.branch_id);
    res.json(await analyzeText(text, branchId));
  } catch (e) {
    next(e);
  }
});

voiceRouter.post('/commit', (req, res) => {
  const branchId = writeBranch(req, req.body.branch_id);
  res.json(commitVoiceIntake(req.body, branchId, req.user.id));
});
