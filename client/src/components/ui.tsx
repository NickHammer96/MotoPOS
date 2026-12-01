import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { api, money } from '../api';

/** Gọi API GET và tự tải lại khi url đổi */
export function useFetch<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    setLoading(true);
    api
      .get<T>(url)
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [url, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function Modal(props: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`modal ${props.wide ? 'wide' : ''}`} role="dialog" aria-label={props.title}>
        <div className="modal-head">
          <h3>{props.title}</h3>
          <button className="icon-btn" onClick={props.onClose} aria-label="Đóng">✕</button>
        </div>
        <div className="modal-body">{props.children}</div>
        {props.footer && <div className="modal-foot">{props.footer}</div>}
      </div>
    </div>
  );
}

let toastSetter: ((t: { msg: string; error?: boolean } | null) => void) | null = null;
export function toast(msg: string, error = false) {
  toastSetter?.({ msg, error });
}
export function ToastHost() {
  const [t, setT] = useState<{ msg: string; error?: boolean } | null>(null);
  useEffect(() => {
    toastSetter = setT;
    return () => {
      toastSetter = null;
    };
  }, []);
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => setT(null), 3000);
    return () => clearTimeout(id);
  }, [t]);
  return t ? <div className={`toast ${t.error ? 'error' : ''}`}>{t.msg}</div> : null;
}

/** Ô tìm kiếm có danh sách gợi ý, điều khiển bằng phím ↑ ↓ Enter */
export function Autocomplete<T>(props: {
  placeholder: string;
  fetchUrl: (q: string) => string;
  renderItem: (item: T) => ReactNode;
  onSelect: (item: T) => void;
  inputRef?: React.RefObject<HTMLInputElement>;
  className?: string;
  minChars?: number;
  emptyText?: string;
  /** Lọc bớt kết quả phía giao diện */
  filter?: (item: T) => boolean;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<T[]>([]);
  const [active, setActive] = useState(0);
  const dq = useDebounced(q, 200);
  const boxRef = useRef<HTMLDivElement>(null);
  const minChars = props.minChars ?? 0;

  useEffect(() => {
    if (!open || dq.length < minChars) return;
    let alive = true;
    api.get<T[]>(props.fetchUrl(dq)).then((r) => alive && (setItems((props.filter ? r.filter(props.filter) : r).slice(0, 30)), setActive(0)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq, open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const choose = (item: T) => {
    props.onSelect(item);
    setQ('');
    setOpen(false);
  };

  return (
    <div className={`ac ${props.className || ''}`} ref={boxRef}>
      <input
        ref={props.inputRef}
        className="input"
        style={{ width: '100%' }}
        placeholder={props.placeholder}
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter' && items[active]) { e.preventDefault(); choose(items[active]); }
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && q.length >= minChars && (
        <div className="ac-list">
          {items.length === 0 && <div className="ac-empty">{props.emptyText || 'Không tìm thấy kết quả'}</div>}
          {items.map((it, i) => (
            <div
              key={i}
              className={`ac-item ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(it);
              }}
            >
              {props.renderItem(it)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Biểu đồ cột đơn giản bằng SVG (1 hoặc 2 chuỗi số liệu) */
export function BarChart(props: {
  labels: string[];
  series: { name: string; values: number[]; alt?: boolean }[];
}) {
  const W = 700, H = 240, padL = 56, padB = 26, padT = 10;
  const max = Math.max(1, ...props.series.flatMap((s) => s.values));
  const nice = niceMax(max);
  const n = props.labels.length;
  const groupW = (W - padL) / Math.max(n, 1);
  const barW = Math.min(36, (groupW * 0.7) / props.series.length);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * nice);

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img">
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid-line" x1={padL} x2={W} y1={y(t)} y2={y(t)} />
          <text x={padL - 8} y={y(t) + 4} textAnchor="end">{short(t)}</text>
        </g>
      ))}
      {props.labels.map((label, i) => {
        const gx = padL + i * groupW + (groupW - barW * props.series.length) / 2;
        return (
          <g key={label + i}>
            {props.series.map((s, si) => {
              const v = s.values[i] || 0;
              return (
                <rect key={si} className={`bar ${s.alt ? 'alt' : ''}`} x={gx + si * barW} y={y(v)} width={barW - 2} height={Math.max(0, y(0) - y(v))} rx={3}>
                  <title>{`${label} – ${s.name}: ${money(v)}`}</title>
                </rect>
              );
            })}
            <text x={padL + i * groupW + groupW / 2} y={H - 8} textAnchor="middle">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function niceMax(v: number) {
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
}
function short(v: number) {
  if (v >= 1e9) return (v / 1e9).toFixed(1).replace('.0', '') + ' tỷ';
  if (v >= 1e6) return (v / 1e6).toFixed(1).replace('.0', '') + ' tr';
  if (v >= 1e3) return Math.round(v / 1e3) + 'k';
  return String(v);
}

/**
 * Trên điện thoại, bảng được hiển thị dạng thẻ: mỗi ô cần nhãn cột (data-label) lấy từ tiêu đề bảng.
 * Hook này theo dõi vùng nội dung và tự gắn nhãn cho mọi bảng .table bên trong.
 */
export function useResponsiveTables(rootRef: React.RefObject<HTMLElement>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const label = () => {
      root.querySelectorAll<HTMLTableElement>('table.table').forEach((table) => {
        const heads = Array.from(table.querySelectorAll('thead th')).map((th) => th.textContent?.trim() || '');
        table.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr, :scope > tfoot > tr').forEach((tr) => {
          let col = 0;
          Array.from(tr.children).forEach((cell) => {
            const td = cell as HTMLTableCellElement;
            const want = td.colSpan > 1 ? '' : heads[col] || '';
            if (td.getAttribute('data-label') !== want) td.setAttribute('data-label', want);
            col += td.colSpan || 1;
          });
        });
      });
    };
    label();
    const obs = new MutationObserver(label);
    obs.observe(root, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [rootRef]);
}
