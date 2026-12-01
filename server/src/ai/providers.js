// Danh sách nhà cung cấp AI. Mỗi nhà cung cấp có một "kind" = cách gọi API (xem adapters trong index.js):
//   openai     : API tương thích OpenAI (POST /audio/transcriptions, /chat/completions) – Groq, OpenAI
//   gemini     : Google Gemini API (generateContent) – nghe trực tiếp file ghi âm
//   cloudflare : Cloudflare Workers AI (REST /ai/run/... và /ai/v1/chat/completions)
//
// free: true  = có gói miễn phí dùng được cho tính năng này (không cần thẻ thanh toán).
// free: false = phải trả phí → bị CHẶN, trừ khi chủ cửa hàng tự đặt AI_ALLOW_PAID=1 trong config.env.
//
// Muốn thêm nhà cung cấp: thêm một mục ở đây (nếu cùng kiểu API thì không cần sửa code khác).

export const PROVIDERS = {
  gemini: {
    label: 'Google Gemini (gói miễn phí)',
    kind: 'gemini',
    free: true,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyEnvs: ['GEMINI_API_KEY'],
    // Danh sách model thử lần lượt (cách nhau dấu phẩy). Dùng tên "-latest" để luôn trỏ tới bản mới nhất.
    // Model đang quá tải / hết lượt / đã ngừng → tự thử model sau, rồi tự hỏi Google các model Flash khác.
    // Bản "lite" nhanh nhất (~1,5 giây cho 20 giây ghi âm) và ít bị quá tải; dự phòng tự tìm các bản lite khác.
    sttModel: 'gemini-flash-lite-latest',
    llmModel: 'gemini-flash-lite-latest',
  },
  cloudflare: {
    label: 'Cloudflare Workers AI (gói miễn phí)',
    kind: 'cloudflare',
    free: true,
    // {account} được thay bằng CLOUDFLARE_ACCOUNT_ID
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai',
    keyEnvs: ['CLOUDFLARE_API_TOKEN'],
    extraEnvs: ['CLOUDFLARE_ACCOUNT_ID'],
    sttModel: '@cf/openai/whisper-large-v3-turbo',
    llmModel: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  },
  groq: {
    label: 'Groq (gói miễn phí)',
    kind: 'openai',
    free: true,
    baseUrl: 'https://api.groq.com/openai/v1',
    keyEnvs: ['GROQ_API_KEY'],
    sttModel: 'whisper-large-v3-turbo', // Whisper – nhận diện tiếng Việt tốt
    llmModel: 'openai/gpt-oss-120b', // model GPT mã nguồn mở của OpenAI, chạy trên Groq
    // Tham số riêng cho model gpt-oss: suy luận nhanh, đủ cho việc tách dữ liệu
    llmExtra: (model) => (model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
  },
  openai: {
    label: 'OpenAI (trả phí)',
    kind: 'openai',
    free: false,
    baseUrl: 'https://api.openai.com/v1',
    keyEnvs: ['OPENAI_API_KEY'],
    sttModel: 'gpt-4o-transcribe',
    llmModel: 'gpt-4o-mini',
  },
};

/** Thứ tự mặc định khi chưa đặt AI_PROVIDER: dùng nhà cung cấp miễn phí đầu tiên đã có khóa */
export const DEFAULT_ORDER = ['gemini', 'cloudflare', 'groq'];
