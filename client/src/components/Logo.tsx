import { Link } from 'react-router-dom';

export function Logo() {
  return (
    <Link to="/" className="logo">
      <span className="logo-mark">
        <svg width="18" height="18" viewBox="0 0 32 32" aria-hidden>
          <circle cx="16" cy="16" r="11" fill="none" stroke="#ea580c" strokeWidth="4" />
          <circle cx="16" cy="16" r="4" fill="#ea580c" />
          <path d="M16 5v22M5 16h22" stroke="#ea580c" strokeWidth="2" />
        </svg>
      </span>
      MotoPOS
    </Link>
  );
}
