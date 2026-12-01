import { createContext, FormEvent, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, Branch, setBranchHeader, User } from '../api';
import { isStrong } from '../passwordPolicy';
import { WheelIcon } from './Logo';
import { PasswordField } from './PasswordField';
import { Modal, toast } from './ui';

interface AuthState {
  user: User;
  isAdmin: boolean;
  logout: () => Promise<void>;
  /** Danh sách chi nhánh (chủ: tất cả; nhân viên: chi nhánh của mình) */
  branches: Branch[];
  /** Chi nhánh đang làm việc; null = chủ cửa hàng đang xem tất cả chi nhánh */
  branchId: number | null;
  branchName: string;
  setBranch: (v: string) => void;
  reloadBranches: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong AuthGate');
  return ctx;
}

interface Status {
  needsSetup: boolean;
  setupAllowed: boolean;
  user: User | null;
}

/** Chỉ hiển thị ứng dụng khi đã đăng nhập; nếu chưa thì hiện màn hình đăng nhập / thiết lập lần đầu */
export function AuthGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const refresh = useCallback(() => {
    api
      .get<Status>('/auth/status')
      .then((s) => (setStatus(s), setError('')))
      .catch((e) => setError(e.message));
  }, []);

  useEffect(refresh, [refresh]);
  useEffect(() => {
    const onUnauthorized = () => setStatus((s) => (s ? { ...s, user: null } : s));
    window.addEventListener('motopos:unauthorized', onUnauthorized);
    return () => window.removeEventListener('motopos:unauthorized', onUnauthorized);
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setStatus((s) => (s ? { ...s, user: null } : s));
  }, []);

  if (error) {
    return (
      <AuthShell title="Không kết nối được máy chủ">
        <div className="alert">{error}</div>
        <button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} onClick={refresh}>Thử lại</button>
      </AuthShell>
    );
  }
  if (!status) return <div className="auth-page"><div className="muted">Đang tải...</div></div>;

  if (!status.user) {
    if (status.needsSetup) {
      return status.setupAllowed ? (
        <SetupForm onDone={(user) => { navigate('/', { replace: true }); setStatus({ needsSetup: false, setupAllowed: false, user }); }} />
      ) : (
        <AuthShell title="MotoPOS chưa được thiết lập">
          <p className="muted" style={{ lineHeight: 1.6 }}>
            Hãy mở <b>http://localhost:4001</b> trên chính máy tính đang chạy MotoPOS (máy ở quầy) để tạo tài khoản chủ cửa hàng đầu tiên.
          </p>
        </AuthShell>
      );
    }
    return <LoginForm onDone={(user) => { navigate('/', { replace: true }); setStatus({ ...status, user }); }} />;
  }

  return <SessionProvider user={status.user} logout={logout}>{children}</SessionProvider>;
}

const BRANCH_KEY = 'motopos_branch';

/** Nạp danh sách chi nhánh và giữ chi nhánh đang chọn (chủ cửa hàng chọn được, nhân viên cố định) */
function SessionProvider({ user, logout, children }: { user: User; logout: () => Promise<void>; children: ReactNode }) {
  const isAdmin = user.role === 'admin';
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [sel, setSel] = useState<string>(() => {
    if (!isAdmin) return String(user.branch_id ?? 'all');
    try {
      return localStorage.getItem(BRANCH_KEY) || 'all';
    } catch {
      return 'all';
    }
  });
  // Đặt header trước khi các trang con gọi API
  setBranchHeader(sel);

  const reloadBranches = useCallback(() => {
    api.get<Branch[]>('/branches').then(setBranches).catch(() => setBranches([]));
  }, []);
  useEffect(reloadBranches, [reloadBranches]);

  const setBranch = useCallback((v: string) => {
    setSel(v);
    try {
      localStorage.setItem(BRANCH_KEY, v);
    } catch {
      /* trình duyệt chặn lưu trữ – bỏ qua */
    }
  }, []);

  // Chi nhánh đã lưu không còn tồn tại / đã ngừng → quay về "Tất cả"
  useEffect(() => {
    if (isAdmin && branches && sel !== 'all' && !branches.some((b) => String(b.id) === sel && b.active)) setBranch('all');
  }, [branches, isAdmin, sel, setBranch]);

  if (!branches) return <div className="auth-page"><div className="muted">Đang tải...</div></div>;

  const branchId = sel === 'all' ? null : Number(sel);
  const branchName = branchId ? branches.find((b) => b.id === branchId)?.name || user.branch_name || '' : 'Tất cả chi nhánh';
  const value: AuthState = { user, isAdmin, logout, branches, branchId, branchName, setBranch, reloadBranches };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Ô chọn chi nhánh trên thanh menu (chủ cửa hàng) hoặc nhãn chi nhánh (nhân viên) */
export function BranchSwitcher({ allowAll = true }: { allowAll?: boolean }) {
  const { isAdmin, branches, branchId, branchName, setBranch } = useAuth();
  if (!isAdmin) return <span className="branch-chip" title="Chi nhánh làm việc">🏪 {branchName}</span>;
  return (
    <select
      className="branch-select"
      value={branchId ? String(branchId) : 'all'}
      onChange={(e) => setBranch(e.target.value)}
      title="Chọn chi nhánh"
    >
      {allowAll && <option value="all">🏪 Tất cả chi nhánh</option>}
      {!allowAll && !branchId && <option value="all" disabled>— Chọn chi nhánh —</option>}
      {branches.filter((b) => b.active).map((b) => (
        <option key={b.id} value={b.id}>🏪 {b.name}</option>
      ))}
    </select>
  );
}

/** Trang chỉ dành cho chủ cửa hàng: nhân viên bị chuyển về màn hình bán hàng */
export function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  return isAdmin ? <>{children}</> : <Navigate to="/pos" replace />;
}

function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <span className="logo-mark big">
            <WheelIcon size={30} color="#fff" hole="#ea580c" />
          </span>
          <span>MotoPOS</span>
        </div>
        <h1>{title}</h1>
        {subtitle && <p className="muted" style={{ marginTop: 4 }}>{subtitle}</p>}
        <div style={{ marginTop: 18 }}>{children}</div>
      </div>
    </div>
  );
}

function LoginForm({ onDone }: { onDone: (u: User) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{ user: User }>('/auth/login', { username, password });
      onDone(r.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Đăng nhập" subtitle="Quản lý cửa hàng phụ tùng xe máy">
      <form onSubmit={submit} className="auth-form">
        {error && <div className="alert">{error}</div>}
        <div className="field">
          <label htmlFor="u">Tên đăng nhập</label>
          <input id="u" className="input" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="p">Mật khẩu</label>
          <input id="p" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button className="btn primary lg" type="submit" disabled={busy || !username || !password}>
          {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>
    </AuthShell>
  );
}

function SetupForm({ onDone }: { onDone: (u: User) => void }) {
  const [f, setF] = useState({ full_name: '', username: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isStrong(f.password, f.username)) return setError('Mật khẩu chưa đủ mạnh, hãy xem các điều kiện bên dưới ô mật khẩu');
    if (f.password !== f.confirm) return setError('Mật khẩu nhập lại không khớp');
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{ user: User }>('/auth/setup', f);
      onDone(r.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Thiết lập lần đầu" subtitle="Tạo tài khoản chủ cửa hàng (toàn quyền quản lý)">
      <form onSubmit={submit} className="auth-form">
        {error && <div className="alert">{error}</div>}
        <div className="field"><label>Họ tên</label><input className="input" autoFocus value={f.full_name} onChange={set('full_name')} /></div>
        <div className="field"><label>Tên đăng nhập</label><input className="input" autoComplete="username" placeholder="VD: chucuahang" value={f.username} onChange={set('username')} /></div>
        <PasswordField label="Mật khẩu" value={f.password} onChange={(v) => setF({ ...f, password: v })} username={f.username} />
        <div className="field"><label>Nhập lại mật khẩu</label><input className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} /></div>
        <button className="btn primary lg" type="submit" disabled={busy}>{busy ? 'Đang tạo...' : 'Tạo tài khoản & bắt đầu'}</button>
      </form>
    </AuthShell>
  );
}

export function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const [f, setF] = useState({ current_password: '', new_password: '', confirm: '' });
  const [error, setError] = useState('');
  const save = async () => {
    if (!isStrong(f.new_password, user.username)) return setError('Mật khẩu mới chưa đủ mạnh, hãy xem các điều kiện bên dưới');
    if (f.new_password !== f.confirm) return setError('Mật khẩu nhập lại không khớp');
    try {
      await api.post('/auth/change-password', f);
      toast('Đã đổi mật khẩu');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal title="Đổi mật khẩu" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Bỏ qua</button><button className="btn primary" onClick={save}>Lưu</button></>}>
      {error && <div className="alert">{error}</div>}
      <div className="form-grid">
        <div className="field full"><label>Mật khẩu hiện tại</label><input className="input" type="password" autoFocus value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} /></div>
        <div className="full"><PasswordField label="Mật khẩu mới" value={f.new_password} onChange={(v) => setF({ ...f, new_password: v })} username={user.username} /></div>
        <div className="field full"><label>Nhập lại mật khẩu mới</label><input className="input" type="password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></div>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>Sau khi đổi, tài khoản sẽ tự đăng xuất trên các thiết bị khác.</p>
    </Modal>
  );
}

/** Nút tên người dùng trên thanh menu: đổi mật khẩu, đăng xuất */
export function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    setTimeout(() => document.addEventListener('click', close), 0);
    return () => document.removeEventListener('click', close);
  }, [open]);
  return (
    <div className="user-menu">
      <button className="user-btn" onClick={() => setOpen(!open)} title={user.username}>
        <span className="avatar">{user.full_name.trim().split(/\s+/).pop()?.[0]?.toUpperCase()}</span>
        <span className="user-name">{user.full_name}</span>
      </button>
      {open && (
        <div className="menu">
          <div className="menu-head">
            <div className="bold">{user.full_name}</div>
            <div className="small muted">@{user.username} · {user.role === 'admin' ? 'Chủ cửa hàng' : 'Nhân viên'}</div>
          </div>
          <button onClick={() => setChanging(true)}>🔑 Đổi mật khẩu</button>
          <button onClick={logout}>↩ Đăng xuất</button>
        </div>
      )}
      {changing && <ChangePasswordModal onClose={() => setChanging(false)} />}
    </div>
  );
}

/** Trang cần một chi nhánh cụ thể (bán hàng, nhập hàng): nếu chủ đang xem "Tất cả" thì yêu cầu chọn chi nhánh */
export function RequireBranch({ action, children }: { action: string; children: ReactNode }) {
  const { branchId, branches, setBranch } = useAuth();
  if (branchId) return <>{children}</>;
  return (
    <div className="card" style={{ maxWidth: 760, margin: '40px auto' }}>
      <h2>Chọn chi nhánh để {action}</h2>
      <p className="muted">Bạn đang xem tất cả chi nhánh. Hãy chọn cửa hàng sẽ {action}:</p>
      <div className="branch-pick">
        {branches.filter((b) => b.active).map((b) => (
          <button key={b.id} onClick={() => setBranch(String(b.id))}>
            <div className="bold">🏪 {b.name}</div>
            {b.address && <div className="small muted">{b.address}</div>}
          </button>
        ))}
      </div>
    </div>
  );
}
