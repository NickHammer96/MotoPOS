import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, money, Product, Purchase, Supplier } from '../api';
import { useAuth } from '../components/auth';
import { Autocomplete, toast, useFetch } from '../components/ui';

/** Phần riêng của MotoPOS: phụ tùng không có số lô/hạn dùng; hàng mới có thêm mã phụ tùng */
const SHOW_LOT = false;
const DEFAULT_UNIT = 'Cái';

interface UnitOpt { unit_name: string; factor: number }
interface ProductLite { id: number; code: string; name: string; base_unit: string; units: UnitOpt[]; cost_price?: number; sale_price?: number; score?: number }
interface Spoken { name: string; sku: string | null; quantity: number | null; unit: string | null; unit_price: number | null; lot_no?: string | null; expiry_date?: string | null }
interface AnalyzedLine {
  key: string;
  spoken: Spoken;
  status: 'matched' | 'suggest' | 'new';
  matched_by: 'sku' | 'name' | null;
  score: number;
  product_id: number | null;
  suggestions: ProductLite[];
  unit_name: string;
  warnings: string[];
}
interface Analysis {
  transcript: string;
  lines: AnalyzedLine[];
  products: ProductLite[];
  supplier: string | null;
  supplier_match: { id: number; name: string } | null;
  notes: string | null;
}
interface Status { enabled: boolean; reason: string | null; provider: string | null; free: boolean | null; sttModel: string | null; llmModel: string | null; fallbacks?: string[]; maxSeconds: number; example: string }

interface Row {
  key: string;
  spoken: Spoken;
  status: AnalyzedLine['status'];
  matchedBy: AnalyzedLine['matched_by'];
  score: number;
  mode: 'existing' | 'new';
  product: ProductLite | null;
  suggestions: ProductLite[];
  unit_name: string;
  quantity: number;
  unit_cost: number;
  lot_no: string;
  expiry_date: string;
  newName: string;
  newUnit: string;
  newSale: number;
  newPartNo: string;
  picked: boolean; // người dùng tự chọn hàng
  warnings: string[];
}

const toLite = (p: Product): ProductLite => ({
  id: p.id, code: p.part_no || p.code, name: p.name, base_unit: p.base_unit, cost_price: p.cost_price, sale_price: p.sale_price,
  units: [{ unit_name: p.base_unit, factor: 1 }, ...p.units.map((u) => ({ unit_name: u.unit_name, factor: u.factor }))],
});
const capitalize = (s: string | null) => (s ? s.charAt(0).toLocaleUpperCase('vi') + s.slice(1) : '');
const factorOf = (p: ProductLite | null, unit: string) => p?.units.find((u) => u.unit_name === unit)?.factor || 1;

/**
 * Đổi file ghi âm (webm/mp4 của trình duyệt) sang WAV 16 kHz một kênh – định dạng mọi dịch vụ AI đều nhận,
 * dung lượng nhỏ (2 phút ≈ 3,8 MB). Trình duyệt không hỗ trợ thì gửi nguyên file gốc.
 */
async function toWav16k(blob: Blob): Promise<Blob> {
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
function errText(e: unknown) {
  const m = (e as Error)?.message || String(e);
  return /failed to fetch|networkerror|load failed|network request failed/i.test(m)
    ? 'Mất kết nối tới máy chủ (mạng chập chờn hoặc phần mềm đang khởi động lại). Vui lòng thử lại.'
    : m;
}

function pickMime() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)) || '';
}

// ---------- Nhận dạng trực tiếp của trình duyệt (Chrome, Edge, Safari): miễn phí, chữ hiện ngay khi nói ----------
interface SRResult { isFinal: boolean; 0: { transcript: string } }
interface SREvent { resultIndex: number; results: ArrayLike<SRResult> }
interface SRInstance {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: SREvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
function getSpeechRec(): (new () => SRInstance) | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as Record<string, (new () => SRInstance) | undefined>;
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}
/** Điện thoại: không ghi âm song song (có máy không cho 2 chức năng cùng dùng micro) */
const isPhone = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const MODE_KEY = 'voice_mode';
type Mode = 'live' | 'ai';
function savedMode(): Mode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (m === 'ai' || (m === 'live' && getSpeechRec())) return m;
  } catch { /* bỏ qua */ }
  return getSpeechRec() ? 'live' : 'ai';
}
const joinText = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join('\n');

export default function VoicePurchase() {
  const { branchId, branchName } = useAuth();
  const nav = useNavigate();
  const { data: status } = useFetch<Status>('/voice-intake/status');
  const { data: suppliers } = useFetch<Supplier[]>('/suppliers');

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState<'' | 'transcribe' | 'parse' | 'save'>('');
  const [transcript, setTranscript] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [supplierId, setSupplierId] = useState('');
  const [supplierHeard, setSupplierHeard] = useState<string | null>(null);
  const [paid, setPaid] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number>();
  const [mode, setModeState] = useState<Mode>(savedMode);
  const [lastAudio, setLastAudio] = useState<{ blob: Blob; base: string } | null>(null); // để "Nhận dạng lại bằng AI"
  const srRef = useRef<SRInstance | null>(null);
  const liveOnRef = useRef(false); // đang nghe trực tiếp (trình duyệt tự dừng khi im lặng → tự bật lại)
  const liveBaseRef = useRef(''); // nội dung có sẵn trước lần nói này
  const liveFinalRef = useRef(''); // phần đã chốt của lần nói này
  const liveErrRef = useRef('');

  useEffect(() => () => {
    window.clearInterval(timerRef.current);
    liveOnRef.current = false;
    srRef.current?.abort();
    recRef.current?.stream.getTracks().forEach((t) => t.stop());
  }, []);

  const maxSeconds = status?.maxSeconds || 120;
  const setMode = (m: Mode) => {
    setModeState(m);
    try { localStorage.setItem(MODE_KEY, m); } catch { /* bỏ qua */ }
  };

  const startTimer = (onLimit: () => void) => {
    setSeconds(0);
    const t0 = Date.now();
    window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      setSeconds(s);
      if (s >= maxSeconds) onLimit();
    }, 250);
  };

  /** Ghi âm bằng micro. onDone nhận file ghi âm khi dừng. */
  const startRecorder = async (onDone: (blob: Blob) => void) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    chunksRef.current = [];
    rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      onDone(new Blob(chunksRef.current, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] }));
    };
    rec.start(250);
    recRef.current = rec;
  };

  // ---------- Chế độ ⚡ trực tiếp: chữ hiện ngay khi nói ----------
  const startLive = () => {
    const base = transcript.trim();
    liveBaseRef.current = base;
    liveFinalRef.current = '';
    liveErrRef.current = '';
    const SR = getSpeechRec()!;
    const sr = new SR();
    sr.lang = 'vi-VN';
    sr.continuous = true;
    sr.interimResults = true;
    sr.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) liveFinalRef.current += r[0].transcript.trim() + ' ';
        else interim += r[0].transcript;
      }
      setTranscript(joinText(liveBaseRef.current, liveFinalRef.current + interim));
    };
    sr.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      liveErrRef.current =
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? 'Trình duyệt chưa cho dùng micro / nhận dạng giọng nói. Hãy cho phép micro, hoặc chuyển sang chế độ 🎯 AI.'
          : e.error === 'network'
            ? 'Nhận dạng của trình duyệt cần Internet và đang không kết nối được. Hãy thử chế độ 🎯 AI.'
            : `Nhận dạng của trình duyệt bị lỗi (${e.error}). Hãy thử chế độ 🎯 AI.`;
      liveOnRef.current = false;
    };
    sr.onend = () => {
      if (liveOnRef.current) {
        try { sr.start(); return; } catch { /* không bật lại được → kết thúc */ }
      }
      finishLive();
    };
    srRef.current = sr;
    liveOnRef.current = true;
    sr.start();
    setRecording(true);
    setLastAudio(null);
    startTimer(stopAll);
    // Máy tính: ghi âm song song để có thể "Nhận dạng lại bằng AI" nếu tên hàng bị nghe sai
    if (!isPhone() && status?.enabled && 'getUserMedia' in (navigator.mediaDevices || {}) && typeof MediaRecorder !== 'undefined') {
      startRecorder((blob) => blob.size > 1000 && setLastAudio({ blob, base })).catch(() => undefined);
    }
  };

  const finishLive = () => {
    window.clearInterval(timerRef.current);
    if (recRef.current?.state === 'recording') recRef.current.stop();
    setRecording(false);
    const spoken = liveFinalRef.current.trim();
    const text = joinText(liveBaseRef.current, spoken);
    setTranscript(text);
    if (liveErrRef.current) return setError(liveErrRef.current);
    if (!spoken) return setError('Chưa nghe được gì. Hãy nói gần micro hơn rồi thử lại.');
    analyze(text);
  };

  // ---------- Chế độ 🎯 AI: ghi âm rồi gửi cho AI nhận dạng ----------
  const startAi = async () => {
    const base = transcript.trim();
    await startRecorder((blob) => {
      window.clearInterval(timerRef.current);
      setRecording(false);
      setLastAudio(blob.size > 1000 ? { blob, base } : null);
      sendAudio(blob, base);
    });
    setRecording(true);
    startTimer(stopAll);
  };

  const start = async () => {
    setError('');
    if (mode === 'live' && getSpeechRec()) {
      try { startLive(); } catch { setError('Không bật được nhận dạng của trình duyệt. Hãy thử chế độ 🎯 AI.'); }
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Trình duyệt này không hỗ trợ ghi âm. Hãy dùng Chrome/Edge/Safari bản mới, hoặc gõ nội dung vào ô bên dưới.');
      return;
    }
    try {
      await startAi();
    } catch {
      setError('Không mở được micro. Hãy cho phép trình duyệt dùng micro (biểu tượng ổ khóa cạnh địa chỉ trang).');
    }
  };
  function stopAll() {
    if (srRef.current && liveOnRef.current) {
      liveOnRef.current = false;
      srRef.current.stop(); // → onend → finishLive
    } else if (recRef.current?.state === 'recording') {
      recRef.current.stop();
    }
  }
  const stop = stopAll;

  /** Gửi ghi âm cho AI nhận dạng. base: nội dung có sẵn trước lần nói này (nói thêm → nối tiếp) */
  const sendAudio = async (blob: Blob, base: string) => {
    if (blob.size < 1000) return setError('Đoạn ghi âm quá ngắn, hãy thử lại.');
    setBusy('transcribe');
    try {
      const wav = await toWav16k(blob);
      const r = await api.upload<{ text: string }>(`/voice-intake/transcribe?branch_id=${branchId}`, wav);
      if (!r.text) throw new Error('Không nghe được nội dung, hãy nói lại rõ hơn.');
      const text = joinText(base, r.text);
      setTranscript(text);
      await analyze(text);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy('');
    }
  };

  // ---------- Phân tích ----------
  const analyze = async (text = transcript) => {
    if (!text.trim()) return setError('Chưa có nội dung. Hãy bấm ghi âm hoặc gõ nội dung.');
    setError('');
    setBusy('parse');
    try {
      const a = await api.post<Analysis>('/voice-intake/parse', { text, branch_id: branchId });
      const byId = new Map(a.products.map((p) => [p.id, p]));
      setRows(
        a.lines.map((l) => {
          const product = l.product_id ? byId.get(l.product_id) || null : null;
          const unit = l.unit_name;
          const fallbackCost = product?.cost_price ? Math.round(product.cost_price * factorOf(product, unit)) : 0;
          return {
            key: l.key, spoken: l.spoken, status: l.status, matchedBy: l.matched_by, score: l.score,
            mode: l.status === 'new' ? 'new' : 'existing',
            product, suggestions: l.suggestions,
            unit_name: unit,
            quantity: l.spoken.quantity || 1,
            unit_cost: l.spoken.unit_price ?? fallbackCost,
            lot_no: l.spoken.lot_no || '',
            expiry_date: l.spoken.expiry_date || '',
            newName: l.spoken.name, newUnit: capitalize(l.spoken.unit) || DEFAULT_UNIT, newSale: 0, newPartNo: l.spoken.sku || '', picked: false,
            warnings: l.warnings,
          };
        })
      );
      setSupplierHeard(a.supplier);
      if (a.supplier_match) setSupplierId(String(a.supplier_match.id));
      if (a.notes) setNote(a.notes);
      if (a.lines.length === 0) setError('Không tìm thấy mặt hàng nào trong nội dung. Hãy nói rõ tên hàng và số lượng.');
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy('');
    }
  };

  // ---------- Sửa dòng ----------
  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const choose = (r: Row, p: ProductLite) => {
    const unit = p.units.some((u) => u.unit_name === r.unit_name) ? r.unit_name
      : p.units.find((u) => r.spoken.unit && u.unit_name.toLowerCase() === r.spoken.unit.toLowerCase())?.unit_name || p.base_unit;
    update(r.key, {
      mode: 'existing', product: p, unit_name: unit, picked: true,
      unit_cost: r.spoken.unit_price ?? (p.cost_price ? Math.round(p.cost_price * factorOf(p, unit)) : r.unit_cost),
      suggestions: r.suggestions.some((s) => s.id === p.id) ? r.suggestions : [p, ...r.suggestions],
    });
  };
  const addRow = () =>
    setRows((rs) => [
      ...(rs || []),
      { key: `m${Date.now()}`, spoken: { name: '', sku: null, quantity: null, unit: null, unit_price: null }, status: 'new', matchedBy: null, score: 0, mode: 'existing', product: null, suggestions: [], unit_name: '', quantity: 1, unit_cost: 0, lot_no: '', expiry_date: '', newName: '', newUnit: DEFAULT_UNIT, newSale: 0, newPartNo: '', picked: false, warnings: [] },
    ]);

  // ---------- Kiểm tra & xác nhận ----------
  const problems = (r: Row) => {
    const p: string[] = [];
    if (r.mode === 'existing' && !r.product) p.push('Chọn hàng');
    if (r.mode === 'new' && !r.newName.trim()) p.push('Nhập tên hàng mới');
    if (r.mode === 'new' && !(r.newSale > 0)) p.push('Nhập giá bán');
    if (!(r.quantity > 0)) p.push('Số lượng');
    if (!(r.unit_cost >= 0)) p.push('Giá nhập');
    if (SHOW_LOT && !r.lot_no.trim()) p.push('Số lô');
    return p;
  };
  const total = (rows || []).reduce((s, r) => s + r.quantity * r.unit_cost, 0);
  const invalid = (rows || []).filter((r) => problems(r).length > 0).length;

  const commit = async () => {
    if (!rows?.length) return;
    if (invalid) return setError(`Còn ${invalid} dòng chưa đủ thông tin (tô đỏ). Hãy sửa trước khi xác nhận.`);
    const newCount = rows.filter((r) => r.mode === 'new').length;
    if (!confirm(`Nhập ${rows.length} dòng hàng vào kho "${branchName}", tổng ${money(total)}${newCount ? `, tạo ${newCount} hàng mới` : ''}?`)) return;
    setBusy('save');
    setError('');
    try {
      const p = await api.post<Purchase>('/voice-intake/commit', {
        branch_id: branchId,
        supplier_id: supplierId ? Number(supplierId) : null,
        paid: paid ?? total,
        note,
        items: rows.map((r) => ({
          product_id: r.mode === 'existing' ? r.product!.id : null,
          new_product: r.mode === 'new' ? { name: r.newName.trim(), base_unit: r.newUnit.trim() || DEFAULT_UNIT, sale_price: r.newSale, cost_price: r.unit_cost, part_no: r.newPartNo.trim() || null } : undefined,
          unit_name: r.mode === 'new' ? r.newUnit.trim() || DEFAULT_UNIT : r.unit_name,
          quantity: r.quantity,
          unit_cost: r.unit_cost,
          lot_no: r.lot_no.trim(),
          expiry_date: r.expiry_date || null,
        })),
      });
      toast(`Đã nhập kho – phiếu ${p.code}`);
      nav('/purchases');
    } catch (e) {
      setError(errText(e));
      toast(errText(e), true);
    } finally {
      setBusy('');
    }
  };

  const reset = () => { setTranscript(''); setRows(null); setLastAudio(null); setSupplierId(''); setSupplierHeard(null); setPaid(null); setNote(''); setError(''); };

  // ---------- Giao diện ----------
  if (status && !status.enabled) {
    return (
      <div className="card" style={{ maxWidth: 720 }}>
        <h2>🎤 Nhập kho bằng giọng nói</h2>
        <div className="alert">{status.reason}</div>
        <p className="muted">
          Chủ cửa hàng cần thêm khóa AI miễn phí vào file <code>config.env</code> trên máy chạy phần mềm
          (Google Gemini, Cloudflare Workers AI hoặc Groq) rồi khởi động lại. Xem mục "Bật nhập kho bằng giọng nói"
          trong file <code>HUONG-DAN-CAI-DAT.md</code>.
        </p>
        <Link to="/purchases/new" className="btn">Nhập hàng bằng tay</Link>
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>🎤 Nhập kho bằng giọng nói <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>· {branchName}</span></h1>
        <Link to="/purchases" className="btn">← Phiếu nhập</Link>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="voice-box">
          <button
            className={`voice-btn ${recording ? 'on' : ''}`}
            onClick={recording ? stop : start}
            disabled={!!busy || !status}
            aria-label={recording ? 'Dừng ghi âm' : 'Bắt đầu ghi âm'}
          >
            {recording ? '■' : '🎤'}
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="bold">
              {recording
                ? `Đang nghe... ${seconds}s / ${maxSeconds}s – ${mode === 'live' ? 'chữ hiện ngay bên dưới, ' : ''}bấm ■ khi nói xong`
                : busy === 'transcribe' ? 'AI đang chuyển giọng nói thành chữ...'
                : busy === 'parse' ? 'AI đang phân tích danh sách hàng...'
                : 'Bấm 🎤 và đọc danh sách hàng nhập (nói được nhiều mặt hàng một lần)'}
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>
              Ví dụ: “{status?.example}”
            </div>
            {status && (
              <div className="small muted" style={{ marginTop: 2 }}>
                {mode === 'live' ? 'Nghe: trình duyệt · Phân tích' : 'AI'}: {status.provider}
                {mode === 'ai' && ` · ${status.sttModel === status.llmModel ? status.sttModel : `${status.sttModel} + ${status.llmModel}`}`}
                {status.fallbacks?.length ? ` · dự phòng: ${status.fallbacks.join(', ')}` : ''}
              </div>
            )}
          </div>
        </div>
        <div className="voice-modes" role="radiogroup" aria-label="Cách nhận dạng giọng nói">
          <button
            role="radio"
            aria-checked={mode === 'live'}
            className={mode === 'live' ? 'active' : ''}
            disabled={!getSpeechRec() || recording || !!busy}
            onClick={() => setMode('live')}
            title={getSpeechRec() ? '' : 'Trình duyệt này không hỗ trợ – hãy dùng Chrome, Edge hoặc Safari'}
          >
            ⚡ Nhanh <span>chữ hiện ngay khi nói (trình duyệt)</span>
          </button>
          <button role="radio" aria-checked={mode === 'ai'} className={mode === 'ai' ? 'active' : ''} disabled={recording || !!busy} onClick={() => setMode('ai')}>
            🎯 Chính xác <span>AI nghe sau khi nói xong (mã phụ tùng, tên khó)</span>
          </button>
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label>Nội dung nhận được (có thể sửa hoặc gõ trực tiếp, rồi bấm Phân tích)</label>
          <textarea className="input" rows={3} value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder="Nội dung giọng nói sẽ hiện ở đây..." />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <button className="btn primary" disabled={!!busy || recording || !transcript.trim()} onClick={() => analyze()}>
            {busy === 'parse' ? 'Đang phân tích...' : '✨ Phân tích'}
          </button>
          {mode === 'live' && lastAudio && !recording && (
            <button className="btn" disabled={!!busy} onClick={() => sendAudio(lastAudio.blob, lastAudio.base)} title="Gửi lại đoạn vừa nói cho AI nghe – chính xác hơn với mã phụ tùng, tên riêng">
              {busy === 'transcribe' ? 'AI đang nghe lại...' : '🎯 Nhận dạng lại bằng AI'}
            </button>
          )}
          {(transcript || rows) && <button className="btn" disabled={!!busy || recording} onClick={reset}>Làm lại từ đầu</button>}
        </div>
        {error && <div className="alert" style={{ marginTop: 10 }}>{error}</div>}
      </div>

      {rows && (
        <div className="grid grid-main">
          <div className="card">
            <h2>
              Kiểm tra trước khi nhập kho
              <button className="btn sm" onClick={addRow}>+ Thêm dòng</button>
            </h2>
            <p className="small muted" style={{ marginTop: -4 }}>
              Kho <b>chưa thay đổi</b>. Hãy kiểm tra từng dòng, sửa nếu cần, rồi bấm <b>Xác nhận nhập kho</b>.
            </p>
            <div className="table-wrap">
              <table className="table voice-table">
                <thead>
                  <tr>
                    <th>Nghe được</th>
                    <th>Hàng hóa</th>
                    <th>Đơn vị</th>
                    <th className="r">SL</th>
                    <th className="r">Giá nhập (₫)</th>
                    {SHOW_LOT && <th>Số lô *</th>}
                    {SHOW_LOT && <th>Hạn dùng</th>}
                    <th className="r">Thành tiền</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={9} className="empty">Chưa có dòng nào</td></tr>}
                  {rows.map((r) => {
                    const prob = problems(r);
                    const units = r.mode === 'new' ? [] : r.product?.units || [];
                    return (
                      <tr key={r.key} className={prob.length ? 'voice-bad' : ''}>
                        <td className="small mobile-hide" style={{ maxWidth: 180 }}>
                          {r.spoken.name ? (
                            <>
                              “{r.spoken.name}”
                              {r.spoken.sku && <div className="muted">Mã: {r.spoken.sku}</div>}
                              {r.spoken.quantity != null && <div className="muted">{r.spoken.quantity} {r.spoken.unit || ''}{r.spoken.unit_price != null ? ` × ${money(r.spoken.unit_price)}` : ''}</div>}
                            </>
                          ) : <span className="muted">(thêm tay)</span>}
                        </td>
                        <td className="card-title" style={{ minWidth: 240 }}>
                          <MatchBadge r={r} />
                          {r.mode === 'existing' ? (
                            <>
                              {r.product && <div className="bold" style={{ margin: '4px 0' }}>{r.product.name} <span className="small muted">{r.product.code}</span></div>}
                              {r.suggestions.length > 0 && (
                                <select
                                  className="select"
                                  style={{ width: '100%', marginBottom: 4 }}
                                  value={r.product?.id ?? ''}
                                  onChange={(e) => { const p = r.suggestions.find((s) => s.id === Number(e.target.value)); if (p) choose(r, p); }}
                                >
                                  {!r.product && <option value="">— Chọn hàng gợi ý —</option>}
                                  {r.suggestions.map((s) => <option key={s.id} value={s.id}>{s.name}{s.score != null ? ` (${Math.round(s.score * 100)}%)` : ''}</option>)}
                                </select>
                              )}
                              <Autocomplete<Product>
                                placeholder="🔍 Tìm hàng khác..."
                                fetchUrl={(q) => `/products?q=${encodeURIComponent(q)}`}
                                filter={(p) => p.branch_id === branchId && !p.is_service}
                                onSelect={(p) => choose(r, toLite(p))}
                                renderItem={(p) => <><span>{p.name}{p.compatible_models ? <span className="small muted"> · {p.compatible_models}</span> : null}</span><span className="small muted">{p.part_no || p.code}</span></>}
                              />
                              <button className="link-btn" onClick={() => update(r.key, { mode: 'new', newName: r.newName || r.spoken.name })}>➕ Tạo hàng mới thay vì chọn</button>
                            </>
                          ) : (
                            <div className="voice-new">
                              <input className="input sm" placeholder="Tên hàng mới *" value={r.newName} onChange={(e) => update(r.key, { newName: e.target.value })} />
                              <input className="input sm" placeholder="Mã phụ tùng / OEM" value={r.newPartNo} onChange={(e) => update(r.key, { newPartNo: e.target.value })} />
                              <div style={{ display: 'flex', gap: 4 }}>
                                <input className="input sm" style={{ width: 90 }} placeholder="Đơn vị" value={r.newUnit} onChange={(e) => update(r.key, { newUnit: e.target.value })} />
                                <input className="input sm num" style={{ flex: 1 }} type="number" min={0} placeholder="Giá bán *" value={r.newSale || ''} onChange={(e) => update(r.key, { newSale: Number(e.target.value) || 0 })} />
                              </div>
                              <div className="small muted">Giá bán / {r.newUnit || 'đơn vị'}. Thêm đơn vị quy đổi sau ở mục Hàng hóa.</div>
                              {(r.suggestions.length > 0 || r.product) && (
                                <button className="link-btn" onClick={() => update(r.key, { mode: 'existing' })}>↩ Chọn hàng có sẵn</button>
                              )}
                            </div>
                          )}
                          {r.warnings.length > 0 && <div className="small" style={{ color: 'var(--warn)', marginTop: 4 }}>⚠ {r.warnings.join(' · ')}</div>}
                          {prob.length > 0 && <div className="small down" style={{ marginTop: 2 }}>Cần: {prob.join(', ')}</div>}
                        </td>
                        <td>
                          {r.mode === 'new' ? (
                            <span>{r.newUnit || DEFAULT_UNIT}</span>
                          ) : (
                            <select
                              className="select"
                              value={r.unit_name}
                              disabled={!r.product}
                              onChange={(e) => {
                                const oldF = factorOf(r.product, r.unit_name), newF = factorOf(r.product, e.target.value);
                                update(r.key, { unit_name: e.target.value, unit_cost: Math.round((r.unit_cost / oldF) * newF) });
                              }}
                            >
                              {!units.some((u) => u.unit_name === r.unit_name) && <option value={r.unit_name}>{r.unit_name || '—'}</option>}
                              {units.map((u) => <option key={u.unit_name} value={u.unit_name}>{u.unit_name}{u.factor > 1 ? ` (${u.factor})` : ''}</option>)}
                            </select>
                          )}
                        </td>
                        <td className="r"><input className="input sm num" style={{ width: 70 }} type="number" min={1} value={r.quantity} onChange={(e) => update(r.key, { quantity: Number(e.target.value) || 0 })} /></td>
                        <td className="r"><input className="input sm num" style={{ width: 100 }} type="number" min={0} value={r.unit_cost} onChange={(e) => update(r.key, { unit_cost: Number(e.target.value) || 0 })} /></td>
                        {SHOW_LOT && <td><input className="input sm" style={{ width: 90 }} value={r.lot_no} onChange={(e) => update(r.key, { lot_no: e.target.value })} /></td>}
                        {SHOW_LOT && <td><input className="input sm" type="date" value={r.expiry_date} onChange={(e) => update(r.key, { expiry_date: e.target.value })} /></td>}
                        <td className="r bold nowrap">{money(r.quantity * r.unit_cost)}</td>
                        <td><button className="icon-btn" title="Bỏ dòng này" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>✕</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ alignSelf: 'start' }}>
            <div className="field" style={{ marginBottom: 12 }}>
              <label>Nhà cung cấp</label>
              <select className="select" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">— Chọn nhà cung cấp —</option>
                {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {supplierHeard && <div className="small muted" style={{ marginTop: 4 }}>Nghe được: “{supplierHeard}”{supplierId ? '' : ' – chưa khớp nhà cung cấp nào'}</div>}
            </div>
            <div className="pos-row total"><span>Tổng tiền hàng</span><span className="v">{money(total)}</span></div>
            <div className="pos-row">
              <span>Tiền trả NCC (₫)</span>
              <input className="input num" type="number" min={0} value={paid ?? total} onChange={(e) => setPaid(Number(e.target.value) || 0)} />
            </div>
            <div className="pos-row"><span>Tính vào công nợ</span><b>{money(Math.max(0, total - (paid ?? total)))}</b></div>
            <div className="field" style={{ marginTop: 8 }}>
              <label>Ghi chú</label>
              <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {invalid > 0 && <div className="alert" style={{ marginTop: 10 }}>Còn {invalid} dòng chưa đủ thông tin.</div>}
            <button
              className="btn primary lg"
              style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}
              disabled={busy === 'save' || rows.length === 0 || invalid > 0}
              onClick={commit}
            >
              {busy === 'save' ? 'Đang lưu...' : '✔ Xác nhận nhập kho'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function MatchBadge({ r }: { r: Row }) {
  if (r.mode === 'new') return <span className="badge blue">Hàng mới</span>;
  if (!r.product) return <span className="badge red">Chưa chọn hàng</span>;
  if (r.picked) return <span className="badge gray">Đã chọn</span>;
  if (r.status === 'matched')
    return <span className="badge green">{r.matchedBy === 'sku' ? 'Khớp mã' : 'Khớp tên'}</span>;
  if (r.status === 'suggest') return <span className="badge yellow">Gợi ý – kiểm tra lại</span>;
  return <span className="badge gray">Đã chọn</span>;
}
