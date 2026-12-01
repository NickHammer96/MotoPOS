// Bản sao quy tắc mật khẩu của server (server/src/password-policy.js) để hiển thị ngay khi gõ.
// Server vẫn là nơi kiểm tra cuối cùng.

export const MIN_LENGTH = 8;

const COMMON = new Set(
  [
    '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '88888888', '66666666',
    'password', 'password1', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'admin123', 'admin@123',
    'abc12345', 'abc123456', 'abcd1234', 'abc@1234', 'abc@123456', 'a1234567', 'aa123456', 'qwerty123',
    'qwertyuiop', 'iloveyou', '1qaz2wsx', 'zxcvbnm1', 'matkhau', 'matkhau1', 'matkhau123', 'matkhau@123',
    'phutung', 'phutung1', 'phutung123', 'xemay123', 'motopos123', 'motopos@123', 'vietnam1', 'vietnam123', 'anhyeuem',
    'anhyeuem1', 'emyeuanh', 'admin1234', 'welcome1', 'letmein1', 'changeme', '123abc123', 'abc123456',
  ].map((s) => s.toLowerCase())
);

export interface Rule {
  label: string;
  ok: boolean;
  /** Chỉ hiện khi không đạt */
  hideWhenOk?: boolean;
}

export function passwordRules(p: string, username = ''): Rule[] {
  const u = username.trim().toLowerCase();
  return [
    { label: `Ít nhất ${MIN_LENGTH} ký tự`, ok: p.length >= MIN_LENGTH },
    { label: 'Có chữ cái', ok: /[a-zA-ZÀ-ỹ]/.test(p) },
    { label: 'Có chữ số', ok: /[0-9]/.test(p) },
    {
      label: 'Có chữ in hoa hoặc ký tự đặc biệt (A, @, #, !...)',
      ok: /[A-ZÀ-ÝĂĐƠƯẠ-Ỹ]/.test(p) || /[^a-zA-Z0-9\s]/.test(p),
    },
    { label: 'Không chứa tên đăng nhập', ok: !(u.length >= 3 && p.toLowerCase().includes(u)) },
    { label: 'Không phải mật khẩu phổ biến, dễ đoán', ok: !COMMON.has(p.toLowerCase()), hideWhenOk: true },
    { label: 'Không chỉ lặp lại một ký tự', ok: !/^(.)\1+$/.test(p), hideWhenOk: true },
  ];
}

export const isStrong = (p: string, username = '') => passwordRules(p, username).every((r) => r.ok);

/** Tạo mật khẩu ngẫu nhiên dễ đọc (bỏ các ký tự dễ nhầm như l, 1, O, 0) */
export function generatePassword(length = 12) {
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const special = '@#$%&*!?';
  const all = lower + upper + digits + special;
  const rnd = (n: number) => {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] % n;
  };
  const pick = (s: string) => s[rnd(s.length)];
  const chars = [pick(lower), pick(upper), pick(digits), pick(special)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
