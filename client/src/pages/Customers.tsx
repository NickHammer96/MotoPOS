import { useState } from 'react';
import { api, Customer, fmtDate, fmtDateTime, Invoice, money } from '../api';
import { useAuth } from '../components/auth';
import { Modal, toast, useDebounced, useFetch } from '../components/ui';

export default function Customers() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, reload } = useFetch<Customer[]>(`/customers${dq ? `?q=${encodeURIComponent(dq)}` : ''}`);
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const { isAdmin } = useAuth();
  const remove = async (c: Customer) => {
    if (!confirm(`Xóa khách hàng "${c.name}"?\nHóa đơn cũ của khách vẫn được giữ lại (ghi là Khách lẻ). Không hoàn tác được.`)) return;
    try {
      await api.del(`/customers/${c.id}`);
      toast('Đã xóa khách hàng');
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Khách hàng</h1>
        <button className="btn primary" onClick={() => setEditing('new')}>+ Thêm khách hàng</button>
      </div>
      <div className="card">
        <div className="toolbar">
          <input className="input search" placeholder="Tìm theo mã, tên, số điện thoại" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Mã KH</th><th>Tên khách hàng</th><th>Điện thoại</th><th>Địa chỉ</th><th>Ngày tạo</th><th className="r">Tổng bán</th><th /></tr></thead>
            <tbody>
              {data?.length === 0 && <tr><td colSpan={7} className="empty">Chưa có khách hàng</td></tr>}
              {data?.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => setViewing(c.id)}>
                  <td className="mobile-hide">{c.code}</td>
                  <td className="bold card-title">{c.name}</td>
                  <td>{c.phone || '—'}</td>
                  <td>{c.address || '—'}</td>
                  <td>{fmtDate(c.created_at)}</td>
                  <td className="r bold">{money(c.total_spent)}</td>
                  <td className="r nowrap">
                    <button className="btn sm" onClick={(e) => { e.stopPropagation(); setEditing(c); }}>Sửa</button>
                    {isAdmin && <button className="btn sm danger" style={{ marginLeft: 6 }} onClick={(e) => { e.stopPropagation(); remove(c); }}>Xóa</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing && (
        <PartyForm
          title={editing === 'new' ? 'Thêm khách hàng' : 'Cập nhật khách hàng'}
          initial={editing === 'new' ? {} : editing}
          fields={[['name', 'Tên khách hàng *'], ['phone', 'Số điện thoại'], ['address', 'Địa chỉ'], ['note', 'Ghi chú']]}
          onClose={() => setEditing(null)}
          onSave={async (v) => {
            if (editing === 'new') await api.post('/customers', v);
            else await api.put(`/customers/${editing.id}`, v);
            toast('Đã lưu khách hàng');
            setEditing(null);
            reload();
          }}
        />
      )}
      {viewing && <CustomerHistory id={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function CustomerHistory({ id, onClose }: { id: number; onClose: () => void }) {
  const { data } = useFetch<Customer & { invoices: Invoice[] }>(`/customers/${id}`);
  return (
    <Modal title={data ? `${data.name} – Lịch sử mua hàng` : 'Đang tải...'} onClose={onClose} wide>
      {data && (
        <>
          <div className="detail-grid">
            <div><span>Mã KH</span>{data.code}</div>
            <div><span>Điện thoại</span>{data.phone || '—'}</div>
            <div><span>Địa chỉ</span>{data.address || '—'}</div>
            <div><span>Tổng bán</span><b>{money(data.total_spent)}</b></div>
          </div>
          <table className="table">
            <thead><tr><th>Mã hóa đơn</th><th>Thời gian</th><th>Chi nhánh</th><th className="r">Tổng tiền</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {data.invoices.length === 0 && <tr><td colSpan={5} className="empty">Chưa mua hàng</td></tr>}
              {data.invoices.map((i) => (
                <tr key={i.id}>
                  <td>{i.code}</td>
                  <td>{fmtDateTime(i.created_at)}</td>
                  <td>{i.branch_name}</td>
                  <td className="r">{money(i.total)}</td>
                  <td>{i.status === 'completed' ? <span className="badge green">Hoàn thành</span> : <span className="badge red">Đã hủy</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Modal>
  );
}

/** Form dùng chung cho khách hàng / nhà cung cấp */
export function PartyForm(props: {
  title: string;
  initial: object;
  fields: [string, string][];
  onClose: () => void;
  onSave: (v: Record<string, string>) => Promise<void>;
}) {
  const [v, setV] = useState<Record<string, string>>(
    Object.fromEntries(props.fields.map(([k]) => [k, String((props.initial as Record<string, unknown>)[k] ?? '')]))
  );
  const [error, setError] = useState('');
  const save = async () => {
    try {
      await props.onSave(v);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal
      title={props.title}
      onClose={props.onClose}
      footer={<><button className="btn" onClick={props.onClose}>Bỏ qua</button><button className="btn primary" onClick={save}>Lưu</button></>}
    >
      {error && <div className="alert">{error}</div>}
      <div className="form-grid">
        {props.fields.map(([k, label], i) => (
          <div className="field" key={k}>
            <label>{label}</label>
            <input className="input" autoFocus={i === 0} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          </div>
        ))}
      </div>
    </Modal>
  );
}
