import { useState } from 'react';
import { fmtDate, money, PAYMENT_LABEL, qs, qty, todayISO } from '../api';
import { useAuth } from '../components/auth';
import { BarChart, useFetch } from '../components/ui';

interface SalesReport {
  from: string;
  to: string;
  byDay: { date: string; invoices: number; subtotal: number; discount: number; revenue: number; cost: number; profit: number }[];
  byProduct: { id: number; code: string; name: string; base_unit: string; branch_name: string; qty: number; revenue: number; cost: number; profit: number }[];
  byPayment: { payment_method: string; invoices: number; revenue: number }[];
  byBranch: { id: number; name: string; invoices: number; revenue: number; cost: number; profit: number }[];
}

const PRESETS: [string, number][] = [['7 ngày', 6], ['30 ngày', 29], ['90 ngày', 89]];

export default function Reports() {
  const { branchId, branchName } = useAuth();
  const all = !branchId;
  const [from, setFrom] = useState(todayISO(-29));
  const [to, setTo] = useState(todayISO());
  const [tab, setTab] = useState<'day' | 'product' | 'branch'>(all ? 'branch' : 'day');
  const { data } = useFetch<SalesReport>(`/reports/sales${qs({ from, to })}`);

  const t = (data?.byDay || []).reduce(
    (s, d) => ({ invoices: s.invoices + d.invoices, revenue: s.revenue + d.revenue, cost: s.cost + d.cost, profit: s.profit + d.profit, discount: s.discount + d.discount }),
    { invoices: 0, revenue: 0, cost: 0, profit: 0, discount: 0 }
  );

  return (
    <>
      <div className="page-head">
        <h1>Báo cáo bán hàng <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>· {branchName}</span></h1>
        <div className="toolbar" style={{ margin: 0 }}>
          {PRESETS.map(([label, d]) => (
            <button key={label} className="btn sm" onClick={() => { setFrom(todayISO(-d)); setTo(todayISO()); }}>{label}</button>
          ))}
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="muted">→</span>
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="card"><div className="kpi-label">Doanh thu thuần</div><div className="kpi-value">{money(t.revenue)}</div></div>
        <div className="card"><div className="kpi-label">Giá vốn hàng bán</div><div className="kpi-value">{money(t.cost)}</div></div>
        <div className="card"><div className="kpi-label">Lợi nhuận gộp</div><div className="kpi-value up">{money(t.profit)}</div><div className="kpi-sub muted">Biên LN: {t.revenue ? ((t.profit / t.revenue) * 100).toFixed(1) : 0}%</div></div>
        <div className="card">
          <div className="kpi-label">Số hóa đơn</div><div className="kpi-value">{t.invoices}</div>
          <div className="kpi-sub muted">
            {data?.byPayment.map((p) => `${PAYMENT_LABEL[p.payment_method] || p.payment_method}: ${money(p.revenue)}`).join(' · ')}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>
          Doanh thu & lợi nhuận theo ngày
          <span className="legend"><span><i style={{ background: 'var(--brand)' }} />Doanh thu</span><span><i style={{ background: '#93c5fd' }} />Lợi nhuận</span></span>
        </h2>
        <BarChart
          labels={(data?.byDay || []).map((d) => d.date.slice(8, 10) + '/' + d.date.slice(5, 7))}
          series={[
            { name: 'Doanh thu', values: (data?.byDay || []).map((d) => d.revenue) },
            { name: 'Lợi nhuận', values: (data?.byDay || []).map((d) => d.profit), alt: true },
          ]}
        />
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="tabs">
            {all && <button className={tab === 'branch' ? 'active' : ''} onClick={() => setTab('branch')}>Theo chi nhánh</button>}
            <button className={tab === 'day' ? 'active' : ''} onClick={() => setTab('day')}>Theo ngày</button>
            <button className={tab === 'product' ? 'active' : ''} onClick={() => setTab('product')}>Theo hàng hóa</button>
          </div>
        </div>
        <div className="table-wrap">
          {tab === 'branch' ? (
            <table className="table">
              <thead><tr><th>Chi nhánh</th><th className="r">Số HĐ</th><th className="r">Doanh thu</th><th className="r">Giá vốn</th><th className="r">Lợi nhuận</th><th className="r">Tỷ trọng doanh thu</th></tr></thead>
              <tbody>
                {data?.byBranch.map((b) => (
                  <tr key={b.id}>
                    <td className="bold">🏪 {b.name}</td><td className="r">{b.invoices}</td><td className="r bold">{money(b.revenue)}</td>
                    <td className="r">{money(b.cost)}</td><td className="r up bold">{money(b.profit)}</td>
                    <td className="r">{t.revenue ? ((b.revenue / t.revenue) * 100).toFixed(1) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === 'day' ? (
            <table className="table">
              <thead><tr><th>Ngày</th><th className="r">Số HĐ</th><th className="r">Tiền hàng</th><th className="r">Giảm giá</th><th className="r">Doanh thu</th><th className="r">Giá vốn</th><th className="r">Lợi nhuận</th></tr></thead>
              <tbody>
                {data?.byDay.length === 0 && <tr><td colSpan={7} className="empty">Không có dữ liệu</td></tr>}
                {data?.byDay.map((d) => (
                  <tr key={d.date}>
                    <td>{fmtDate(d.date)}</td><td className="r">{d.invoices}</td><td className="r">{money(d.subtotal)}</td>
                    <td className="r">{money(d.discount)}</td><td className="r bold">{money(d.revenue)}</td>
                    <td className="r">{money(d.cost)}</td><td className="r up bold">{money(d.profit)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td>Tổng</td><td className="r">{t.invoices}</td><td className="r">{money(t.revenue + t.discount)}</td><td className="r">{money(t.discount)}</td><td className="r">{money(t.revenue)}</td><td className="r">{money(t.cost)}</td><td className="r">{money(t.profit)}</td></tr>
              </tfoot>
            </table>
          ) : (
            <table className="table">
              <thead><tr><th>Mã hàng</th><th>Tên hàng</th><th className="r">SL bán</th><th className="r">Doanh thu</th><th className="r">Giá vốn</th><th className="r">Lợi nhuận</th></tr></thead>
              <tbody>
                {data?.byProduct.length === 0 && <tr><td colSpan={6} className="empty">Không có dữ liệu</td></tr>}
                {data?.byProduct.map((p) => (
                  <tr key={p.id}>
                    <td>{p.code}</td><td className="bold">{p.name}{all && <div className="small muted">{p.branch_name}</div>}</td><td className="r">{qty(p.qty)} {p.base_unit}</td>
                    <td className="r">{money(p.revenue)}</td><td className="r">{money(p.cost)}</td><td className="r up bold">{money(p.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
