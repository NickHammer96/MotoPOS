// Tiện ích giọng nói dùng chung (nhập kho + bán hàng)

/**
 * Đổi file ghi âm (webm/mp4 của trình duyệt) sang WAV 16 kHz một kênh – định dạng mọi dịch vụ AI đều nhận,
 * dung lượng nhỏ (2 phút ≈ 3,8 MB). Trình duyệt không hỗ trợ thì gửi nguyên file gốc.
 */
export async function toWav16k(blob: Blob): Promise<Blob> {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    ctx.close();
    const rate = 16000;
    const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const buf = new ArrayBuffer(44 + pcm.length * 2);
    const v = new DataView(buf);
    const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
    return new Blob([buf], { type: 'audio/wav' });
  } catch {
    return blob;
  }
}

/** Lỗi mạng của trình duyệt ("Failed to fetch") → câu dễ hiểu */
export function errText(e: unknown) {
  const m = (e as Error)?.message || String(e);
  return /failed to fetch|networkerror|load failed|network request failed/i.test(m)
    ? 'Mất kết nối tới máy chủ (mạng chập chờn hoặc phần mềm đang khởi động lại). Vui lòng thử lại.'
    : m;
}

export function pickMime() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)) || '';
}

// ---------- Nhận dạng trực tiếp của trình duyệt (Chrome, Edge, Safari): miễn phí, chữ hiện ngay khi nói ----------
interface SRResult { isFinal: boolean; 0: { transcript: string } }
interface SREvent { resultIndex: number; results: ArrayLike<SRResult> }
export interface SRInstance {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: SREvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
export function getSpeechRec(): (new () => SRInstance) | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as Record<string, (new () => SRInstance) | undefined>;
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}
/** Điện thoại: không ghi âm song song (có máy không cho 2 chức năng cùng dùng micro) */
export const isPhone = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Thời gian im lặng thì coi như đã nói xong */
export const SILENCE_MS = 2500;

/**
 * Theo dõi âm lượng micro: sau khi đã nghe thấy tiếng nói, im lặng liên tục ms mili giây → gọi onSilence (một lần).
 * Trả về hàm dừng theo dõi. Trình duyệt không hỗ trợ thì không làm gì.
 */
export function watchSilence(stream: MediaStream, onSilence: () => void, ms = SILENCE_MS): () => void {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let heard = false;
    let quietSince = 0;
    let done = false;
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const loud = Math.sqrt(sum / buf.length) > 0.02;
      const now = Date.now();
      if (loud) { heard = true; quietSince = 0; return; }
      if (!heard) return;
      if (!quietSince) quietSince = now;
      if (!done && now - quietSince >= ms) { done = true; stop(); onSilence(); }
    }, 100);
    const stop = () => { window.clearInterval(timer); ctx.close().catch(() => undefined); };
    return stop;
  } catch {
    return () => undefined;
  }
}
