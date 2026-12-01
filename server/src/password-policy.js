// Quy tắc mật khẩu mạnh. Giao diện có bản sao tại client/src/passwordPolicy.ts – sửa ở đây thì sửa cả bên đó.

export const MIN_LENGTH = 8;

// Mật khẩu phổ biến hay bị dò đầu tiên (so sánh không phân biệt hoa thường)
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '88888888', '66666666',
  'password', 'password1', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'admin123', 'admin@123',
  'abc12345', 'abc123456', 'abcd1234', 'abc@1234', 'abc@123456', 'a1234567', 'aa123456', 'qwerty123',
  'qwertyuiop', 'iloveyou', '1qaz2wsx', 'zxcvbnm1', 'matkhau', 'matkhau1', 'matkhau123', 'matkhau@123',
  'phutung', 'phutung1', 'phutung123', 'xemay123', 'motopos123', 'motopos@123', 'vietnam1', 'vietnam123', 'anhyeuem',
  'anhyeuem1', 'emyeuanh', 'admin1234', 'welcome1', 'letmein1', 'changeme', '123abc123', 'Abc123456',
].map((s) => s.toLowerCase()));

/** Trả về danh sách điều kiện chưa đạt (rỗng = mật khẩu hợp lệ) */
export function passwordProblems(password, username = '') {
  const p = typeof password === 'string' ? password : '';
  const problems = [];
  if (p.length < MIN_LENGTH) problems.push(`có ít nhất ${MIN_LENGTH} ký tự`);
  if (!/[a-zA-ZÀ-ỹ]/.test(p)) problems.push('có chữ cái');
  if (!/[0-9]/.test(p)) problems.push('có chữ số');
  if (!/[A-ZÀ-ÝĂĐƠƯẠ-Ỹ]/.test(p) && !/[^a-zA-Z0-9\s]/.test(p)) {
    problems.push('có chữ in hoa hoặc ký tự đặc biệt (VD: A, @, #, !)');
  }
  const u = String(username || '').trim().toLowerCase();
  if (u.length >= 3 && p.toLowerCase().includes(u)) problems.push('không chứa tên đăng nhập');
  if (COMMON.has(p.toLowerCase())) problems.push('không phải mật khẩu phổ biến, dễ đoán');
  if (/^(.)\1+$/.test(p)) problems.push('không chỉ lặp lại một ký tự');
  return problems;
}
