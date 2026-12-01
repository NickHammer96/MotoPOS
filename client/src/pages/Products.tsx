import { Fragment, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, Category, fmtDate, money, Product, ProductUnit, qs, qty } from '../api';
import { useAuth } from '../components/auth';
import { Modal, toast, useDebounced, useFetch } from '../components/ui';

const FILTERS: [string, string][] = [
  ['', 'Tất cả'],
  ['instock', 'Còn hàng'],
  ['low', 'Sắp hết hàng'],
  ['outofstock', 'Hết hàng'],
  ['service', 'Dịch vụ'],
];

export default function Products() {
  const { isAdmin, branchId, branchName } = useAuth();
  const showBranch = isAdmin && !branchId;
  const cols = 7 + (isAdmin ? 1 : 0) + (showBranch ? 1 : 0);
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') || '';
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const dq = useDebounced(q);
  const { data: products, reload } = useFetch<Product[]>(`/products${qs({ q: dq, category_id: categoryId, filter, brand })}`);
  const { data: categories, reload: reloadCats } = useFetch<Category[]>('/categories');
  const { data: brands, reload: reloadBrands } = useFetch<string[]>('/brands');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);

  const totalValue = (products || []).reduce((s, p) => s + (p.stock_value || 0), 0);

  return (
    <>
      <div className="page-head">
        <h1>Hàng hóa <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>· {branchName}</span></h1>
        {isAdmin && <button className="btn primary" onClick={() => setEditing('new')}>+ Thêm hàng hóa</button>}
      </div>

      <div className="card">
        <div className="toolbar">
          <input
            className="input search"
            placeholder="Tìm theo tên, mã phụ tùng, hãng, dòng xe... (VD: má phanh vision)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Tất cả nhóm hàng</option>
            {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="select" value={brand} onChange={(e) => setBrand(e.target.value)}>
            <option value="">Tất cả hãng</option>
            {brands?.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <div className="tabs">
            {FILTERS.map(([v, label]) => (
              <button key={v} className={filter === v ? 'active' : ''} onClick={() => setParams(v ? { filter: v } : {})}>{label}</button>
            ))}
          </div>
          <span className="muted" style={{ marginLeft: 'auto' }}>
            {products?.length ?? 0} mặt hàng{isAdmin && <> · Giá trị tồn: <b>{money(totalValue)}</b></>}
          </span>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Mã hàng</th>
                <th>Tên hàng</th>
                {showBranch && <th>Chi nhánh</th>}
                <th>Dòng xe</th>
                <th>Vị trí</th>
                <th>ĐVT</th>
                <th className="r">Giá bán</th>
                {isAdmin && <th className="r">Giá vốn</th>}
                <th className="r">Tồn kho</th>
              </tr>
            </thead>
            <tbody>
              {products?.length === 0 && <tr><td colSpan={cols} className="empty">Không có hàng hóa phù hợp</td></tr>}
              {products?.map((p) => (
                <Fragment key={p.id}>
                  <tr className={`clickable ${expanded === p.id ? 'selected' : ''}`} onClick={() => setExpanded(expanded === p.id ? null : p.id)}>
                    <td className="nowrap mobile-hide">{p.code}</td>
                    <td className="card-title">
                      <div className="bold">{p.name}</div>
                      <div className="small muted">
                        {[p.part_no, p.brand].filter(Boolean).join(' · ')}
                        {p.is_service ? <span className="badge blue" style={{ marginLeft: 6 }}>Dịch vụ</span> : null}
                      </div>
                    </td>
                    {showBranch && <td className="nowrap">{p.branch_name}</td>}
                    <td className="small">{p.compatible_models || '—'}</td>
                    <td className="mobile-hide">{p.location || '—'}</td>
                    <td className="mobile-hide">{p.base_unit}</td>
                    <td className="r">{money(p.sale_price)} <span className="small muted">/{p.base_unit}</span></td>
                    {isAdmin && <td className="r muted mobile-hide">{money(p.cost_price)}</td>}
                    <td className="r">
                      {p.is_service ? (
                        <span className="muted">—</span>
                      ) : (
                        <span className={p.stock <= p.min_stock ? 'badge ' + (p.stock === 0 ? 'red' : 'yellow') : 'bold'}>{qty(p.stock)}</span>
                      )}
                    </td>
                  </tr>
                  {expanded === p.id && (
                    <tr>
                      <td colSpan={cols} className="detail">
                        <ProductDetail id={p.id} onEdit={(full) => setEditing(full)} onDeleted={() => { setExpanded(null); reload(); }} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <ProductForm
          product={editing === 'new' ? null : editing}
          categories={categories || []}
          onCategoryCreated={reloadCats}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); reloadBrands(); }}
        />
      )}
    </>
  );
}

function ProductDetail({ id, onEdit, onDeleted }: { id: number; onEdit: (p: Product) => void; onDeleted: () => void }) {
  const { isAdmin } = useAuth();
  const { data: p } = useFetch<Product>(`/products/${id}`);
  if (!p) return <div className="muted">Đang tải...</div>;

  const remove = async () => {
    if (!confirm(`Ngừng kinh doanh "${p.name}"? Hàng hóa sẽ bị ẩn khỏi danh sách.`)) return;
    await api.del(`/products/${p.id}`);
    toast('Đã ngừng kinh doanh hàng hóa');
    onDeleted();
  };

  return (
    <>
      <div className="detail-grid">
        <div><span>Mã phụ tùng / OEM</span>{p.part_no || '—'}</div>
        <div><span>Hãng</span>{p.brand || '—'}</div>
        <div><span>Dòng xe lắp được</span>{p.compatible_models || '—'}</div>
        <div><span>Vị trí kệ</span>{p.location || '—'}</div>
        <div><span>Mã vạch</span>{p.barcode || '—'}</div>
        <div><span>Nhóm hàng</span>{p.category_name || '—'}</div>
        {!p.is_service && <div><span>Định mức tồn tối thiểu</span>{qty(p.min_stock)} {p.base_unit}</div>}
        <div>
          <span>Đơn vị quy đổi</span>
          {p.units.length === 0 ? '—' : p.units.map((u) => `1 ${u.unit_name} = ${u.factor} ${p.base_unit} (${money(u.sale_price)})`).join('; ')}
        </div>
        <div><span>Loại</span>{p.is_service ? 'Dịch vụ / tiền công (không quản lý tồn kho)' : 'Phụ tùng / hàng hóa'}</div>
      </div>
      {!p.is_service && (
        <>
          <div className="bold" style={{ marginBottom: 6 }}>Tồn kho theo đợt nhập</div>
          <table className="table" style={{ background: '#fff', marginBottom: 12 }}>
            <thead><tr><th>Phiếu nhập</th><th>Ngày nhập</th>{isAdmin && <th className="r">Giá vốn</th>}<th className="r">Tồn</th></tr></thead>
            <tbody>
              {p.batches?.length === 0 && <tr><td colSpan={4} className="empty">Chưa có tồn kho</td></tr>}
              {p.batches?.map((b) => (
                <tr key={b.id}>
                  <td>{b.lot_no}</td>
                  <td>{fmtDate(b.received_at)}</td>
                  {isAdmin && <td className="r">{money(b.cost_price)}</td>}
                  <td className="r bold">{qty(b.quantity)} {p.base_unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {isAdmin && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn danger" onClick={remove}>Ngừng kinh doanh</button>
        <button className="btn primary" onClick={() => onEdit(p)}>✎ Cập nhật</button>
      </div>}
    </>
  );
}

function ProductForm(props: {
  product: Product | null;
  categories: Category[];
  onCategoryCreated: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const p = props.product;
  const { branchId, branches } = useAuth();
  const [productBranch, setProductBranch] = useState<string>(p ? String(p.branch_id) : branchId ? String(branchId) : '');
  const [f, setF] = useState({
    code: p?.code || '',
    barcode: p?.barcode || '',
    name: p?.name || '',
    part_no: p?.part_no || '',
    brand: p?.brand || '',
    compatible_models: p?.compatible_models || '',
    location: p?.location || '',
    category_id: p?.category_id ? String(p.category_id) : '',
    base_unit: p?.base_unit || 'Cái',
    sale_price: p?.sale_price ?? 0,
    cost_price: p?.cost_price ?? 0,
    min_stock: p?.min_stock ?? 0,
    is_service: !!p?.is_service,
  });
  const [units, setUnits] = useState<ProductUnit[]>(p?.units.map((u) => ({ ...u })) || []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f, v: string | number | boolean) => setF((s) => ({ ...s, [k]: v }));

  const addCategory = async () => {
    const name = prompt('Tên nhóm hàng mới');
    if (!name) return;
    const c = await api.post<Category>('/categories', { name });
    props.onCategoryCreated();
    set('category_id', String(c.id));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      if (!p && !productBranch) throw new Error('Vui lòng chọn chi nhánh cho hàng hóa');
      const body = { ...f, units: f.is_service ? [] : units, branch_id: Number(productBranch) };
      if (p) await api.put(`/products/${p.id}`, body);
      else await api.post('/products', body);
      toast(p ? 'Đã cập nhật hàng hóa' : 'Đã thêm hàng hóa');
      props.onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={p ? `Cập nhật: ${p.name}` : 'Thêm hàng hóa'}
      onClose={props.onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={props.onClose}>Bỏ qua</button>
          <button className="btn primary" onClick={save} disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu'}</button>
        </>
      }
    >
      {error && <div className="alert">{error}</div>}
      <div className="form-grid">
        <div className="field full">
          <label>Chi nhánh *</label>
          {p || branchId ? (
            <div className="bold" style={{ padding: '6px 0' }}>🏪 {branches.find((b) => String(b.id) === productBranch)?.name}</div>
          ) : (
            <select className="select" value={productBranch} onChange={(e) => setProductBranch(e.target.value)}>
              <option value="">— Chọn cửa hàng sẽ bán mặt hàng này —</option>
              {branches.filter((b) => b.active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
        </div>
        <label className="check full">
          <input type="checkbox" checked={f.is_service} onChange={(e) => set('is_service', e.target.checked)} />
          Đây là dịch vụ / tiền công (VD: công thay nhớt, vá săm) – không cần nhập kho, không tính tồn
        </label>
        <div className="field full">
          <label>Tên hàng *</label>
          <input className="input" value={f.name} autoFocus placeholder={f.is_service ? 'VD: Công thay nhớt' : 'VD: Má phanh trước Vision'} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="field">
          <label>Mã hàng</label>
          <input className="input" value={f.code} disabled={!!p} placeholder="Tự động" onChange={(e) => set('code', e.target.value)} />
        </div>
        <div className="field">
          <label>Mã vạch</label>
          <input className="input" value={f.barcode} onChange={(e) => set('barcode', e.target.value)} />
        </div>
        {!f.is_service && (
          <>
            <div className="field">
              <label>Mã phụ tùng / mã OEM</label>
              <input className="input" value={f.part_no} placeholder="VD: 06455-KVB-951" onChange={(e) => set('part_no', e.target.value)} />
            </div>
            <div className="field">
              <label>Hãng</label>
              <input className="input" value={f.brand} list="brand-list" placeholder="VD: Honda, Yamaha, NGK" onChange={(e) => set('brand', e.target.value)} />
              <datalist id="brand-list">
                {['Honda', 'Yamaha', 'Suzuki', 'SYM', 'Piaggio', 'NGK', 'Denso', 'Castrol', 'Shell', 'Motul', 'IRC', 'Michelin', 'Casumina', 'GS', 'Đồng Nai'].map((b) => <option key={b} value={b} />)}
              </datalist>
            </div>
            <div className="field full">
              <label>Dòng xe lắp được</label>
              <input className="input" value={f.compatible_models} placeholder="VD: Wave Alpha, Wave RSX, Future (cách nhau bằng dấu phẩy)" onChange={(e) => set('compatible_models', e.target.value)} />
            </div>
            <div className="field">
              <label>Vị trí kệ</label>
              <input className="input" value={f.location} placeholder="VD: A1, Kệ 3 - Tầng 2" onChange={(e) => set('location', e.target.value)} />
            </div>
          </>
        )}
        <div className="field">
          <label>Nhóm hàng</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <select className="select" style={{ flex: 1 }} value={f.category_id} onChange={(e) => set('category_id', e.target.value)}>
              <option value="">— Chọn nhóm —</option>
              {props.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="btn" type="button" onClick={addCategory}>+</button>
          </div>
        </div>
        <div className="field">
          <label>Đơn vị cơ bản (nhỏ nhất) *</label>
          <input className="input" value={f.base_unit} placeholder="VD: Cái, Bộ, Chai, Lần" onChange={(e) => set('base_unit', e.target.value)} />
        </div>
        {!f.is_service && (
          <div className="field">
            <label>Tồn tối thiểu (cảnh báo)</label>
            <input className="input num" type="number" min={0} value={f.min_stock} onChange={(e) => set('min_stock', Number(e.target.value))} />
          </div>
        )}
        <div className="field">
          <label>Giá bán (₫) / {f.base_unit || 'đơn vị'}</label>
          <input className="input num" type="number" min={0} value={f.sale_price} onChange={(e) => set('sale_price', Number(e.target.value))} />
        </div>
        <div className="field">
          <label>{f.is_service ? 'Chi phí (₫) / lần – để 0 nếu không tính' : `Giá vốn (₫) / ${f.base_unit || 'đơn vị'}`}</label>
          <input className="input num" type="number" min={0} value={f.cost_price} onChange={(e) => set('cost_price', Number(e.target.value))} />
        </div>
      </div>

      {!f.is_service && (
        <div style={{ marginTop: 18 }}>
          <div className="bold" style={{ marginBottom: 6 }}>Đơn vị quy đổi</div>
          <table className="table">
            <thead><tr><th>Tên đơn vị</th><th className="r">Quy đổi ({f.base_unit})</th><th className="r">Giá bán (₫)</th><th></th></tr></thead>
            <tbody>
              {units.map((u, i) => (
                <tr key={i}>
                  <td><input className="input sm" placeholder="VD: Hộp, Thùng" value={u.unit_name} onChange={(e) => setUnits(units.map((x, j) => j === i ? { ...x, unit_name: e.target.value } : x))} /></td>
                  <td className="r"><input className="input sm num" type="number" min={2} value={u.factor} onChange={(e) => setUnits(units.map((x, j) => j === i ? { ...x, factor: Number(e.target.value) } : x))} /></td>
                  <td className="r"><input className="input sm num" type="number" min={0} value={u.sale_price} onChange={(e) => setUnits(units.map((x, j) => j === i ? { ...x, sale_price: Number(e.target.value) } : x))} /></td>
                  <td className="c"><button className="icon-btn" onClick={() => setUnits(units.filter((_, j) => j !== i))}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            className="btn sm"
            style={{ marginTop: 8 }}
            onClick={() => setUnits([...units, { unit_name: '', factor: 10, sale_price: f.sale_price * 10 }])}
          >
            + Thêm đơn vị
          </button>
        </div>
      )}
    </Modal>
  );
}
