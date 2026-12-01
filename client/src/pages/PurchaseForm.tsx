import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDateTime, money, Product, Purchase, Supplier } from '../api';
import { useAuth } from '../components/auth';
import { Autocomplete, toast, useFetch } from '../components/ui';

interface Line {
  key: string;
  product: Product;
  unit_name: string;
  quantity: number;
  unit_cost: number;
}

/** Tạo phiếu nhập mới (/purchases/new) hoặc sửa phiếu đã có (/purchases/:id/edit) */
export default function PurchaseForm() {
  const { id } = useParams();
  const editId = id ? Number(id) : null;
  const { branchId, branchName } = useAuth();
  const nav = useNavigate();
  const { data: suppliers } = useFetch<Supplier[]>('/suppliers');
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [paid, setPaid] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // Chế độ sửa
  const [original, setOriginal] = useState<Purchase | null>(null);
  const [loading, setLoading] = useState(!!editId);
  const itemsLocked = !!original && !original.items_editable;
  const purchaseBranch = original ? original.branch_id : branchId;

  useEffect(() => {
    if (!editId) return;
    (async () => {
      try {
        const p = await api.get<Purchase>(`/purchases/${editId}`);
        const products = await Promise.all((p.items || []).map((it) => api.get<Product>(`/products/${it.product_id}`)));
        setOriginal(p);
        setSupplierId(p.supplier_id ? String(p.supplier_id) : '');
        setPaid(p.paid);
        setNote(p.note || '');
        setLines(
          (p.items || []).map((it, i) => ({
            key: `${it.id}`,
            product: products[i],
            unit_name: it.unit_name,
            quantity: it.quantity,
            unit_cost: it.unit_cost,
          }))
        );
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [editId]);

  const total = lines.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const factorOf = (p: Product, unit: string) => (unit === p.base_unit ? 1 : p.units.find((u) => u.unit_name === unit)?.factor || 1);

  const add = (p: Product) =>
    setLines((ls) => [
      ...ls,
      { key: `${p.id}-${Date.now()}`, product: p, unit_name: p.base_unit, quantity: 1, unit_cost: Math.round(p.cost_price) },
    ]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const body = {
        branch_id: purchaseBranch,
        supplier_id: supplierId ? Number(supplierId) : null,
        paid: paid ?? total,
        note,
        // Hàng đã bán → không gửi danh sách hàng, chỉ sửa thông tin chung
        items: itemsLocked
          ? undefined
          : lines.map((l) => ({
              product_id: l.product.id, unit_name: l.unit_name, quantity: l.quantity, unit_cost: l.unit_cost,
            })),
      };
      if (editId) {
        const p = await api.put<Purchase>(`/purchases/${editId}`, body);
        toast(`Đã cập nhật phiếu nhập ${p.code}`);
      } else {
        const p = await api.post<Purchase>('/purchases', body);
        toast(`Đã tạo phiếu nhập ${p.code}`);
      }
      nav('/purchases');
    } catch (e) {
      setError((e as Error).message);
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="muted">Đang tải phiếu nhập...</div>;
  if (editId && !original) return <div className="alert">{error || 'Không tìm thấy phiếu nhập'}</div>;
  if (original?.status === 'cancelled') {
    return (
      <div className="card" style={{ maxWidth: 640 }}>
        <div className="alert">Phiếu nhập {original.code} đã bị hủy nên không sửa được.</div>
        <Link to="/purchases" className="btn">← Quay lại danh sách phiếu nhập</Link>
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>
          {original ? `Sửa phiếu nhập ${original.code}` : 'Nhập hàng'}{' '}
          <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>· {original?.branch_name || branchName}</span>
        </h1>
        {original && <Link to="/purchases" className="btn">← Quay lại</Link>}
        {!original && <Link to="/purchases/voice" className="btn">🎤 Nhập bằng giọng nói</Link>}
      </div>

      {original && (
        <div className={`alert ${itemsLocked ? '' : 'ok'}`} style={itemsLocked ? { background: 'var(--warn-soft)', color: 'var(--warn)' } : undefined}>
          {itemsLocked
            ? 'Hàng của phiếu này đã được bán nên không sửa được danh sách hàng (để giữ đúng tồn kho và giá vốn). Bạn vẫn sửa được nhà cung cấp, số tiền đã trả và ghi chú.'
            : `Phiếu tạo lúc ${fmtDateTime(original.created_at)}. Hàng của phiếu chưa bán nên sửa được toàn bộ; khi lưu, tồn kho sẽ được cập nhật theo phiếu mới.`}
          {original.updated_at && <div className="small" style={{ marginTop: 4 }}>Sửa lần cuối: {fmtDateTime(original.updated_at)}{original.updated_by_name ? ` bởi ${original.updated_by_name}` : ''}</div>}
        </div>
      )}

      <div className="grid grid-main">
        <div className="card">
          {!itemsLocked && (
            <Autocomplete<Product>
              placeholder="Tìm phụ tùng để thêm vào phiếu nhập (tên, mã phụ tùng, dòng xe)..."
              fetchUrl={(q) => `/products?q=${encodeURIComponent(q)}`}
              onSelect={add}
              filter={(p) => !p.is_service && (!purchaseBranch || p.branch_id === purchaseBranch)}
              renderItem={(p) => (
                <>
                  <div><div className="bold">{p.name}</div><div className="small muted">{p.part_no || p.code} · Tồn: {p.stock} {p.base_unit}</div></div>
                  <span className="muted">Giá vốn {money(p.cost_price)}</span>
                </>
              )}
            />
          )}
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr><th>Hàng hóa</th><th>Đơn vị</th><th className="r">SL</th><th className="r">Giá nhập (₫)</th><th className="r">Thành tiền</th><th /></tr>
              </thead>
              <tbody>
                {lines.length === 0 && <tr><td colSpan={6} className="empty">Chưa có hàng hóa. Tìm và chọn ở ô phía trên.</td></tr>}
                {lines.map((l) => (
                  <tr key={l.key}>
                    <td className="card-title"><div className="bold">{l.product.name}</div><div className="small muted">{l.product.part_no || l.product.code}</div></td>
                    <td>
                      <select
                        className="select"
                        disabled={itemsLocked}
                        value={l.unit_name}
                        onChange={(e) => {
                          const oldF = factorOf(l.product, l.unit_name);
                          const newF = factorOf(l.product, e.target.value);
                          update(l.key, { unit_name: e.target.value, unit_cost: Math.round((l.unit_cost / oldF) * newF) });
                        }}
                      >
                        <option value={l.product.base_unit}>{l.product.base_unit}</option>
                        {l.product.units.map((u) => <option key={u.unit_name} value={u.unit_name}>{u.unit_name} ({u.factor})</option>)}
                      </select>
                    </td>
                    <td className="r"><input className="input sm num" style={{ width: 80 }} type="number" min={1} disabled={itemsLocked} value={l.quantity} onChange={(e) => update(l.key, { quantity: Number(e.target.value) || 0 })} /></td>
                    <td className="r"><input className="input sm num" style={{ width: 110 }} type="number" min={0} disabled={itemsLocked} value={l.unit_cost} onChange={(e) => update(l.key, { unit_cost: Number(e.target.value) || 0 })} /></td>
                    <td className="r bold">{money(l.quantity * l.unit_cost)}</td>
                    <td>{!itemsLocked && <button className="icon-btn" title="Bỏ dòng này" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>✕</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card" style={{ alignSelf: 'start' }}>
          {error && <div className="alert">{error}</div>}
          <div className="field" style={{ marginBottom: 12 }}>
            <label>Nhà cung cấp</label>
            <select className="select" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">— Chọn nhà cung cấp —</option>
              {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="pos-row total"><span>Tổng tiền hàng</span><span className="v">{money(total)}</span></div>
          <div className="pos-row">
            <span>Tiền trả NCC (₫)</span>
            <input className="input num" type="number" min={0} value={paid ?? total} onChange={(e) => setPaid(Number(e.target.value) || 0)} />
          </div>
          <div className="pos-row"><span>Tính vào công nợ</span><b>{money(Math.max(0, total - (paid ?? total)))}</b></div>
          <div className="field" style={{ marginTop: 8 }}>
            <label>Ghi chú</label>
            <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <button className="btn primary lg" style={{ width: '100%', justifyContent: 'center', marginTop: 12 }} disabled={saving || lines.length === 0} onClick={save}>
            {saving ? 'Đang lưu...' : original ? 'Lưu thay đổi' : 'Hoàn thành nhập hàng'}
          </button>
        </div>
      </div>
    </>
  );
}
