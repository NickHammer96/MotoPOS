// Danh sách nhà cung cấp AI. Mọi nhà cung cấp ở đây dùng chuẩn API tương thích OpenAI
// (POST /audio/transcriptions và POST /chat/completions), nên đổi nhà cung cấp/model chỉ cần sửa cấu hình.
//
// free: true  = có gói miễn phí dùng được cho tính năng này (không cần thẻ thanh toán).
// free: false = phải trả phí → bị CHẶN, trừ khi chủ cửa hàng tự đặt AI_ALLOW_PAID=1 trong config.env.

export const PROVIDERS = {
  groq: {
    label: 'Groq (gói miễn phí)',
    free: true,
    baseUrl: 'https://api.groq.com/openai/v1',
    keyEnv: 'GROQ_API_KEY',
    sttModel: 'whisper-large-v3-turbo', // Whisper – nhận diện tiếng Việt tốt
    llmModel: 'openai/gpt-oss-120b', // model GPT mã nguồn mở của OpenAI, chạy trên Groq
    // Tham số riêng cho model gpt-oss: suy luận nhanh, đủ cho việc tách dữ liệu
    llmExtra: (model) => (model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
  },
  openai: {
    label: 'OpenAI (trả phí)',
    free: false,
    baseUrl: 'https://api.openai.com/v1',
    keyEnv: 'OPENAI_API_KEY',
    sttModel: 'gpt-4o-transcribe',
    llmModel: 'gpt-4o-mini',
    llmExtra: () => ({}),
  },
};

export const DEFAULT_PROVIDER = 'groq';
