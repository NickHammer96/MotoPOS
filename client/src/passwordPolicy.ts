// Bản sao quy tắc mật khẩu của server (server/src/password-policy.js) để hiển thị ngay khi gõ.
// Server vẫn là nơi kiểm tra cuối cùng.

export const MIN_LENGTH = 6;

export interface Rule {
  label: string;
  ok: boolean;
  /** Chỉ hiện khi không đạt */
  hideWhenOk?: boolean;
}

export function passwordRules(p: string, username = ''): Rule[] {
  void username;
  return [
    { label: `Ít nhất ${MIN_LENGTH} ký tự`, ok: p.length >= MIN_LENGTH },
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
