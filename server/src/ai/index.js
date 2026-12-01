// Module AI dùng chung: nhận diện giọng nói (Speech-to-Text) và tách văn bản thành JSON.
// Khóa API chỉ đọc từ biến môi trường / config.env trên máy chủ, KHÔNG BAO GIỜ gửi ra giao diện.
//
// Biến cấu hình (config.env):
//   AI_PROVIDER     groq (mặc định, miễn phí) | openai (trả phí – bị chặn nếu không bật AI_ALLOW_PAID)
//   GROQ_API_KEY    khóa API của Groq (hoặc AI_API_KEY dùng chung cho mọi nhà cung cấp)
//   AI_STT_MODEL    đổi model nhận diện giọng nói (mặc định theo nhà cung cấp)
//   AI_LLM_MODEL    đổi model phân tích văn bản (mặc định theo nhà cung cấp)
//   AI_BASE_URL     đổi địa chỉ API (VD: máy chủ tương thích OpenAI tự dựng)
//   AI_ALLOW_PAID   1 = cho phép nhà cung cấp trả phí. Mặc định: chặn.
//   AI_TIMEOUT_MS   thời gian chờ tối đa mỗi lần gọi AI (mặc định 60000)
import { DEFAULT_PROVIDER, PROVIDERS } from './providers.js';

export class AIError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

/** Đọc cấu hình mỗi lần gọi (đổi config.env rồi khởi động lại là có hiệu lực) */
export function aiConfig() {
  const name = (process.env.AI_PROVIDER || DEFAULT_PROVIDER).trim().toLowerCase();
  const p = PROVIDERS[name];
  if (!p) return { enabled: false, reason: `Nhà cung cấp AI "${name}" không được hỗ trợ` };
  const key = process.env.AI_API_KEY || process.env[p.keyEnv] || '';
  const allowPaid = process.env.AI_ALLOW_PAID === '1';
  const cfg = {
    provider: name,
    label: p.label,
    free: p.free,
    baseUrl: (process.env.AI_BASE_URL || p.baseUrl).replace(/\/+$/, ''),
    sttModel: process.env.AI_STT_MODEL || p.sttModel,
    llmModel: process.env.AI_LLM_MODEL || p.llmModel,
    llmExtra: p.llmExtra,
    key,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 60000),
  };
  if (!p.free && !allowPaid) {
    return { ...cfg, enabled: false, reason: `${p.label} không miễn phí nên bị chặn. Hãy dùng AI_PROVIDER=groq (miễn phí).` };
  }
  if (!key) {
    return { ...cfg, enabled: false, reason: `Chưa cấu hình khóa API (${p.keyEnv}) trong config.env trên máy chủ.` };
  }
  return { ...cfg, enabled: true };
}

/** Thông tin an toàn để hiển thị cho giao diện (không có khóa API) */
export function aiPublicInfo() {
  const c = aiConfig();
  return {
    enabled: c.enabled,
    reason: c.enabled ? null : c.reason,
    provider: c.label || c.provider || null,
    free: c.free ?? null,
    sttModel: c.sttModel || null,
    llmModel: c.llmModel || null,
  };
}

function requireEnabled() {
  const c = aiConfig();
  if (!c.enabled) throw new AIError(503, c.reason);
  return c;
}

async function callApi(c, path, init) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), c.timeoutMs);
  let res;
  try {
    res = await fetch(c.baseUrl + path, {
      ...init,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${c.key}`, ...(init.headers || {}) },
    });
  } catch (e) {
    throw new AIError(502, e.name === 'AbortError' ? 'Dịch vụ AI phản hồi quá lâu, vui lòng thử lại' : 'Không kết nối được dịch vụ AI');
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
    console.error(`[AI] ${path} lỗi ${res.status}:`, text.slice(0, 500));
    if (res.status === 401 || res.status === 403) throw new AIError(502, 'Khóa API của dịch vụ AI không hợp lệ');
    if (res.status === 429) throw new AIError(429, 'Đã dùng hết lượt miễn phí của dịch vụ AI trong lúc này, vui lòng thử lại sau ít phút');
    if (res.status === 413) throw new AIError(413, 'File ghi âm quá lớn');
    throw new AIError(502, `Dịch vụ AI báo lỗi (${res.status})`);
  }
  return data;
}

const EXT = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'm4a' };

/**
 * Nhận diện giọng nói → văn bản.
 * @param {Buffer} audio  dữ liệu ghi âm
 * @param {string} mime   VD: audio/webm
 * @param {{ language?: string, prompt?: string }} opts  prompt: từ vựng gợi ý (tên hàng) giúp nhận diện đúng hơn
 */
export async function transcribe(audio, mime, opts = {}) {
  const c = requireEnabled();
  const type = String(mime || 'audio/webm').split(';')[0].trim().toLowerCase();
  const form = new FormData();
  form.append('file', new Blob([audio], { type }), `ghi-am.${EXT[type] || 'webm'}`);
  form.append('model', c.sttModel);
  form.append('language', opts.language || 'vi');
  form.append('response_format', 'json');
  form.append('temperature', '0');
  if (opts.prompt) form.append('prompt', opts.prompt.slice(0, 800));
  const data = await callApi(c, '/audio/transcriptions', { method: 'POST', body: form });
  return String(data?.text || '').trim();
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
 * Gọi model ngôn ngữ, yêu cầu trả về JSON. Tự thử lại 1 lần nếu kết quả không phải JSON hợp lệ.
 * @returns {Promise<object>}
 */
export async function chatJson(system, user) {
  const c = requireEnabled();
  const body = {
    model: c.llmModel,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    ...c.llmExtra(c.llmModel),
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = await callApi(c, '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = extractJson(data?.choices?.[0]?.message?.content);
    if (json && typeof json === 'object') return json;
  }
  throw new AIError(502, 'AI trả về dữ liệu không đúng định dạng, vui lòng thử lại');
}
