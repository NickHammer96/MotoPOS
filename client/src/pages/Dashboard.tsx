import { Link } from 'react-router-dom';
import { fmtDate, fmtDateTime, money, qty, todayISO } from '../api';
import { useAuth } from '../components/auth';
import { BarChart, useFetch } from '../components/ui';

interface DashboardData {
  today: { invoices: number; revenue: number; profit: number };
  yesterday: { invoices: number; revenue: number; profit: number };
  last7: { date: string; revenue: number; profit: number }[];
  topProducts: { id: number; name: string; qty: number; base_unit: string; revenue: number }[];
  stock: { items: number; quantity: number; value: number };
  lowStock: { id: number; name: string; part_no: string | null; location: string | null; base_unit: string; min_stock: number; stock: number; branch_name: string }[];
  recent: { id: number; code: string; total: number; created_at: string; status: string; customer_name: string | null; branch_name: string }[];
  byBranch: { id: number; name: string; today_revenue: number; today_invoices: number; revenue_30d: number; profit_30d: number }[];
}

function Change({ now, prev }: { now: number; prev: number }) {
  if (!prev) return <span className="muted">Hôm qua: 0</span>;
  const pct = ((now - prev) / prev) * 100;
  return (
    <span className={pct >= 0 ? 'up' : 'down'}>
      {pct >= 0 ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}% so với hôm qua
    </span>
  );
}

export default function Dashboard() {
  const { branchId, branchName, setBranch } = useAuth();
  const all = !branchId;
  const { data, error } = useFetch<DashboardData>('/dashboard');
  if (error) return <div className="alert">{error}</div>;
  if (!data) return <div className="muted">Đang tải...</div>;
  const { today, yesterday } = data;

  return (
    <>
      <div className="page-head">
        <h1>Tổng quan <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>· {branchName}</span></h1>
        <span className="muted">Hôm nay {fmtDate(todayISO())}</span>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="card kpi">
          <div className="kpi-icon" style={{ background: '#fff7ed' }}>💰</div>
          <div>
            <div className="kpi-label">Doanh thu hôm nay</div>
            <div className="kpi-value">{money(today.revenue)}</div>
            <div className="kpi-sub"><Change now={today.revenue} prev={yesterday.revenue} /></div>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-icon" style={{ background: '#eff6ff' }}>🧾</div>
          <div>
            <div className="kpi-label">Hóa đơn hôm nay</div>
            <div className="kpi-value">{today.invoices}</div>
            <div className="kpi-sub muted">Hôm qua: {yesterday.invoices}</div>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-icon" style={{ background: '#fefce8' }}>📈</div>
          <div>
            <div className="kpi-label">Lợi nhuận gộp hôm nay</div>
            <div className="kpi-value">{money(today.profit)}</div>
            <div className="kpi-sub"><Change now={today.profit} prev={yesterday.profit} /></div>
          </div>
        </div>
        <div className="card kpi">
          <div className="kpi-icon" style={{ background: '#fef2f2' }}>📦</div>
          <div>
            <div className="kpi-label">Giá trị tồn kho</div>
            <div className="kpi-value">{money(data.stock.value)}</div>
            <div className="kpi-sub muted">{data.stock.items} mặt hàng còn tồn · {data.lowStock.length} sắp hết hàng</div>
          </div>
        </div>
      </div>

      {all && data.byBranch.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>So sánh chi nhánh</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Chi nhánh</th><th className="r">Doanh thu hôm nay</th><th className="r">HĐ hôm nay</th><th className="r">Doanh thu 30 ngày</th><th className="r">Lợi nhuận 30 ngày</th><th /></tr>
              </thead>
              <tbody>
                {data.byBranch.map((b) => (
                  <tr key={b.id}>
                    <td className="bold">🏪 {b.name}</td>
                    <td className="r bold">{money(b.today_revenue)}</td>
                    <td className="r">{b.today_invoices}</td>
                    <td className="r">{money(b.revenue_30d)}</td>
                    <td className="r up">{money(b.profit_30d)}</td>
                    <td className="r"><button className="btn sm" onClick={() => setBranch(String(b.id))}>Xem chi tiết</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid grid-main" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2>
            Doanh thu 7 ngày gần nhất
            <span className="legend">
              <span><i style={{ background: 'var(--brand)' }} />Doanh thu</span>
              <span><i style={{ background: '#93c5fd' }} />Lợi nhuận</span>
            </span>
          </h2>
          <BarChart
            labels={data.last7.map((d) => d.date.slice(8, 10) + '/' + d.date.slice(5, 7))}
            series={[
              { name: 'Doanh thu', values: data.last7.map((d) => d.revenue) },
              { name: 'Lợi nhuận', values: data.last7.map((d) => d.profit), alt: true },
            ]}
          />
        </div>
        <div className="card">
          <h2>Top hàng bán chạy (30 ngày)</h2>
          <div className="list">
            {data.topProducts.length === 0 && <div className="muted">Chưa có dữ liệu</div>}
            {data.topProducts.map((p, i) => (
              <div className="list-item" key={p.id}>
                <div>
                  <div className="bold">{i + 1}. {p.name}</div>
                  <div className="small muted">{qty(p.qty)} {p.base_unit}</div>
                </div>
                <div className="bold nowrap">{money(p.revenue)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <div className="card">
          <h2>
            Sắp hết hàng
            <Link to="/purchases/new" className="small" style={{ color: 'var(--accent)' }}>+ Nhập hàng</Link>
          </h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Hàng hóa</th><th>Vị trí</th><th className="r">Tồn kho</th><th className="r">Định mức tối thiểu</th></tr></thead>
              <tbody>
                {data.lowStock.length === 0 && <tr><td colSpan={4} className="empty">Tồn kho đủ 👍</td></tr>}
                {data.lowStock.map((p) => (
                  <tr key={p.id}>
                    <td className="card-title">{p.name}<div className="small muted">{[p.part_no, all ? p.branch_name : null].filter(Boolean).join(' · ')}</div></td>
                    <td>{p.location || '—'}</td>
                    <td className="r"><span className={`badge ${p.stock === 0 ? 'red' : 'yellow'}`}>{qty(p.stock)} {p.base_unit}</span></td>
                    <td className="r muted">{qty(p.min_stock)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card">
        <h2>
          Hoạt động gần đây
          <Link to="/invoices" className="small" style={{ color: 'var(--accent)' }}>Xem hóa đơn</Link>
        </h2>
        <div className="list">
          {data.recent.map((r) => (
            <div className="list-item" key={r.id}>
              <div>
                <span className="bold">{r.customer_name || 'Khách lẻ'}</span> vừa mua hóa đơn{' '}
                <span style={{ color: 'var(--accent)' }}>{r.code}</span>
                {r.status === 'cancelled' && <span className="badge red" style={{ marginLeft: 6 }}>Đã hủy</span>}
                <div className="small muted">{fmtDateTime(r.created_at)}{all && ` · ${r.branch_name}`}</div>
              </div>
              <div className="bold">{money(r.total)}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
