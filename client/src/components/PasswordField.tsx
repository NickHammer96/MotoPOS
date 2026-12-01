import { useState } from 'react';
import { generatePassword, passwordRules } from '../passwordPolicy';

/**
 * Ô nhập mật khẩu mới: nút hiện/ẩn, (tùy chọn) nút tạo mật khẩu ngẫu nhiên,
 * và danh sách điều kiện mật khẩu mạnh cập nhật ngay khi gõ.
 */
export function PasswordField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  username?: string;
  allowGenerate?: boolean;
  autoFocus?: boolean;
  /** Ô có thể để trống (VD: sửa tài khoản, không đổi mật khẩu) */
  optional?: boolean;
}) {
  const [show, setShow] = useState(false);
  const rules = passwordRules(props.value, props.username).filter((r) => !(r.hideWhenOk && r.ok));
  const showRules = !(props.optional && props.value === '');

  return (
    <div className="field">
      <label>{props.label}</label>
      <div className="pw-wrap">
        <input
          className="input"
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          autoFocus={props.autoFocus}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
        <button type="button" className="pw-toggle" onClick={() => setShow(!show)} title={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
          {show ? 'Ẩn' : 'Hiện'}
        </button>
      </div>
      {props.allowGenerate && (
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            props.onChange(generatePassword());
            setShow(true);
          }}
        >
          🎲 Tạo mật khẩu ngẫu nhiên
        </button>
      )}
      {showRules && (
        <ul className="pw-rules">
          {rules.map((r) => (
            <li key={r.label} className={r.ok ? 'ok' : props.value ? 'bad' : ''}>
              <span aria-hidden>{r.ok ? '✓' : '•'}</span> {r.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
