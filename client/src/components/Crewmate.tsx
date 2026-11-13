export const PALETTE = [
  '#C51111', '#132ED1', '#117F2D', '#ED54BA', '#EF7D0D', '#F5F557',
  '#3F474E', '#D6E0F0', '#6B2FBB', '#71491E', '#38FEDC', '#50EF39',
];

function darken(hex: string, f = 0.55): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8) & 255) * f);
  const b = Math.round((n & 255) * f);
  return `rgb(${r},${g},${b})`;
}

export default function Crewmate({
  color,
  ghost = false,
  walk = false,
  float = false,
  size = 48,
}: {
  color: number;
  ghost?: boolean;
  walk?: boolean;
  float?: boolean;
  size?: number;
}) {
  const c = PALETTE[color % PALETTE.length];
  const dark = darken(c);
  const cls = walk ? 'crewmate walk' : float ? 'crewmate float' : 'crewmate';

  return (
    <svg className={cls} width={size} height={size * 1.3} viewBox="0 0 72 96" aria-hidden>
      {!ghost && <rect x="2" y="34" width="16" height="34" rx="8" fill={c} stroke={dark} strokeWidth="3" />}
      {ghost ? (
        <path
          d="M16 36 C16 8 56 8 56 36 L56 72 Q50 84 44 72 Q38 62 32 72 Q26 84 20 72 Q16 66 16 60 Z"
          fill={c}
          stroke={dark}
          strokeWidth="3"
          strokeLinejoin="round"
          opacity="0.8"
        />
      ) : (
        <path
          d="M16 36 C16 8 56 8 56 36 L56 92 L44 92 L44 72 L30 72 L30 92 L18 92 Q16 92 16 84 Z"
          fill={c}
          stroke={dark}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      )}
      <ellipse cx="40" cy="34" rx="16" ry="11" fill="#9ACAD5" stroke={dark} strokeWidth="3" />
      <ellipse cx="35" cy="31" rx="6" ry="3.5" fill="#D3EFF7" opacity="0.85" />
    </svg>
  );
}
