import { useState } from 'react';
import { api, money, Supplier } from '../api';
import { toast, useDebounced, useFetch } from '../components/ui';
import { PartyForm } from './Customers';

export default function Suppliers() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, reload } = useFetch<Supplier[]>(`/suppliers${dq ? `?q=${encodeURIComponent(dq)}` : ''}`);
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const remove = async (s: Supplier) => {
    if (!confirm(`Xóa nhà cung cấp "${s.name}"?\nPhiếu nhập cũ vẫn được giữ lại. Không hoàn tác được.`)) return;
    try {
      await api.del(`/suppliers/${s.id}`);
      toast('Đã xóa nhà cung cấp');
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Nhà cung cấp</h1>
        <button className="btn primary" onClick={() => setEditing('new')}>+ Thêm nhà cung cấp</button>
      </div>
      <div className="card">
        <div className="toolbar">
          <input className="input search" placeholder="Tìm theo mã, tên, số điện thoại" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Mã NCC</th><th>Tên nhà cung cấp</th><th>Điện thoại</th><th>Địa chỉ</th><th>Mã số thuế</th><th className="r">Tổng mua</th><th className="r">Nợ cần trả</th><th /></tr></thead>
            <tbody>
              {data?.length === 0 && <tr><td colSpan={8} className="empty">Chưa có nhà cung cấp</td></tr>}
              {data?.map((s) => (
                <tr key={s.id}>
                  <td className="mobile-hide">{s.code}</td>
                  <td className="bold card-title">{s.name}</td>
                  <td>{s.phone || '—'}</td>
                  <td>{s.address || '—'}</td>
                  <td>{s.tax_code || '—'}</td>
                  <td className="r">{money(s.total_purchased)}</td>
                  <td className="r">{(s.debt || 0) > 0 ? <span className="badge red">{money(s.debt)}</span> : '0'}</td>
                  <td className="r nowrap">
                    <button className="btn sm" onClick={() => setEditing(s)}>Sửa</button>
                    <button className="btn sm danger" style={{ marginLeft: 6 }} onClick={() => remove(s)}>Xóa</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing && (
        <PartyForm
          title={editing === 'new' ? 'Thêm nhà cung cấp' : 'Cập nhật nhà cung cấp'}
          initial={editing === 'new' ? {} : editing}
          fields={[['name', 'Tên nhà cung cấp *'], ['phone', 'Số điện thoại'], ['address', 'Địa chỉ'], ['tax_code', 'Mã số thuế']]}
          onClose={() => setEditing(null)}
          onSave={async (v) => {
            if (editing === 'new') await api.post('/suppliers', v);
            else await api.put(`/suppliers/${editing.id}`, v);
            toast('Đã lưu nhà cung cấp');
            setEditing(null);
            reload();
          }}
        />
      )}
    </>
  );
}
