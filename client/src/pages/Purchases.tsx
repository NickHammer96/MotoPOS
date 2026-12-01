import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDateTime, money, Purchase, qs, qty, todayISO } from '../api';
import { useAuth } from '../components/auth';
import { Modal, toast, useDebounced, useFetch } from '../components/ui';

export default function Purchases() {
  const { branchId, branchName } = useAuth();
  const showBranch = !branchId;
  const cols = showBranch ? 8 : 7;
  const [from, setFrom] = useState(todayISO(-89));
  const [to, setTo] = useState(todayISO());
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const dq = useDebounced(q);
  const { data, reload } = useFetch<Purchase[]>(`/purchases${qs({ from, to, q: dq, status })}`);
  const [open, setOpen] = useState<number | null>(null);

  return (
    <>
      <div className="page-head">
        <h1>Phiếu nhập hàng <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>· {branchName}</span></h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/purchases/voice" className="btn">🎤 Nhập bằng giọng nói</Link>
          <Link to="/purchases/new" className="btn primary">+ Nhập hàng</Link>
        </div>
      </div>
      <div className="card">
        <div className="toolbar">
          <input className="input search" placeholder="Tìm mã phiếu, nhà cung cấp" value={q} onChange={(e) => setQ(e.target.value)} />
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="muted">→</span>
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Mọi trạng thái</option>
            <option value="completed">Hoàn thành</option>
            <option value="cancelled">Đã hủy</option>
          </select>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Mã phiếu</th><th>Thời gian</th>{showBranch && <th>Chi nhánh</th>}<th>Nhà cung cấp</th>
                <th className="r">Tổng tiền</th><th className="r">Đã trả</th><th className="r">Còn nợ</th><th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {data?.length === 0 && <tr><td colSpan={cols} className="empty">Chưa có phiếu nhập</td></tr>}
              {data?.map((p) => {
                const cancelled = p.status === 'cancelled';
                return (
                  <Fragment key={p.id}>
                    <tr
                      className={`clickable ${open === p.id ? 'selected' : ''}`}
                      style={cancelled ? { opacity: 0.6 } : undefined}
                      onClick={() => setOpen(open === p.id ? null : p.id)}
                    >
                      <td className="bold card-title" style={{ color: 'var(--accent)', textDecoration: cancelled ? 'line-through' : undefined }}>{p.code}</td>
                      <td>{fmtDateTime(p.created_at)}</td>
                      {showBranch && <td className="nowrap">{p.branch_name}</td>}
                      <td>{p.supplier_name || '—'}</td>
                      <td className="r bold">{money(p.total)}</td>
                      <td className="r">{money(p.paid)}</td>
                      <td className="r">{!cancelled && p.total - p.paid > 0 ? <span className="badge red">{money(p.total - p.paid)}</span> : '0'}</td>
                      <td>{cancelled ? <span className="badge red">Đã hủy</span> : <span className="badge green">Hoàn thành</span>}</td>
                    </tr>
                    {open === p.id && (
                      <tr><td colSpan={cols} className="detail"><PurchaseDetail id={p.id} onChanged={reload} /></td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function PurchaseDetail({ id, onChanged }: { id: number; onChanged: () => void }) {
  const { data: p, reload } = useFetch<Purchase>(`/purchases/${id}`);
  const [cancelling, setCancelling] = useState(false);
  if (!p) return <div className="muted">Đang tải...</div>;
  const cancelled = p.status === 'cancelled';

  return (
    <>
      {cancelled && (
        <div className="alert" style={{ marginBottom: 10 }}>
          Phiếu đã hủy lúc {fmtDateTime(p.cancelled_at)}{p.cancelled_by_name ? ` bởi ${p.cancelled_by_name}` : ''}.
          {p.cancel_reason && <> Lý do: <b>{p.cancel_reason}</b>.</>} Hàng của phiếu đã được rút khỏi kho.
        </div>
      )}
      <table className="table" style={{ background: '#fff' }}>
        <thead><tr><th>Mã hàng</th><th>Tên hàng</th><th className="r">Số lượng</th><th className="r">Giá nhập</th><th className="r">Thành tiền</th></tr></thead>
        <tbody>
          {p.items?.map((it) => (
            <tr key={it.id}>
              <td>{it.product_code}</td>
              <td>{it.product_name}</td>
              <td className="r">{qty(it.quantity)} {it.unit_name}</td>
              <td className="r">{money(it.unit_cost)}</td>
              <td className="r bold">{money(it.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.note && <div className="muted" style={{ marginTop: 8 }}>Ghi chú: {p.note}</div>}
      {!cancelled && (
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          {p.updated_at && <span className="small muted" style={{ marginRight: 'auto' }}>Đã sửa lúc {fmtDateTime(p.updated_at)}{p.updated_by_name ? ` bởi ${p.updated_by_name}` : ''}</span>}
          {p.items_editable ? (
            <button className="btn danger" onClick={() => setCancelling(true)}>Hủy phiếu</button>
          ) : (
            <span className="small muted">Hàng của phiếu đã được bán nên không hủy được</span>
          )}
          <Link to={`/purchases/${p.id}/edit`} className="btn primary">✎ Sửa phiếu</Link>
        </div>
      )}
      {cancelled && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
          <button
            className="btn danger"
            onClick={async () => {
              if (!confirm(`Xóa hẳn phiếu nhập ${p.code}? Phiếu sẽ biến mất khỏi danh sách. Không hoàn tác được.`)) return;
              try {
                await api.del(`/purchases/${p.id}`);
                toast('Đã xóa phiếu nhập');
                onChanged();
              } catch (e) {
                toast((e as Error).message, true);
              }
            }}
          >
            🗑 Xóa hẳn phiếu nhập
          </button>
        </div>
      )}
      {cancelling && (
        <CancelPurchaseModal
          purchase={p}
          onClose={() => setCancelling(false)}
          onDone={() => { setCancelling(false); reload(); onChanged(); }}
        />
      )}
    </>
  );
}

function CancelPurchaseModal({ purchase, onClose, onDone }: { purchase: Purchase; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/purchases/${purchase.id}/cancel`, { reason });
      toast(`Đã hủy phiếu nhập ${purchase.code}`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={`Hủy phiếu nhập ${purchase.code}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Không hủy</button>
          <button className="btn primary" style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }} disabled={busy} onClick={confirm}>
            {busy ? 'Đang hủy...' : 'Xác nhận hủy phiếu'}
          </button>
        </>
      }
    >
      {error && <div className="alert">{error}</div>}
      <p style={{ marginTop: 0, lineHeight: 1.6 }}>
        Toàn bộ hàng của phiếu ({purchase.items?.length || 0} dòng, tổng <b>{money(purchase.total)}</b>) sẽ được <b>rút khỏi kho</b>.
        Phiếu vẫn được giữ lại với trạng thái <b>Đã hủy</b> để tra cứu, và không còn tính vào công nợ nhà cung cấp.
        <br />Thao tác này <b>không hoàn tác được</b>.
      </p>
      <div className="field">
        <label>Lý do hủy (không bắt buộc)</label>
        <textarea className="input" rows={3} autoFocus placeholder="VD: Nhập nhầm, nhà cung cấp giao sai hàng..." value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
}
