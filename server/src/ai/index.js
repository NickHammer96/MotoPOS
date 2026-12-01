// Module AI dùng chung: nhận diện giọng nói (Speech-to-Text) và tách văn bản thành JSON.
// Khóa API chỉ đọc từ biến môi trường / config.env trên máy chủ, KHÔNG BAO GIỜ gửi ra giao diện.
//
// Biến cấu hình (config.env):
//   AI_PROVIDER     một hoặc nhiều nhà cung cấp, cách nhau dấu phẩy, VD: "gemini,cloudflare".
//                   Nhà cung cấp đầu lỗi / hết lượt miễn phí → tự chuyển sang cái tiếp theo.
//                   Để trống: tự dùng các nhà cung cấp miễn phí đã có khóa (gemini → cloudflare → groq).
//   GEMINI_API_KEY                               khóa Google AI Studio (miễn phí)
//   CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN Cloudflare Workers AI (miễn phí 10.000 neuron/ngày)
//   GROQ_API_KEY                                 khóa Groq (miễn phí)
//   AI_STT_MODEL / AI_LLM_MODEL   đổi model (áp dụng cho nhà cung cấp đầu tiên),
//   AI_<TÊN>_STT_MODEL / AI_<TÊN>_LLM_MODEL / AI_<TÊN>_BASE_URL   đổi riêng từng nhà cung cấp (VD: AI_GEMINI_LLM_MODEL)
//   AI_ALLOW_PAID   1 = cho phép nhà cung cấp trả phí. Mặc định: chặn.
//   AI_TIMEOUT_MS   thời gian chờ tối đa mỗi lần gọi AI (mặc định 60000)
import { DEFAULT_ORDER, PROVIDERS } from './providers.js';

export class AIError extends Error {
  constructor(status, message, { retryable = false } = {}) {
    super(message);
    this.status = status;
    this.expose = true;
    this.retryable = retryable; // lỗi tạm thời / hết lượt → thử nhà cung cấp khác
  }
}

const env = (k) => (process.env[k] || '').trim();

/**
 * @param index  vị trí trong danh sách AI_PROVIDER (AI_API_KEY dùng chung áp dụng cho vị trí 0)
 * @param first  là nhà cung cấp đầu tiên đã cấu hình → nhận AI_BASE_URL / AI_STT_MODEL / AI_LLM_MODEL
 */
function providerConfig(name, index, first = false) {
  const p = PROVIDERS[name];
  if (!p) return { provider: name, enabled: false, reason: `Nhà cung cấp AI "${name}" không được hỗ trợ` };
  const N = name.toUpperCase();
  const key = (index === 0 && env('AI_API_KEY')) || p.keyEnvs.map(env).find(Boolean) || '';
  const extras = Object.fromEntries((p.extraEnvs || []).map((k) => [k, env(k)]));
  const base = env(`AI_${N}_BASE_URL`) || (first && env('AI_BASE_URL')) || p.baseUrl;
  const cfg = {
    provider: name,
    label: p.label,
    kind: p.kind,
    free: p.free,
    baseUrl: base.replace('{account}', encodeURIComponent(extras.CLOUDFLARE_ACCOUNT_ID || '')).replace(/\/+$/, ''),
    sttModel: env(`AI_${N}_STT_MODEL`) || (first && env('AI_STT_MODEL')) || p.sttModel,
    llmModel: env(`AI_${N}_LLM_MODEL`) || (first && env('AI_LLM_MODEL')) || p.llmModel,
    llmExtra: p.llmExtra || (() => ({})),
    key,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 60000),
  };
  if (!p.free && env('AI_ALLOW_PAID') !== '1') {
    return { ...cfg, enabled: false, reason: `${p.label} không miễn phí nên bị chặn. Hãy dùng nhà cung cấp miễn phí (gemini, cloudflare, groq).` };
  }
  const missing = [...p.keyEnvs.slice(0, 1).filter(() => !key), ...Object.entries(extras).filter(([, v]) => !v).map(([k]) => k)];
  if (missing.length) {
    // partial: đã điền một phần (VD: có token nhưng thiếu account id) → báo rõ thiếu gì
    const partial = !!key || Object.values(extras).some(Boolean);
    return { ...cfg, enabled: false, partial, reason: `${p.label}: chưa cấu hình ${missing.join(', ')} trong config.env trên máy chủ.` };
  }
  return { ...cfg, enabled: true };
}

/** Danh sách nhà cung cấp theo thứ tự ưu tiên (đọc lại mỗi lần gọi) */
export function aiChain() {
  const explicit = env('AI_PROVIDER').toLowerCase();
  const names = explicit ? explicit.split(/[,\s]+/).filter(Boolean) : DEFAULT_ORDER;
  const all = names.map((n, i) => providerConfig(n, i));
  const firstIdx = all.findIndex((c) => c.enabled);
  if (firstIdx >= 0) all[firstIdx] = providerConfig(names[firstIdx], firstIdx, true);
  const enabled = all.filter((c) => c.enabled);
  return { all, enabled, explicit: !!explicit };
}

/** Tương thích bản cũ: cấu hình của nhà cung cấp sẽ dùng đầu tiên */
export function aiConfig() {
  const { all, enabled, explicit } = aiChain();
  if (enabled.length) return enabled[0];
  const partial = all.find((c) => c.partial);
  if (partial) return partial;
  const reason = explicit
    ? all.map((c) => c.reason).join(' ')
    : 'Chưa cấu hình khóa AI miễn phí trong config.env trên máy chủ (GEMINI_API_KEY, hoặc CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN, hoặc GROQ_API_KEY).';
  return { ...(all[0] || {}), enabled: false, reason };
}

/** Thông tin an toàn để hiển thị cho giao diện (không có khóa API) */
export function aiPublicInfo() {
  const c = aiConfig();
  const { enabled } = aiChain();
  return {
    enabled: c.enabled,
    reason: c.enabled ? null : c.reason,
    provider: c.label || c.provider || null,
    free: c.free ?? null,
    sttModel: c.sttModel || null,
    llmModel: c.llmModel || null,
    fallbacks: enabled.slice(1).map((x) => x.label),
  };
}

// ---------- Gọi HTTP chung ----------
async function http(c, url, init, timeoutMs = c.timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    const err = new AIError(502, e.name === 'AbortError' ? 'Dịch vụ AI phản hồi quá lâu, vui lòng thử lại' : 'Không kết nối được dịch vụ AI', { retryable: true });
    err.httpStatus = e.name === 'AbortError' ? 504 : 0;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* không phải JSON */
  }
  if (!res.ok) {
    // Không trả nguyên văn lỗi của nhà cung cấp ra giao diện (có thể chứa thông tin nội bộ)
    console.error(`[AI ${c.provider}] ${res.status}:`, text.slice(0, 500));
    const msg = JSON.stringify(data || text).toLowerCase();
    const badKey = res.status === 401 || res.status === 403 || /api_key_invalid|api key not valid|invalid api key|authentication/.test(msg);
    let err;
    if (badKey) err = new AIError(502, 'Khóa API của dịch vụ AI không hợp lệ', { retryable: true });
    else if (res.status === 429) err = new AIError(429, 'Đã dùng hết lượt miễn phí của dịch vụ AI trong lúc này, vui lòng thử lại sau ít phút', { retryable: true });
    else if (res.status === 413) err = new AIError(413, 'File ghi âm quá lớn');
    else if (res.status === 503) err = new AIError(503, 'Dịch vụ AI đang quá tải, vui lòng thử lại sau ít phút', { retryable: true });
    else err = new AIError(502, `Dịch vụ AI báo lỗi (${res.status})`, { retryable: res.status >= 500 || res.status === 404 || res.status === 400 });
    err.httpStatus = res.status;
    err.badKey = badKey;
    throw err;
  }
  return data;
}

// ---------- Gemini: thử nhiều model khi model đang quá tải / hết lượt / đã ngừng ----------
const GEMINI_PER_TRY_MS = 20000; // mỗi model chờ tối đa (bình thường chỉ mất 1–2 giây)
const GEMINI_TOTAL_MS = 75000; // tổng thời gian cho một yêu cầu (trước giới hạn 100 giây của Cloudflare Tunnel)
let geminiModelCache = { at: 0, models: [] };
// Model vừa lỗi → tạm bỏ qua, để lần sau không phải chờ lại model đang quá tải
const geminiBadUntil = new Map();
const COOLDOWN_MS = { 404: 24 * 3600000, 429: 10 * 60000, 503: 10 * 60000, 504: 10 * 60000, 500: 5 * 60000, 0: 2 * 60000 };

/** Hỏi Google danh sách model Flash dùng được (lưu tạm 1 giờ) */
async function geminiDiscover(c) {
  if (Date.now() - geminiModelCache.at < 3600000) return geminiModelCache.models;
  try {
    const data = await http(c, `${c.baseUrl}/models?pageSize=200`, { headers: { 'x-goog-api-key': c.key } }, 10000);
    const models = (data?.models || [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => String(m.name).replace(/^models\//, ''))
      .filter((n) => /flash/.test(n) && !/image|tts|live|audio|embed|exp|omni|thinking|-\d{2}-\d{2}/.test(n))
      // ưu tiên bản chính thức (không preview), bản "lite" nhẹ và ít quá tải, rồi bản mới hơn
      .sort((a, b) => (/preview/.test(a) - /preview/.test(b)) || (/lite/.test(b) - /lite/.test(a)) || b.localeCompare(a, 'en', { numeric: true }));
    geminiModelCache = { at: Date.now(), models };
  } catch {
    geminiModelCache = { at: Date.now() - 3000000, models: [] }; // thử lại sau ~10 phút
  }
  return geminiModelCache.models;
}

async function geminiGenerate(c, kind, body) {
  const configured = String(kind === 'stt' ? c.sttModel : c.llmModel).split(',').map((s) => s.trim()).filter(Boolean);
  const deadline = Date.now() + GEMINI_TOTAL_MS;
  const tried = new Set();
  let lastErr;
  const tryModel = async (model) => {
    tried.add(model);
    const left = deadline - Date.now();
    if (left < 3000) return undefined;
    const t0 = Date.now();
    try {
      const data = await http(c, `${c.baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': c.key, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }, Math.min(GEMINI_PER_TRY_MS, left));
      geminiBadUntil.delete(model);
      console.log(`[AI gemini] ${kind === 'stt' ? 'nghe' : 'phân tích'} – ${model} – ${Date.now() - t0} ms`);
      return data;
    } catch (e) {
      if (!(e instanceof AIError) || e.badKey || !(e.httpStatus in COOLDOWN_MS)) throw e;
      lastErr = e;
      geminiBadUntil.set(model, Date.now() + COOLDOWN_MS[e.httpStatus]);
      console.warn(`[AI gemini] model ${model} lỗi ${e.httpStatus} sau ${Date.now() - t0} ms → tạm bỏ qua, thử model khác`);
      return undefined;
    }
  };
  const resting = (m) => (geminiBadUntil.get(m) || 0) > Date.now();
  // 1. model trong cấu hình (bỏ qua model vừa quá tải), 2. model Flash khác do Google cung cấp
  const discovered = async () => (await geminiDiscover(c)).filter((m) => !configured.includes(m)).slice(0, 4);
  for (const pass of [configured.filter((m) => !resting(m)), null]) {
    const list = pass || (await discovered()).filter((m) => !resting(m));
    for (const m of list) {
      if (tried.has(m)) continue;
      const data = await tryModel(m);
      if (data !== undefined) return data;
    }
  }
  // 3. mọi model đều đang "nghỉ" → vẫn thử lại các model trong cấu hình
  for (const m of configured) {
    if (tried.has(m)) continue;
    const data = await tryModel(m);
    if (data !== undefined) return data;
  }
  throw lastErr || new AIError(503, 'Dịch vụ AI đang quá tải, vui lòng thử lại sau ít phút', { retryable: true });
}

const EXT = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'm4a', 'audio/flac': 'flac' };
const STT_INSTRUCTION = (hint) =>
  'Chép lại CHÍNH XÁC lời nói tiếng Việt trong đoạn ghi âm thành văn bản. Viết số bằng chữ số. ' +
  'Chỉ trả về nội dung lời nói, không thêm giải thích. Nếu không nghe được gì thì trả về chuỗi rỗng.' +
  (hint ? `\nTên hàng có thể xuất hiện (tên nước ngoài thường được đọc theo kiểu phiên âm tiếng Việt; nếu cách đọc gần giống tên nào thì viết đúng tên đó, nếu không thì chép đúng âm nghe được): ${hint}` : '');

// ---------- Adapters: mỗi kiểu API một cách gọi ----------
const ADAPTERS = {
  openai: {
    async transcribe(c, audio, type, opts) {
      const form = new FormData();
      form.append('file', new Blob([audio], { type }), `ghi-am.${EXT[type] || 'webm'}`);
      form.append('model', c.sttModel);
      form.append('language', opts.language || 'vi');
      form.append('response_format', 'json');
      form.append('temperature', '0');
      if (opts.prompt) form.append('prompt', opts.prompt.slice(0, 800));
      const data = await http(c, `${c.baseUrl}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${c.key}` }, body: form });
      return String(data?.text || '');
    },
    async chat(c, system, user) {
      const data = await http(c, `${c.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: c.llmModel,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          ...c.llmExtra(c.llmModel),
        }),
      });
      return data?.choices?.[0]?.message?.content;
    },
  },

  gemini: {
    async transcribe(c, audio, type, opts) {
      const data = await geminiGenerate(c, 'stt', {
        contents: [{ role: 'user', parts: [{ inline_data: { mime_type: type, data: Buffer.from(audio).toString('base64') } }, { text: STT_INSTRUCTION(opts.prompt) }] }],
        generationConfig: { temperature: 0 },
      });
      return geminiText(data);
    },
    async chat(c, system, user) {
      const data = await geminiGenerate(c, 'llm', {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      });
      return geminiText(data);
    },
  },

  cloudflare: {
    async transcribe(c, audio, type, opts) {
      const data = await http(c, `${c.baseUrl}/run/${c.sttModel}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audio: Buffer.from(audio).toString('base64'),
          language: opts.language || 'vi',
          ...(opts.prompt ? { initial_prompt: opts.prompt.slice(0, 800) } : {}),
        }),
      });
      return String(data?.result?.text ?? data?.text ?? '');
    },
    async chat(c, system, user) {
      const data = await http(c, `${c.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: c.llmModel,
          temperature: 0,
          max_tokens: 4096,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
      });
      return data?.choices?.[0]?.message?.content ?? data?.result?.response;
    },
  },
};

function geminiText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || '').join('').trim();
}

/** Chạy lần lượt theo chuỗi nhà cung cấp; lỗi tạm thời / hết lượt → thử cái tiếp theo */
async function withFallback(task) {
  const { enabled } = aiChain();
  if (!enabled.length) throw new AIError(503, aiConfig().reason);
  let firstErr;
  for (const c of enabled) {
    try {
      const out = await task(c, ADAPTERS[c.kind]);
      return out;
    } catch (e) {
      if (!(e instanceof AIError)) throw e;
      firstErr = firstErr || e;
      if (!e.retryable) throw e;
      if (enabled.length > 1) console.warn(`[AI] ${c.provider} lỗi (${e.message}) → thử nhà cung cấp tiếp theo`);
    }
  }
  throw firstErr;
}

/**
 * Nhận diện giọng nói → văn bản.
 * @param {Buffer} audio  dữ liệu ghi âm
 * @param {string} mime   VD: audio/wav, audio/webm
 * @param {{ language?: string, prompt?: string }} opts  prompt: từ vựng gợi ý (tên hàng) giúp nhận diện đúng hơn
 */
export async function transcribe(audio, mime, opts = {}) {
  const type = String(mime || 'audio/webm').split(';')[0].trim().toLowerCase();
  return withFallback(async (c, a) => String(await a.transcribe(c, audio, type, opts)).trim());
}

/** Lấy object JSON đầu tiên trong câu trả lời (phòng khi model bọc trong ```json ... ```) */
export function extractJson(text) {
  const s = String(text || '').trim();
  try {
    return JSON.parse(s);
  } catch {
    /* thử cắt phần JSON */
  }
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(s.slice(start, end + 1));
    } catch {
      /* bỏ qua */
    }
  }
  return null;
}

/**
 * Gọi model ngôn ngữ, yêu cầu trả về JSON. Mỗi nhà cung cấp được thử 2 lần nếu kết quả không phải JSON hợp lệ.
 * @returns {Promise<object>}
 */
export async function chatJson(system, user) {
  return withFallback(async (c, a) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const json = extractJson(await a.chat(c, system, user));
      if (json && typeof json === 'object') return json;
    }
    throw new AIError(502, 'AI trả về dữ liệu không đúng định dạng, vui lòng thử lại', { retryable: true });
  });
}
