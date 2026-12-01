// Bán hàng bằng giọng nói: nhân viên bấm 🎤 (hoặc F4), nói "2 hộp Paracetamol, 1 chai siro ho Prospan"
// → hàng khớp chắc chắn được thêm thẳng vào giỏ; hàng chưa chắc hiện gợi ý để bấm chọn.
// Không tạo hóa đơn – nhân viên vẫn kiểm tra giỏ và bấm Thanh toán như bình thường.
import { useEffect, useRef, useState } from 'react';
import { api, Product } from '../api';
import { errText, getSpeechRec, pickMime, SRInstance, toWav16k, watchSilence } from '../voice';
import { toast } from './ui';

export interface VoiceCartLine { product: Product; unit_name: string; factor: number; unit_price: number; quantity: number }

interface SaleLine {
  key: string;
  spoken: { name: string; quantity: number | null; unit: string | null };
  status: 'matched' | 'suggest' | 'new';
  product_id: number | null;
  unit_name: string | null;
  quantity: number;
  suggestions: { id: number; code: string; name: string; base_unit: string }[];
  warnings: string[];
}
interface SaleResult { transcript: string; source: 'quick' | 'ai'; lines: SaleLine[]; notice?: string }

const foldUnit = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase().trim();

/** Đổi sản phẩm + đơn vị nói ra → dòng giỏ hàng (giá bán theo đơn vị) */
export function toCartLine(p: Product, unitName: string | null, quantity: number): VoiceCartLine {
  const opts = [{ unit_name: p.base_unit, factor: 1, sale_price: p.sale_price }, ...p.units];
  const u = (unitName && opts.find((o) => foldUnit(o.unit_name) === foldUnit(unitName))) || opts[0];
  return { product: p, unit_name: u.unit_name, factor: u.factor, unit_price: u.sale_price || p.sale_price * u.factor, quantity };
}

const SILENCE_MS = 1800; // im lặng chừng này thì tự dừng nghe
const MAX_MS = 40000;

export function useVoiceSale(branchId: number | null, onAdd: (lines: VoiceCartLine[]) => void) {
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [pending, setPending] = useState<SaleLine[]>([]);
  const [aiOn, setAiOn] = useState(false);
  const [example, setExample] = useState('');
  const srRef = useRef<SRInstance | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const finalRef = useRef('');
  const interimRef = useRef('');
  const errRef = useRef('');
  const silenceRef = useRef<number>();
  const maxRef = useRef<number>();
  const onAddRef = useRef(onAdd);
  onAddRef.current = onAdd;

  useEffect(() => {
    api.get<{ ai: boolean; example: string }>('/voice-sale/status').then((s) => { setAiOn(s.ai); setExample(s.example); }).catch(() => undefined);
  }, []);

  const supported = !!getSpeechRec() || (aiOn && typeof MediaRecorder !== 'undefined');

  const clearTimers = () => {
    window.clearTimeout(silenceRef.current);
    window.clearTimeout(maxRef.current);
  };

  const fetchProducts = async (ids: number[]) => {
    const list = await Promise.all([...new Set(ids)].map((id) => api.get<Product>(`/products/${id}`)));
    return new Map(list.map((p) => [p.id, p]));
  };

  const parse = async (spoken: string) => {
    const t = spoken.trim();
    if (!t) return toast('Chưa nghe được gì – hãy nói gần micro hơn rồi thử lại', true);
    setBusy(true);
    try {
      const r = await api.post<SaleResult>('/voice-sale/parse', { text: t, branch_id: branchId });
      const ok = r.lines.filter((l) => l.status === 'matched' && l.product_id);
      const products = await fetchProducts(ok.map((l) => l.product_id!));
      const add = ok.map((l) => toCartLine(products.get(l.product_id!)!, l.unit_name, l.quantity));
      if (add.length) onAddRef.current(add);
      const rest = r.lines.filter((l) => !(l.status === 'matched' && l.product_id));
      setPending((p) => [...rest, ...p]);
      const warn = ok.flatMap((l) => l.warnings);
      if (r.notice) toast(r.notice, true);
      if (warn.length) toast(warn.join(' · '), true);
      if (add.length) toast(`🎤 Đã thêm ${add.length} mặt hàng${rest.length ? ` – còn ${rest.length} cần chọn` : ''}`);
      else if (!rest.length) toast('Không nhận ra mặt hàng nào – hãy nói rõ tên hàng', true);
    } catch (e) {
      toast(errText(e), true);
    } finally {
      setBusy(false);
    }
  };

  // ---------- Nhận dạng trực tiếp của trình duyệt (nhanh, chữ hiện ngay) ----------
  const startLive = () => {
    const SR = getSpeechRec()!;
    const sr = new SR();
    sr.lang = 'vi-VN';
    sr.continuous = true;
    sr.interimResults = true;
    finalRef.current = '';
    interimRef.current = '';
    errRef.current = '';
    sr.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalRef.current += r[0].transcript.trim() + ' ';
        else interim += r[0].transcript;
      }
      interimRef.current = interim;
      setText((finalRef.current + interim).trim());
      // Nói xong (im lặng một lúc) → tự dừng và thêm hàng
      window.clearTimeout(silenceRef.current);
      silenceRef.current = window.setTimeout(() => sr.stop(), SILENCE_MS);
    };
    sr.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      errRef.current =
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? 'Trình duyệt chưa cho dùng micro. Bấm biểu tượng ổ khóa cạnh địa chỉ trang → cho phép Micro.'
          : e.error === 'network'
            ? 'Nhận dạng giọng nói cần Internet – đang mất kết nối.'
            : `Nhận dạng giọng nói bị lỗi (${e.error}).`;
    };
    sr.onend = () => {
      clearTimers();
      srRef.current = null;
      setListening(false);
      if (errRef.current) return toast(errRef.current, true);
      parse(finalRef.current + interimRef.current);
    };
    srRef.current = sr;
    sr.start();
    setText('');
    setListening(true);
    maxRef.current = window.setTimeout(() => sr.stop(), MAX_MS);
  };

  // ---------- Trình duyệt không có nhận dạng (VD Firefox): ghi âm → AI nghe ----------
  const startRecord = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const unwatch = watchSilence(stream, () => rec.state === 'recording' && rec.stop(), SILENCE_MS);
    rec.onstop = async () => {
      unwatch();
      clearTimers();
      stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      setListening(false);
      setBusy(true);
      try {
        const wav = await toWav16k(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
        const r = await api.upload<{ text: string }>(`/voice-sale/transcribe?branch_id=${branchId ?? ''}`, wav);
        setText(r.text);
        setBusy(false);
        await parse(r.text);
      } catch (e) {
        toast(errText(e), true);
      } finally {
        setBusy(false);
      }
    };
    recRef.current = rec;
    rec.start();
    setText('');
    setListening(true);
    maxRef.current = window.setTimeout(() => rec.state === 'recording' && rec.stop(), 20000);
  };

  const start = async () => {
    if (listening || busy) return;
    if (!branchId) return toast('Hãy chọn chi nhánh trước', true);
    (document.activeElement as HTMLElement | null)?.blur(); // đóng danh sách gợi ý của ô tìm kiếm
    try {
      if (getSpeechRec()) startLive();
      else if (aiOn && typeof MediaRecorder !== 'undefined') await startRecord();
      else toast('Trình duyệt này không hỗ trợ giọng nói – hãy dùng Chrome, Edge hoặc Safari', true);
    } catch {
      setListening(false);
      toast('Không mở được micro. Hãy cho phép trình duyệt dùng micro.', true);
    }
  };
  const stop = () => {
    if (srRef.current) srRef.current.stop();
    else if (recRef.current?.state === 'recording') recRef.current.stop();
  };
  const toggle = () => (listening ? stop() : start());

  useEffect(() => () => {
    clearTimers();
    srRef.current?.abort();
    if (recRef.current?.state === 'recording') recRef.current.stop();
  }, []);

  /** Nhân viên chọn một gợi ý cho dòng chưa chắc chắn */
  const choose = async (line: SaleLine, productId: number) => {
    try {
      const p = await api.get<Product>(`/products/${productId}`);
      onAddRef.current([toCartLine(p, line.spoken.unit, line.quantity)]);
      setPending((ls) => ls.filter((l) => l.key !== line.key));
    } catch (e) {
      toast(errText(e), true);
    }
  };
  const dismiss = (key: string) => setPending((ls) => ls.filter((l) => l.key !== key));

  return { supported, example, listening, busy, text, pending, toggle, choose, dismiss, clearPending: () => setPending([]) };
}

export type VoiceSaleState = ReturnType<typeof useVoiceSale>;

/** Khung hiển thị: chữ đang nghe + các mặt hàng cần chọn */
export function VoiceSalePanel({ v }: { v: VoiceSaleState }) {
  if (!v.listening && !v.busy && !v.pending.length) return null;
  return (
    <div className="voice-sale">
      {(v.listening || v.busy) && (
        <div className="voice-sale-live">
          <span className={v.listening ? 'voice-dot' : 'spinner-dot'} />
          <span className="voice-sale-text">
            {v.text || (v.listening ? `Đang nghe… hãy nói tên hàng và số lượng${v.example ? `, VD: "${v.example}"` : ''}` : '')}
          </span>
          {v.busy && <span className="muted small nowrap">Đang tìm hàng…</span>}
          {v.listening && <button className="btn sm" onClick={v.toggle}>■ Xong</button>}
        </div>
      )}
      {v.pending.map((l) => (
        <div key={l.key} className="voice-sale-pick">
          <div className="small">
            <b>“{l.spoken.name}”</b> × {l.quantity}{l.spoken.unit ? ` ${l.spoken.unit}` : ''} –{' '}
            {l.suggestions.length ? 'chọn đúng hàng:' : <span className="down">không tìm thấy hàng còn tồn kho</span>}
          </div>
          <div className="voice-sale-chips">
            {l.suggestions.map((s) => (
              <button key={s.id} className="btn sm" onClick={() => v.choose(l, s.id)}>{s.name}</button>
            ))}
            <button className="icon-btn" title="Bỏ qua" onClick={() => v.dismiss(l.key)}>✕</button>
          </div>
        </div>
      ))}
    </div>
  );
}
