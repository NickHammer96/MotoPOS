import { Fragment, useState } from 'react';
import { api, fmtDateTime, Invoice, money, PAYMENT_LABEL, qs, todayISO } from '../api';
import { useAuth } from '../components/auth';
import { toast, useDebounced, useFetch } from '../components/ui';
import { ReceiptBody } from './POS';

export default function Invoices() {
  const { isAdmin, branchId, branchName } = useAuth();
  const showBranch = isAdmin && !branchId;
  const cols = showBranch ? 10 : 9;
  const [from, setFrom] = useState(todayISO(-6));
  const [to, setTo] = useState(todayISO());
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const dq = useDebounced(q);
  const { data, reload } = useFetch<Invoice[]>(`/invoices${qs({ from, to, q: dq, status })}`);
  const [open, setOpen] = useState<number | null>(null);

  const done = (data || []).filter((i) => i.status === 'completed');
  const sum = done.reduce((s, i) => s + i.total, 0);

  return (
    <>
      <div className="page-head"><h1>Hóa đơn <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>· {branchName}</span></h1></div>
      <div className="card">
        <div className="toolbar">
          <input className="input search" placeholder="Tìm mã hóa đơn, tên/SĐT khách" value={q} onChange={(e) => setQ(e.target.value)} />
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="muted">→</span>
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Mọi trạng thái</option>
            <option value="completed">Hoàn thành</option>
            <option value="cancelled">Đã hủy</option>
          </select>
          <span className="muted" style={{ marginLeft: 'auto' }}>{done.length} hóa đơn · Tổng: <b>{money(sum)}</b></span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Mã hóa đơn</th><th>Thời gian</th>{showBranch && <th>Chi nhánh</th>}<th>Khách hàng</th><th>Người bán</th><th className="r">Tổng tiền hàng</th><th className="r">Giảm giá</th><th className="r">Khách trả</th><th>Thanh toán</th><th>Trạng thái</th></tr>
            </thead>
            <tbody>
              {data?.length === 0 && <tr><td colSpan={cols} className="empty">Không có hóa đơn</td></tr>}
              {data?.map((inv) => (
                <Fragment key={inv.id}>
                  <tr className={`clickable ${open === inv.id ? 'selected' : ''}`} onClick={() => setOpen(open === inv.id ? null : inv.id)}>
                    <td className="bold card-title" style={{ color: 'var(--accent)' }}>{inv.code}</td>
                    <td className="nowrap">{fmtDateTime(inv.created_at)}</td>
                    {showBranch && <td className="nowrap">{inv.branch_name}</td>}
                    <td>{inv.customer_name || <span className="muted">Khách lẻ</span>}</td>
                    <td>{inv.seller_name || <span className="muted">—</span>}</td>
                    <td className="r mobile-hide">{money(inv.subtotal)}</td>
                    <td className="r mobile-hide">{money(inv.discount)}</td>
                    <td className="r bold">{money(inv.total)}</td>
                    <td>{PAYMENT_LABEL[inv.payment_method] || inv.payment_method}</td>
                    <td>{inv.status === 'completed' ? <span className="badge green">Hoàn thành</span> : <span className="badge red">Đã hủy</span>}</td>
                  </tr>
                  {open === inv.id && (
                    <tr><td colSpan={cols} className="detail"><InvoiceDetail id={inv.id} onChanged={reload} /></td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function InvoiceDetail({ id, onChanged }: { id: number; onChanged: () => void }) {
  const { isAdmin } = useAuth();
  const { data: inv, reload } = useFetch<Invoice>(`/invoices/${id}`);
  if (!inv) return <div className="muted">Đang tải...</div>;

  const cancel = async () => {
    if (!confirm(`Hủy hóa đơn ${inv.code}? Hàng sẽ được trả lại kho theo đúng lô đã xuất.`)) return;
    try {
      await api.post(`/invoices/${inv.id}/cancel`);
      toast('Đã hủy hóa đơn');
      reload();
      onChanged();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const remove = async () => {
    if (!confirm(`Xóa hẳn hóa đơn ${inv.code}? Hóa đơn sẽ biến mất khỏi danh sách. Không hoàn tác được.`)) return;
    try {
      await api.del(`/invoices/${inv.id}`);
      toast('Đã xóa hóa đơn');
      onChanged();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  return (
    <div style={{ maxWidth: 760 }}>
      <ReceiptBody invoice={inv} />
      {inv.note && <div className="muted" style={{ marginTop: 6 }}>Ghi chú: {inv.note}</div>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
        {isAdmin && inv.status === 'completed' && <button className="btn danger" onClick={cancel}>Hủy hóa đơn</button>}
        {isAdmin && inv.status === 'cancelled' && <button className="btn danger" onClick={remove}>🗑 Xóa hẳn hóa đơn</button>}
      </div>
    </div>
  );
}
