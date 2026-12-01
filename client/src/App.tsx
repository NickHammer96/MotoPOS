import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AdminOnly, AuthGate, BranchSwitcher, RequireBranch, useAuth, UserMenu } from './components/auth';
import { Logo } from './components/Logo';
import { ToastHost, useResponsiveTables } from './components/ui';
import Customers from './pages/Customers';
import Dashboard from './pages/Dashboard';
import Invoices from './pages/Invoices';
import POS from './pages/POS';
import Products from './pages/Products';
import PurchaseForm from './pages/PurchaseForm';
import Purchases from './pages/Purchases';
import Reports from './pages/Reports';
import Settings, { StaffPage } from './pages/Settings';
import Suppliers from './pages/Suppliers';
import VoicePurchase from './pages/VoicePurchase';

function Layout() {
  const { isAdmin, branchId } = useAuth();
  const links: [string, string, boolean][] = [
    ['/quan-ly', 'Tổng quan', true],
    ['/products', 'Hàng hóa', false],
    ['/purchases', 'Nhập hàng', true],
    ['/invoices', 'Hóa đơn', false],
    ['/customers', 'Khách hàng', false],
    ['/suppliers', 'Nhà cung cấp', true],
    ['/reports', 'Báo cáo', true],
    ['/staff', 'Nhân viên', true],
    ['/settings', 'Thiết lập', true],
  ];
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setMenuOpen(false), [location.pathname]);
  const mainRef = useRef<HTMLElement>(null);
  useResponsiveTables(mainRef);

  return (
    <>
      <header className="topbar layout-topbar">
        <button className="menu-toggle" aria-label="Mở menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          {menuOpen ? '✕' : '☰'}
        </button>
        <Logo to={isAdmin ? '/quan-ly' : '/products'} />
        <nav className={`nav ${menuOpen ? 'open' : ''}`}>
          {links
            .filter(([, , adminOnly]) => isAdmin || !adminOnly)
            .map(([to, label]) => (
              <NavLink key={to} to={to}>
                {label}
              </NavLink>
            ))}
        </nav>
        <BranchSwitcher />
        <Link to="/pos" className="pos-btn" title="Bán hàng">🛒<span className="hide-mobile"> Bán hàng</span></Link>
        <UserMenu />
      </header>
      {/* key theo chi nhánh: đổi chi nhánh thì các trang tải lại dữ liệu */}
      {menuOpen && <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />}
      <main className="page" key={branchId ?? 'all'} ref={mainRef}>
        <Outlet />
      </main>
    </>
  );
}

const admin = (el: JSX.Element) => <AdminOnly>{el}</AdminOnly>;

/** Màn hình bán hàng: luôn gắn với 1 chi nhánh; đổi chi nhánh thì làm mới giỏ hàng */
function POSPage() {
  const { branchId, branches, setBranch } = useAuth();
  const active = branches.filter((b) => b.active);
  const only = !branchId && active.length === 1 ? active[0].id : null;
  useEffect(() => {
    if (only) setBranch(String(only));
  }, [only, setBranch]);
  if (!branchId) {
    if (only) return null;
    return (
      <div className="pos">
        <header className="topbar">
          <Link to="/quan-ly" className="pos-btn" style={{ background: 'rgba(255,255,255,.15)', color: '#fff' }}>← Quản lý</Link>
        </header>
        <RequireBranch action="bán hàng">{null}</RequireBranch>
      </div>
    );
  }
  return <POS key={branchId} />;
}

export default function App() {
  return (
    <>
      <AuthGate>
        <Routes>
          <Route element={<Layout />}>
            <Route path="quan-ly" element={admin(<Dashboard />)} />
            <Route path="products" element={<Products />} />
            <Route path="purchases" element={admin(<Purchases />)} />
            <Route path="purchases/new" element={admin(<RequireBranch action="nhập hàng"><PurchaseForm /></RequireBranch>)} />
            <Route path="purchases/voice" element={admin(<RequireBranch action="nhập hàng"><VoicePurchase /></RequireBranch>)} />
            <Route path="purchases/:id/edit" element={admin(<PurchaseForm />)} />
            <Route path="invoices" element={<Invoices />} />
            <Route path="customers" element={<Customers />} />
            <Route path="suppliers" element={admin(<Suppliers />)} />
            <Route path="reports" element={admin(<Reports />)} />
            <Route path="settings" element={admin(<Settings />)} />
            <Route path="staff" element={admin(<StaffPage />)} />
          </Route>
          {/* Đăng nhập xong vào thẳng trang Bán hàng; quản lý khi bấm "Quản lý" */}
          <Route index element={<POSPage />} />
          <Route path="pos" element={<POSPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthGate>
      <ToastHost />
    </>
  );
}
