export function PadelEmptyMark({ size = 56 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="padel-empty-mark"
    >
      {/* Minimalist court frame */}
      <rect
        x="8"
        y="12"
        width="48"
        height="40"
        rx="8"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeOpacity="0.35"
      />
      {/* Center net line */}
      <line
        x1="32"
        y1="12"
        x2="32"
        y2="52"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="3 3"
        strokeOpacity="0.35"
      />
      {/* Padel ball */}
      <circle
        cx="42"
        cy="26"
        r="8.5"
        fill="var(--accent-soft)"
        stroke="var(--accent)"
        strokeWidth="2"
      />
      <path
        d="M36.5 21.5c2.2 2.2 2.2 6.8 0 9M47.5 21.5c-2.2 2.2-2.2 6.8 0 9"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
