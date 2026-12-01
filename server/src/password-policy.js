// Quy tắc mật khẩu (chủ cửa hàng chọn đơn giản: chỉ cần đủ độ dài). Giao diện có bản sao tại client/src/passwordPolicy.ts – sửa ở đây thì sửa cả bên đó.

export const MIN_LENGTH = 6;

/** Trả về danh sách điều kiện chưa đạt (rỗng = mật khẩu hợp lệ) */
export function passwordProblems(password) {
  const p = typeof password === 'string' ? password : '';
  const problems = [];
  if (p.length < MIN_LENGTH) problems.push(`có ít nhất ${MIN_LENGTH} ký tự`);
  return problems;
}
