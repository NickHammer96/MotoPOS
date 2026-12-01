import { Link } from 'react-router-dom';

/** Bánh xe máy: lốp có gai, vành 5 chấu, trục giữa. color = màu bánh xe, hole = màu lỗ trục */
export function WheelIcon({ size = 20, color = '#ea580c', hole = '#fff' }: { size?: number; color?: string; hole?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="13" fill="none" stroke={color} strokeWidth="5" />
      <circle cx="16" cy="16" r="13" fill="none" stroke={hole} strokeWidth="5" strokeDasharray="1.6 3.5" opacity=".35" />
      <circle cx="16" cy="16" r="9.3" fill="none" stroke={color} strokeWidth="1.4" />
      <path d="M16 12.5V7M19.3 14.9l5.3-1.7M18.1 18.8l3.2 4.5M13.9 18.8l-3.2 4.5M12.7 14.9l-5.3-1.7" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="16" r="3.6" fill={color} />
      <circle cx="16" cy="16" r="1.3" fill={hole} />
    </svg>
  );
}

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="logo">
      <span className="logo-mark">
        <WheelIcon />
      </span>
      MotoPOS
    </Link>
  );
}
